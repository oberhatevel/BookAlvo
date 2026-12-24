<?php

namespace App\Ia;

use App\ErreurMetier;
use App\Livre\Credits;
use App\Models\AppelIa;
use App\Models\EtapeIa;
use App\Models\Generation;
use App\Models\LotIa;
use App\Models\Projet;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Throwable;

/**
 * Exécute les tâches longues par étapes courtes, sans processus permanent.
 * Le navigateur demande chaque étape ; le résultat est enregistré avant la réponse.
 * Une génération différée part en un seul lot, relevé par le navigateur ou la tâche horaire.
 */
class Generations
{
    public function __construct(
        private readonly FournisseurIa $ia,
        private readonly Contexte $contexte,
        private readonly Consignes $consignes,
        private readonly Budget $budget,
        private readonly Tarifs $tarifs,
        private readonly Credits $credits,
    ) {}

    /**
     * Coût d'une génération avant de la lancer. N'appelle aucun fournisseur.
     *
     * @param  list<array<string, mixed>>  $entrees
     * @return array<string, mixed>
     */
    public function estimer(Projet $projet, string $type, array $entrees): array
    {
        $this->exigerFournisseur();
        $ia = Fournisseurs::pour($projet);
        // Les traitements différés restent chez le fournisseur du site.
        $lots = $ia->nom() === $this->ia->nom();
        $etapes = $this->contexte->decouper($projet, $type, $entrees);
        $reglages = config("ia.fonctions.{$type}");
        $probable = $maximum = $probableDiffere = $maximumDiffere = $premiere = 0;
        $avertissements = [];
        foreach ($etapes as $etape) {
            $demande = $this->contexte->construire($projet, $type, $etape);
            $requete = $this->consignes->requete($demande, fournisseur: $ia->nom());
            $this->budget->verifierLongueur($requete);
            $probable += $this->tarifs->coutProbable($requete);
            $cout = $this->tarifs->coutMaximal($requete);
            $maximum += $cout;
            $premiere = $premiere ?: $cout;
            $probableDiffere += $this->tarifs->coutProbable($requete, true);
            $maximumDiffere += $this->tarifs->coutMaximal($requete, true);
            $avertissements = array_unique([...$avertissements, ...$demande->avertissements]);
        }
        $etat = $this->budget->etat($projet);
        $reste = max(0, $etat['plafond'] - $etat['cout']);

        return [
            'etapes' => count($etapes),
            'modele' => $this->tarifs->profil($this->tarifs->profilPour($reglages['profil'], $ia->nom()))['nom'],
            'nature' => $reglages['nature'],
            'simulation' => $ia->nom() === 'simule',
            'probable' => $probable,
            'maximum' => $maximum,
            'possible' => $premiere <= $reste,
            // Le budget pourrait s'arrêter en cours de route : chaque étape est vérifiée avant son envoi.
            'incertain' => $maximum > $reste,
            'differe' => $reglages['differe'] && $lots ? ['probable' => $probableDiffere, 'maximum' => $maximumDiffere, 'possible' => $maximumDiffere <= $reste] : null,
            'budget' => $etat,
            'avertissements' => array_values($avertissements),
        ];
    }

    /** @param list<array<string, mixed>> $entrees */
    public function demarrer(Projet $projet, string $type, array $entrees, bool $differe = false): Generation
    {
        $this->exigerFournisseur();
        if ($differe && (! config("ia.fonctions.{$type}.differe") || Fournisseurs::pour($projet)->nom() !== $this->ia->nom())) {
            throw new ErreurMetier('differe_impossible', 'Cette demande ne peut pas être différée.');
        }

        $generation = DB::transaction(function () use ($projet, $type, $entrees, $differe) {
            $projet = Projet::lockForUpdate()->findOrFail($projet->id);
            $enCours = $projet->generations()->where('statut', 'en_cours');
            // Un traitement différé peut durer des heures : il ne bloque que la même demande.
            if ($differe ? $enCours->where('differe', true)->where('type', $type)->exists() : $enCours->where('differe', false)->exists()) {
                throw new ErreurMetier('generation_en_cours', 'Une demande est déjà en cours pour ce livre.', 409);
            }
            if ($type === 'chapitre' && ! $projet->plan_valide_le) {
                throw new ErreurMetier('plan_non_valide', 'Validez le plan avant de rédiger un chapitre.');
            }
            $etapes = $this->contexte->decouper($projet, $type, $entrees);
            foreach ($etapes as $etape) {
                $this->contexte->construire($projet, $type, $etape);
            }
            if ($type === 'chapitre') {
                $this->credits->reserver($projet);
            }
            $generation = $projet->generations()->create(['type' => $type, 'statut' => 'en_cours', 'differe' => $differe]);
            foreach ($etapes as $position => $etape) {
                $generation->etapes()->create(['position' => $position, 'entree' => $etape]);
            }

            return $generation;
        });
        if ($differe) {
            try {
                $this->envoyerLot($generation);
            } catch (ErreurMetier $e) {
                // Budget insuffisant : rien n'a été réservé ni envoyé.
                $generation->delete();
                throw $e;
            }
        }

        return $generation->refresh();
    }

    public function executerSuivante(Generation $generation): Generation
    {
        $this->exigerFournisseur();
        // Si l'auteur ferme l'onglet, l'étape en cours est tout de même enregistrée.
        ignore_user_abort(true);

        if ($generation->differe) {
            $lot = LotIa::where('generation_id', $generation->id)->where('statut', 'envoye')->first();
            if ($lot && (! $lot->verifie_le || $lot->verifie_le->lt(now()->subSeconds(30)))) {
                $this->releverLot($lot);
            }

            return $generation->refresh();
        }

        $reservation = DB::transaction(function () use ($generation) {
            // Toujours verrouiller le projet en premier : évite les interblocages.
            $projet = Projet::lockForUpdate()->findOrFail(Generation::whereKey($generation->id)->valueOrFail('projet_id'));
            $g = Generation::findOrFail($generation->id);
            if ($g->statut !== 'en_cours') {
                return null;
            }

            return $this->reserverEtape($projet, $g, $g->etapes()->where('statut', '!=', 'reussie')->firstOrFail());
        });
        if (! $reservation) {
            return $generation->refresh();
        }
        [$appel, $verrou, $demande, $requete] = $reservation;

        $debut = hrtime(true);
        try {
            $issue = Fournisseurs::creerPourAppel($appel->fournisseur, $this->ia)->repondre($requete);
        } catch (EchecAppel $e) {
            $issue = $e;
        } catch (Throwable $e) {
            // Erreur imprévue : par prudence, l'appel est supposé facturé.
            $issue = new EchecAppel('erreur_interne', facturationInconnue: true);
            Log::error("Erreur imprévue de l'assistance IA", ['erreur' => $e::class, 'fichier' => basename($e->getFile()), 'ligne' => $e->getLine()]);
        }
        $duree = intdiv(hrtime(true) - $debut, 1_000_000);
        DB::transaction(fn () => $this->terminerEtape($appel, $verrou, $demande, $issue, $duree));

        return $generation->refresh();
    }

    public function annuler(Generation $generation): Generation
    {
        $lot = DB::transaction(function () use ($generation) {
            Projet::lockForUpdate()->findOrFail($generation->projet_id);
            if (Generation::whereKey($generation->id)->where('statut', 'en_cours')->update(['statut' => 'annulee'])) {
                $this->credits->liberer($generation->projet_id);
            }

            return LotIa::where('generation_id', $generation->id)->where('statut', 'envoye')->first();
        });
        if ($lot) {
            // Les demandes déjà traitées restent facturées : la tâche horaire relèvera leur coût.
            try {
                $this->ia->annulerLot($lot->externe);
            } catch (EchecAppel $e) {
                Log::warning('Annulation de lot refusée', ['lot' => $lot->id, 'motif' => $e->motif]);
            }
        }

        return $generation->refresh();
    }

    /** Relève les lots terminés. Appelée par la tâche horaire. */
    public function releverLots(): int
    {
        if (! $this->ia->disponible()) {
            return 0;
        }
        // Serveur arrêté pendant l'envoi : le fournisseur a peut-être reçu le lot.
        foreach (LotIa::where('statut', 'preparation')->where('created_at', '<', now()->subMinutes(15))->get() as $lot) {
            $lot->update(['statut' => 'inconnu']);
            $this->enregistrerLot($lot, [], new EchecAppel('interrompu', facturationInconnue: true));
        }

        return LotIa::where('statut', 'envoye')->oldest('verifie_le')->limit(50)->get()->filter(fn (LotIa $l) => $this->releverLot($l))->count();
    }

    private function envoyerLot(Generation $generation): void
    {
        [$lot, $requetes] = DB::transaction(function () use ($generation) {
            $projet = Projet::lockForUpdate()->findOrFail($generation->projet_id);
            $lot = LotIa::create(['generation_id' => $generation->id]);
            $requetes = [];
            foreach ($generation->etapes()->get() as $etape) {
                [$appel, , , $requete] = $this->reserverEtape($projet, $generation, $etape, $lot);
                $requetes[$appel->id] = $requete;
            }

            return [$lot, $requetes];
        });

        try {
            $lot->update(['externe' => $this->ia->envoyerLot($requetes), 'statut' => 'envoye']);
        } catch (EchecAppel $e) {
            $lot->update(['statut' => $e->facturationInconnue ? 'inconnu' : 'echoue']);
            $this->enregistrerLot($lot, [], $e);
        }
    }

    private function releverLot(LotIa $lot): bool
    {
        // Un seul relevé à la fois : le navigateur et la tâche horaire peuvent arriver ensemble.
        $pris = LotIa::whereKey($lot->id)->where('statut', 'envoye')
            ->where(fn ($q) => $q->whereNull('verifie_le')->orWhere('verifie_le', '<', now()->subSeconds(30)))->update(['verifie_le' => now()]);
        if (! $pris) {
            return false;
        }
        try {
            $resultats = $this->ia->releverLot($lot->externe);
        } catch (EchecAppel $e) {
            Log::warning('Relevé de lot impossible', ['lot' => $lot->id, 'motif' => $e->motif]);

            return false;
        }
        if ($resultats === null) {
            return false;
        }
        // Une demande sans résultat a pu être traitée : sa réservation reste comptée.
        $this->enregistrerLot($lot, $resultats, new EchecAppel('resultat_absent', facturationInconnue: true));
        $lot->update(['statut' => 'releve']);
        try {
            $this->ia->oublierLot($lot->externe);
        } catch (EchecAppel $e) {
            Log::warning('Lot non effacé chez le fournisseur', ['lot' => $lot->id, 'motif' => $e->motif]);
        }

        return true;
    }

    /** @param array<string, ReponseIa|EchecAppel> $resultats */
    private function enregistrerLot(LotIa $lot, array $resultats, EchecAppel $defaut): void
    {
        DB::transaction(function () use ($lot, $resultats, $defaut) {
            $generation = $lot->generation_id ? Generation::find($lot->generation_id) : null;
            if ($generation) {
                Projet::lockForUpdate()->find($generation->projet_id);
            }
            foreach ($lot->appels()->where('statut', 'reserve')->get() as $appel) {
                $issue = $resultats[$appel->id] ?? $defaut;
                $etape = $appel->etape_id ? EtapeIa::find($appel->etape_id) : null;
                $demande = null;
                if ($etape && $generation) {
                    try {
                        // Le livre a pu changer depuis l'envoi : le contrôle porte sur le texte actuel.
                        $demande = $this->contexte->construire(Projet::findOrFail($generation->projet_id), $generation->type, $etape->entree);
                    } catch (ErreurMetier) {
                        // Le texte demandé n'existe plus : seul le coût est enregistré.
                    }
                }
                [$resultat, $motif] = $demande ? $this->controler($demande, $issue) : [null, $issue instanceof EchecAppel ? $issue->motif : 'texte_modifie'];
                $this->budget->solder($appel, $issue, $motif);
                $etape?->update([
                    'statut' => $resultat === null ? 'echouee' : 'reussie', 'resultat' => $resultat, 'motif' => $motif,
                    'cout' => $etape->cout + $appel->cout, 'modele' => $appel->modele, 'version_consigne' => $appel->version_consigne,
                ]);
            }
            if ($generation?->statut === 'en_cours') {
                $reussie = $generation->etapes()->where('statut', 'reussie')->exists();
                $generation->update(['statut' => $reussie ? 'terminee' : 'echouee']);
            }
        });
    }

    /** @return array{AppelIa, string, DemandeIa, Requete}|null Null si l'étape vient d'être abandonnée. */
    private function reserverEtape(Projet $projet, Generation $generation, EtapeIa $etape, ?LotIa $lot = null): ?array
    {
        if ($etape->statut === 'en_cours') {
            if ($etape->verrou_expire_le->isFuture()) {
                throw new ErreurMetier('etape_en_cours', 'Cette étape est déjà en cours.', 409);
            }
            // Étape interrompue : son coût réel est inconnu, la réservation reste comptée.
            AppelIa::where('etape_id', $etape->id)->where('statut', 'reserve')->update(['statut' => 'inconnu', 'motif' => 'interrompu']);
            if ($etape->tentatives >= config('ia.tentatives_max')) {
                $this->abandonner($generation, $etape);

                return null;
            }
        }

        $etapes = $generation->etapes()->get();
        $precedents = $generation->type === 'chapitre' ? $etapes->filter(fn ($e) => $e->position < $etape->position && $e->statut === 'reussie')
            ->flatMap(fn ($e) => array_column($e->resultat['paragraphes'], 'texte'))->values()->all() : [];
        $repetee = $etapes->count() > 1 && ! $lot;
        $demande = $this->contexte->construire($projet, $generation->type, $etape->entree, $repetee, $precedents);
        $ia = $lot ? $this->ia : Fournisseurs::pour($projet);
        $requete = $this->consignes->requete($demande, differe: $lot !== null, fournisseur: $ia->nom());

        $appel = $this->budget->reserver($projet, $requete, $ia->nom(), $lot !== null, [
            'chapitre_id' => $demande->chapitreId, 'etape_id' => $etape->id, 'lot_id' => $lot?->id, 'tentative' => $etape->tentatives + 1,
        ]);
        // Le compteur est porté par le compte : supprimer un projet ne le remet pas à zéro.
        if ($etape->tentatives === 0 && ! $this->credits->projetPaye($projet->id) && ! DB::table('users')->where('id', $projet->user_id)
            ->where('etapes_decouverte', '<', config('bookalvo.etapes_decouverte'))->increment('etapes_decouverte')) {
            throw new ErreurMetier('decouverte_epuisee', "L'offre découverte est épuisée.", 402);
        }

        $verrou = (string) Str::uuid();
        $etape->update([
            'statut' => 'en_cours',
            'tentatives' => $etape->tentatives + 1,
            'motif' => null,
            'verrou' => $verrou,
            'verrou_expire_le' => $lot ? null : now()->addSeconds(config('ia.verrou_secondes')),
        ]);

        return [$appel, $verrou, $demande, $requete];
    }

    private function terminerEtape(AppelIa $appel, string $verrou, DemandeIa $demande, ReponseIa|EchecAppel $issue, int $duree): void
    {
        [$resultat, $motif] = $this->controler($demande, $issue);
        $projetId = Generation::whereHas('etapes', fn ($q) => $q->whereKey($appel->etape_id))->value('projet_id');
        $projet = $projetId ? Projet::lockForUpdate()->find($projetId) : null;
        // Relu après le verrou : l'appel a pu être marqué « inconnu » ou détaché d'un livre supprimé.
        if (! $appel = AppelIa::find($appel->id)) {
            return; // Compte supprimé pendant l'appel.
        }
        $this->budget->solder($appel, $issue, $motif, $duree);
        if (! $projet) {
            return;
        }
        if ($motif !== null) {
            Log::warning("Étape d'IA échouée", ['appel' => $appel->id, 'fonction' => $appel->fonction, 'motif' => $motif]);
        }

        $etape = EtapeIa::findOrFail($appel->etape_id);
        $etape->increment('cout', $appel->cout);
        if ($etape->verrou !== $verrou) {
            return; // L'étape a expiré puis a été reprise : ce résultat tardif est ignoré.
        }
        $etape->update([
            'statut' => $resultat === null ? 'echouee' : 'reussie', 'resultat' => $resultat, 'motif' => $motif,
            'verrou' => null, 'verrou_expire_le' => null, 'duree_ms' => $duree,
            'modele' => $appel->modele, 'version_consigne' => $appel->version_consigne,
        ]);

        $generation = Generation::findOrFail($etape->generation_id);
        if ($generation->statut !== 'en_cours') {
            return;
        }
        if ($resultat === null) {
            if ($etape->tentatives >= config('ia.tentatives_max') || EchecAppel::definitif($motif)) {
                $this->abandonner($generation, $etape);
            }

            return;
        }
        if ($generation->type === 'chapitre') {
            $this->credits->consommer($projet->id);
        }
        if ($generation->etapes()->where('statut', '!=', 'reussie')->doesntExist()) {
            $generation->update(['statut' => 'terminee']);
        }
    }

    /** @return array{array<string, mixed>|null, string|null} Résultat contrôlé, ou motif de l'échec. */
    private function controler(DemandeIa $demande, ReponseIa|EchecAppel $issue): array
    {
        if ($issue instanceof EchecAppel || $issue->contenu === null) {
            return [null, $issue->motif];
        }
        try {
            return [ReponseValide::verifier($demande, $issue->contenu), null];
        } catch (EchecAppel $e) {
            return [null, $e->motif];
        }
    }

    private function abandonner(Generation $generation, EtapeIa $etape): void
    {
        $etape->update(['statut' => 'echouee', 'verrou' => null, 'verrou_expire_le' => null, 'motif' => $etape->motif ?? 'interrompu']);
        $generation->update(['statut' => 'echouee']);
        $this->credits->liberer($generation->projet_id);
    }

    private function exigerFournisseur(): void
    {
        if (! $this->ia->disponible()) {
            throw new ErreurMetier('ia_indisponible', "L'assistance IA n'est pas encore disponible.", 503);
        }
    }
}
