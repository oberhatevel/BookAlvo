<?php

namespace App\Ia;

use Anthropic\Client;
use Anthropic\Core\Exceptions\APIConnectionException;
use Anthropic\Core\Exceptions\APIStatusException;
use Anthropic\Messages\Batches\MessageBatchErroredResult;
use Anthropic\Messages\Batches\MessageBatchSucceededResult;
use Anthropic\Messages\Message;
use Closure;
use GuzzleHttp\Client as Guzzle;
use Psr\Http\Client\ClientInterface;
use Throwable;

/** Adaptateur du SDK officiel. Aucune exception du SDK n'en sort : elle pourrait citer la demande. */
class FournisseurAnthropic implements FournisseurIa
{
    private readonly Client $client;

    public function __construct(#[\SensitiveParameter] ?string $cle, ?string $adresse, int $delai, private readonly bool $compter, ?ClientInterface $http = null)
    {
        $this->cle = (string) $cle;
        $this->client = new Client(
            apiKey: $this->cle ?: 'absente',
            baseUrl: $adresse ?: null,
            requestOptions: [
                'transporter' => $http ?? new Guzzle(['timeout' => $delai, 'connect_timeout' => 10]),
                // Chaque essai doit être réservé et compté : c'est Generations qui réessaie.
                'maxRetries' => 0,
            ],
        );
    }

    private readonly string $cle;

    public function nom(): string
    {
        return 'anthropic';
    }

    public function disponible(): bool
    {
        return $this->cle !== '';
    }

    public function repondre(Requete $requete): ReponseIa
    {
        $p = $this->parametres($requete);
        if ($this->compter) {
            // Comptage gratuit : la demande réelle ne peut pas dépasser ce qui a été réservé.
            $tokens = $this->appeler(fn () => $this->client->messages->countTokens(
                messages: $p['messages'], model: $p['model'], outputConfig: $p['outputConfig'], system: $p['system'],
            ), facturable: false)->inputTokens;
            if ($tokens > $requete->entreeMaximale()) {
                throw new EchecAppel('demande_trop_longue');
            }
        }

        return $this->appeler(fn () => $this->lire($this->client->messages->create(...$p)));
    }

    public function envoyerLot(array $requetes): string
    {
        $lot = $this->appeler(fn () => $this->client->messages->batches->create(requests: array_map(
            fn ($id, $r) => ['customID' => $id, 'params' => $this->parametres($r)],
            array_keys($requetes), $requetes,
        )));

        return $lot->id;
    }

    public function releverLot(string $lot): ?array
    {
        if ($this->appeler(fn () => $this->client->messages->batches->retrieve($lot), facturable: false)->processingStatus !== 'ended') {
            return null;
        }

        return $this->appeler(function () use ($lot) {
            $resultats = [];
            foreach ($this->client->messages->batches->resultsStream($lot) as $ligne) {
                $resultats[$ligne->customID] = match (true) {
                    $ligne->result instanceof MessageBatchSucceededResult => $this->lire($ligne->result->message),
                    $ligne->result instanceof MessageBatchErroredResult => new EchecAppel('demande_invalide'),
                    // Annulée ou expirée : non traitée, donc non facturée.
                    default => new EchecAppel('non_traite'),
                };
            }

            return $resultats;
        }, facturable: false);
    }

    public function annulerLot(string $lot): void
    {
        $this->appeler(fn () => $this->client->messages->batches->cancel($lot), facturable: false);
    }

    public function oublierLot(string $lot): void
    {
        $this->appeler(fn () => $this->client->messages->batches->delete($lot), facturable: false);
    }

    /** @return array<string, mixed> */
    private function parametres(Requete $r): array
    {
        $blocs = [];
        if ($r->stable !== '') {
            $blocs[] = ['type' => 'text', 'text' => $r->stable] + ($r->cache ? ['cacheControl' => ['type' => 'ephemeral']] : []);
        }
        $blocs[] = ['type' => 'text', 'text' => $r->variable];

        return [
            'maxTokens' => $r->sortieMax,
            'messages' => [['role' => 'user', 'content' => $blocs]],
            'model' => $r->modele,
            'outputConfig' => ['effort' => $r->effort, 'format' => ['type' => 'json_schema', 'schema' => $r->schema]],
            'system' => [['type' => 'text', 'text' => $r->consigne]],
        ];
    }

    private function lire(Message $m): ReponseIa
    {
        $u = $m->usage;
        $ecrit = $u->cacheCreationInputTokens ?? 0;
        $ecrit1h = $u->cacheCreation->ephemeral1hInputTokens ?? 0;
        $consommation = new Consommation(
            entree: $u->inputTokens,
            cacheEcrit5m: max(0, $ecrit - $ecrit1h),
            cacheEcrit1h: $ecrit1h,
            cacheLu: $u->cacheReadInputTokens ?? 0,
            sortie: $u->outputTokens,
            raisonnement: $u->outputTokensDetails->thinkingTokens ?? 0,
        );
        $motif = match ($m->stopReason) {
            'end_turn' => null,
            'refusal' => 'refus',
            'max_tokens' => 'sortie_tronquee',
            'model_context_window_exceeded' => 'demande_trop_longue',
            default => 'reponse_mal_formee',
        };
        $contenu = null;
        if ($motif === null) {
            $textes = array_values(array_filter($m->content, fn ($b) => $b->type === 'text'));
            $contenu = $textes ? json_decode(end($textes)->text, true) : null;
            if (! is_array($contenu)) {
                [$contenu, $motif] = [null, 'reponse_mal_formee'];
            }
        }

        return new ReponseIa($contenu, $consommation, $m->model, $motif);
    }

    /**
     * @template T
     *
     * @param  Closure(): T  $appel
     * @return T
     */
    private function appeler(Closure $appel, bool $facturable = true): mixed
    {
        try {
            return $appel();
        } catch (EchecAppel $e) {
            throw $e;
        } catch (APIStatusException $e) {
            // Une réponse d'erreur n'est pas facturée.
            throw new EchecAppel(match (true) {
                in_array($e->status, [401, 403], true) => 'acces_refuse',
                $e->status === 402 => 'solde_insuffisant',
                $e->status === 413 => 'demande_trop_longue',
                $e->status === 429, $e->status === 529 => 'fournisseur_sature',
                $e->status >= 500 || $e->status === 408 => 'fournisseur_en_panne',
                // Un solde épuisé peut aussi être signalé par une erreur 400.
                $e->getType() === 'billing_error' => 'solde_insuffisant',
                default => 'demande_invalide',
            });
        } catch (APIConnectionException) {
            throw new EchecAppel('connexion_perdue', facturationInconnue: $facturable);
        } catch (Throwable) {
            throw new EchecAppel('reponse_illisible', facturationInconnue: $facturable);
        }
    }
}
