<?php

namespace App\Ia;

use App\ErreurMetier;
use App\Livre\Credits;
use App\Models\AppelIa;
use App\Models\Projet;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Voix de synthèse d'un fournisseur, pour le fichier audio d'un chapitre. Facturée au caractère :
 * chaque appel est réservé avant l'envoi, sous un plafond propre au livre, puis soldé.
 * Le texte n'est ni journalisé ni conservé.
 */
class Voix
{
    public function __construct(private readonly Credits $credits, private readonly Budget $budget) {}

    public function fournisseur(): string
    {
        $choix = config('ia.voix.fournisseur');
        if (! $choix) {
            $choix = config('ia.fournisseurs.mistral.cle') ? 'mistral' : (config('ia.fournisseur') === 'simule' ? 'simule' : 'absent');
        }
        if ($choix === 'simule' && app()->isProduction()) {
            return 'absent';
        }

        return $choix === 'mistral' && ! config('ia.fournisseurs.mistral.cle') ? 'absent' : $choix;
    }

    /** Coût d'un texte, en micro-euros. */
    public function cout(int $caracteres): int
    {
        return (int) ceil($caracteres * config('ia.voix.dollars_par_million') * config('ia.euros_par_dollar'));
    }

    public function depense(Projet $projet): int
    {
        return (int) AppelIa::where('projet_id', $projet->id)->where('fonction', 'voix')->sum('cout');
    }

    /** @return array<string, mixed> */
    public function etat(Projet $projet): array
    {
        $fournisseur = $this->fournisseur();
        $motif = match (true) {
            $fournisseur === 'absent' => 'absente',
            ! $this->credits->projetPaye($projet->id) => 'livre_non_paye',
            default => null,
        };

        return [
            'disponible' => $motif === null,
            'motif' => $motif,
            'fournisseur' => $fournisseur === 'simule' ? 'Simulation' : 'Mistral',
            'voix' => config('ia.voix.voix'),
            'microEurosParCaractere' => config('ia.voix.dollars_par_million') * config('ia.euros_par_dollar'),
            'caracteresMax' => config('ia.voix.caracteres_max'),
            'depense' => $this->depense($projet),
            'plafond' => config('ia.voix.plafond_projet'),
        ];
    }

    /**
     * @return array{audio: string, format: string, cout: int}
     */
    public function dire(Projet $projet, string $texte, string $voix, ?string $chapitre): array
    {
        $etat = $this->etat($projet);
        if (! $etat['disponible']) {
            throw new ErreurMetier('voix_indisponible', $etat['motif'] === 'livre_non_paye'
                ? 'La voix en ligne est réservée aux livres payés.' : "La voix en ligne n'est pas proposée pour le moment.", 403);
        }
        $fournisseur = $this->fournisseur();
        $reserve = $this->cout(mb_strlen($texte));
        $appel = DB::transaction(function () use ($projet, $reserve, $fournisseur, $chapitre) {
            Projet::lockForUpdate()->find($projet->id);
            if ($this->depense($projet) + $reserve > config('ia.voix.plafond_projet')) {
                throw new ErreurMetier('plafond_atteint', 'Le budget audio de ce livre est atteint.', 402);
            }
            $mois = (int) config('ia.plafonds.mois');
            if ($mois > 0 && $this->budget->depenseDuMois() + $reserve > $mois) {
                throw new ErreurMetier('plafond_mensuel', 'La voix en ligne a atteint son budget du mois. Le fichier audio calculé sur votre appareil reste disponible.', 402);
            }

            return AppelIa::create([
                'user_id' => $projet->user_id, 'projet_id' => $projet->id, 'chapitre_id' => $chapitre,
                'fonction' => 'voix', 'profil' => 'voix', 'fournisseur' => $fournisseur, 'modele' => config('ia.voix.modele'),
                'version_consigne' => '-', 'cout_reserve' => $reserve, 'cout' => $reserve, 'euros_par_dollar' => config('ia.euros_par_dollar'),
            ]);
        });
        $debut = hrtime(true);
        try {
            [$audio, $format] = $fournisseur === 'simule' ? [self::sonSimule($texte), 'wav'] : [$this->appeler($texte, $voix), config('ia.voix.format')];
        } catch (EchecAppel $e) {
            // Un refus net n'est pas facturé ; une coupure peut l'avoir été : la réservation reste alors comptée.
            $appel->update(['statut' => $e->facturationInconnue ? 'inconnu' : 'non_facture', 'cout' => $e->facturationInconnue ? $reserve : 0, 'motif' => $e->motif]);
            throw new ErreurMetier('voix_en_echec', match ($e->motif) {
                'fournisseur_sature', 'fournisseur_en_panne', 'connexion_perdue' => 'La voix en ligne ne répond pas. Vous pouvez reprendre dans un instant.',
                default => 'La voix en ligne a refusé ce passage.',
            }, in_array($e->motif, ['fournisseur_sature', 'fournisseur_en_panne', 'connexion_perdue'], true) ? 503 : 422);
        }
        $appel->update(['statut' => 'facture', 'tokens_entree' => mb_strlen($texte), 'duree_ms' => intdiv(hrtime(true) - $debut, 1_000_000),
            'cout_micro_dollars' => (int) ceil(mb_strlen($texte) * config('ia.voix.dollars_par_million'))]);

        return ['audio' => base64_encode($audio), 'format' => $format, 'cout' => $reserve];
    }

    private function appeler(string $texte, string $voix): string
    {
        try {
            $reponse = Http::withToken(config('ia.fournisseurs.mistral.cle'))->acceptJson()->timeout(config('ia.delai_secondes'))->connectTimeout(10)
                ->post(rtrim(config('ia.fournisseurs.mistral.adresse'), '/').'/audio/speech', [
                    'model' => config('ia.voix.modele'), 'input' => $texte, 'voice_id' => $voix, 'response_format' => config('ia.voix.format'),
                ]);
        } catch (ConnectionException) {
            throw new EchecAppel('connexion_perdue', facturationInconnue: true);
        } catch (Throwable) {
            throw new EchecAppel('reponse_illisible', facturationInconnue: true);
        }
        $statut = $reponse->status();
        if ($statut >= 400) {
            throw new EchecAppel(match (true) {
                in_array($statut, [401, 403], true) => 'acces_refuse',
                $statut === 429 => 'fournisseur_sature',
                $statut >= 500 || $statut === 408 => 'fournisseur_en_panne',
                default => 'demande_invalide',
            });
        }
        $audio = base64_decode((string) ($reponse->json('audio_data') ?? ''), true);
        if (! $audio) {
            throw new EchecAppel('reponse_illisible', facturationInconnue: true);
        }

        return $audio;
    }

    /** Un son audible dont la durée suit la longueur du texte : sert aux essais, sans appel payant. */
    private static function sonSimule(string $texte): string
    {
        $frequence = 8000;
        $echantillons = (int) (min(20, max(0.4, mb_strlen($texte) / 15)) * $frequence);
        $donnees = '';
        for ($i = 0; $i < $echantillons; $i++) {
            $donnees .= pack('v', (int) round(6000 * sin($i * 2 * M_PI * 220 / $frequence)) & 0xFFFF);
        }

        return 'RIFF'.pack('V', 36 + strlen($donnees)).'WAVEfmt '.pack('VvvVVvv', 16, 1, 1, $frequence, $frequence * 2, 2, 16).'data'.pack('V', strlen($donnees)).$donnees;
    }
}
