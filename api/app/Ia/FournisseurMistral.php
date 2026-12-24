<?php

namespace App\Ia;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * API de Mistral, appelée directement. Aucune exception n'en sort avec son message : il pourrait citer la demande.
 * Pas de cache ni de traitement différé ici : les lots restent chez le fournisseur par défaut.
 */
class FournisseurMistral implements FournisseurIa
{
    private readonly string $cle;

    public function __construct(#[\SensitiveParameter] ?string $cle, private readonly string $adresse, private readonly int $delai)
    {
        $this->cle = (string) $cle;
    }

    public function nom(): string
    {
        return 'mistral';
    }

    public function disponible(): bool
    {
        return $this->cle !== '';
    }

    public function repondre(Requete $requete): ReponseIa
    {
        try {
            // Chaque essai doit être réservé et compté : c'est Generations qui réessaie.
            $reponse = Http::withToken($this->cle)->acceptJson()->timeout($this->delai)->connectTimeout(10)
                ->post(rtrim($this->adresse, '/').'/chat/completions', [
                    'model' => $requete->modele,
                    'max_tokens' => $requete->sortieMax,
                    'messages' => [
                        ['role' => 'system', 'content' => $requete->consigne],
                        ['role' => 'user', 'content' => trim($requete->stable."\n\n".$requete->variable)],
                    ],
                    'response_format' => ['type' => 'json_schema', 'json_schema' => ['name' => 'reponse', 'schema' => $requete->schema, 'strict' => true]],
                ]);
        } catch (ConnectionException) {
            throw new EchecAppel('connexion_perdue', facturationInconnue: true);
        } catch (Throwable) {
            throw new EchecAppel('reponse_illisible', facturationInconnue: true);
        }
        $statut = $reponse->status();
        if ($statut >= 400) {
            // Une réponse d'erreur n'est pas facturée.
            throw new EchecAppel(match (true) {
                in_array($statut, [401, 403], true) => 'acces_refuse',
                $statut === 402 => 'solde_insuffisant',
                $statut === 413 => 'demande_trop_longue',
                $statut === 429 => 'fournisseur_sature',
                $statut >= 500 || $statut === 408 => 'fournisseur_en_panne',
                default => 'demande_invalide',
            });
        }
        $corps = $reponse->json();
        $choix = $corps['choices'][0] ?? null;
        if (! is_array($corps) || ! is_array($choix) || ! isset($corps['usage']['prompt_tokens'], $corps['usage']['completion_tokens'])) {
            throw new EchecAppel('reponse_illisible', facturationInconnue: true);
        }
        $consommation = new Consommation(entree: (int) $corps['usage']['prompt_tokens'], sortie: (int) $corps['usage']['completion_tokens']);
        $motif = match ($choix['finish_reason'] ?? null) {
            'stop' => null,
            'length', 'model_length' => 'sortie_tronquee',
            default => 'reponse_mal_formee',
        };
        $contenu = null;
        if ($motif === null) {
            $texte = $choix['message']['content'] ?? null;
            // Le contenu peut arriver en morceaux typés.
            if (is_array($texte)) {
                $texte = implode('', array_map(fn ($m) => is_array($m) && ($m['type'] ?? '') === 'text' ? (string) ($m['text'] ?? '') : '', $texte));
            }
            $contenu = is_string($texte) ? json_decode($texte, true) : null;
            if (! is_array($contenu)) {
                [$contenu, $motif] = [null, 'reponse_mal_formee'];
            }
        }

        return new ReponseIa($contenu, $consommation, (string) ($corps['model'] ?? $requete->modele), $motif);
    }

    public function envoyerLot(array $requetes): string
    {
        throw new EchecAppel('demande_invalide');
    }

    public function releverLot(string $lot): ?array
    {
        throw new EchecAppel('demande_invalide');
    }

    public function annulerLot(string $lot): void {}

    public function oublierLot(string $lot): void {}
}
