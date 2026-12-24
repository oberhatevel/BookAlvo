<?php

namespace App\Ia;

use App\ErreurMetier;
use App\Livre\Credits;
use App\Models\AppelIa;
use App\Models\Projet;

/**
 * Réserve le coût maximal d'un appel avant de l'envoyer, puis le remplace par le coût réel.
 * Toute écriture se fait projet verrouillé : deux appels simultanés ne peuvent pas dépasser le plafond ensemble.
 */
class Budget
{
    public function __construct(private readonly Tarifs $tarifs, private readonly Credits $credits) {}

    public function plafond(Projet $projet): int
    {
        return config($this->credits->projetPaye($projet->id) ? 'ia.plafonds.projet' : 'ia.plafonds.decouverte');
    }

    /** @return array<string, int|string> */
    public function etat(Projet $projet): array
    {
        $plafond = $this->plafond($projet);
        $cible = min($plafond, config('ia.plafonds.cible'));
        $cout = $projet->cout_ia ?? 0;

        return [
            'cout' => $cout,
            'plafond' => $plafond,
            'cible' => $cible,
            'niveau' => match (true) {
                $cout >= $plafond => 'atteint',
                $cout >= $plafond * config('ia.plafonds.alerte') => 'alerte',
                $cout > $cible => 'cible_depassee',
                default => 'normal',
            },
        ];
    }

    /** Coût réel des appels soldés et coût réservé des appels en cours, depuis le premier du mois. */
    public function depenseDuMois(): int
    {
        return (int) AppelIa::where('created_at', '>=', now()->startOfMonth())->sum('cout');
    }

    /**
     * À appeler dans une transaction, projet verrouillé.
     *
     * @param  array<string, mixed>  $rattachement
     */
    public function reserver(Projet $projet, Requete $requete, string $fournisseur, bool $differe, array $rattachement): AppelIa
    {
        $this->verifierLongueur($requete);
        $reserve = $this->tarifs->coutMaximal($requete, $differe);
        if ($projet->cout_ia + $reserve > $this->plafond($projet)) {
            throw new ErreurMetier('plafond_atteint', "Le budget d'IA de ce livre ne permet plus cette demande.", 402);
        }
        // Garde-fou du site entier : les inscriptions étant ouvertes, le plafond par livre ne borne pas la dépense totale.
        $mois = (int) config('ia.plafonds.mois');
        if ($mois > 0 && $this->depenseDuMois() + $reserve > $mois) {
            throw new ErreurMetier('plafond_mensuel', "L'assistance IA a atteint son budget du mois. Elle rouvrira le mois prochain ; votre livre reste entièrement utilisable sans elle.", 402);
        }
        // Les livraisons de lots n'occupent aucun processus du serveur.
        if (! $differe && AppelIa::where('statut', 'reserve')->where('differe', false)
            ->where('created_at', '>', now()->subSeconds(config('ia.verrou_secondes')))->count() >= config('ia.appels_simultanes_max')) {
            throw new ErreurMetier('ia_occupee', "L'assistance IA est très demandée. Nouvel essai dans quelques secondes.", 429);
        }
        $projet->increment('cout_ia', $reserve);

        return AppelIa::create($rattachement + [
            'user_id' => $projet->user_id,
            'projet_id' => $projet->id,
            'fonction' => $requete->fonction,
            'profil' => $requete->profil,
            'fournisseur' => $fournisseur,
            'modele' => $requete->modele,
            'version_consigne' => $requete->version,
            'differe' => $differe,
            'cout_reserve' => $reserve,
            'cout' => $reserve,
            'euros_par_dollar' => config('ia.euros_par_dollar'),
        ]);
    }

    /** Remplace la réservation par le coût réel. À appeler dans une transaction. */
    public function solder(AppelIa $appel, ReponseIa|EchecAppel $issue, ?string $motif = null, ?int $duree = null): void
    {
        $avant = $appel->cout;
        $appel->motif = $motif ?? $issue->motif;
        $appel->duree_ms = $duree;
        if ($issue instanceof EchecAppel) {
            $appel->statut = $issue->facturationInconnue ? 'inconnu' : 'non_facture';
            $appel->cout = $issue->facturationInconnue ? $appel->cout_reserve : 0;
        } else {
            $c = $issue->consommation;
            $dollars = $this->tarifs->microDollars($appel->profil, $c, $appel->differe);
            $appel->fill([
                'statut' => 'facture',
                'modele' => $issue->modele,
                'tokens_entree' => $c->entree,
                'tokens_cache_ecrit_5m' => $c->cacheEcrit5m,
                'tokens_cache_ecrit_1h' => $c->cacheEcrit1h,
                'tokens_cache_lu' => $c->cacheLu,
                'tokens_sortie' => $c->sortie,
                'tokens_raisonnement' => $c->raisonnement,
                'cout_micro_dollars' => $dollars,
                'cout' => $this->tarifs->enEuros($dollars),
            ]);
        }
        $appel->save();
        if ($appel->projet_id && ($projet = Projet::lockForUpdate()->find($appel->projet_id))) {
            $projet->update(['cout_ia' => max(0, $projet->cout_ia + $appel->cout - $avant)]);
        }
    }

    public function verifierLongueur(Requete $requete): void
    {
        if ($requete->entreeMaximale() > $this->tarifs->profil($requete->profil)['entree_max']) {
            throw new ErreurMetier('demande_trop_longue', 'Ce texte est trop long pour une seule demande. Choisissez moins de contenu.');
        }
    }
}
