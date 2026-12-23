<?php

use App\Ia\BancEssai;
use App\Ia\Generations;
use App\Livre\Credits;
use App\Models\AppelIa;
use App\Models\Generation;
use App\Models\User;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;

Artisan::command('bookalvo:credits {email} {nombre} {montant : Montant HT en centimes} {reference : Référence unique du paiement}', function (Credits $credits) {
    $user = User::where('email', $this->argument('email'))->first();
    $nombre = (int) $this->argument('nombre');
    $montant = (int) $this->argument('montant');
    if (! $user || $nombre < 1 || $nombre > 100 || $montant < 0) {
        $this->error('Compte introuvable, nombre ou montant invalide.');

        return 1;
    }
    if (! $credits->ouvrir($user, $this->argument('reference'), $nombre, $montant)) {
        $this->warn('Cette référence de paiement a déjà été traitée : aucun crédit ajouté.');

        return 1;
    }
    $this->info("{$nombre} crédit(s) ajouté(s).");

    return 0;
})->purpose('Ouvre des crédits après un paiement vérifié');

Artisan::command('bookalvo:nettoyer', function (Generations $generations) {
    // Une génération abandonnée ne doit pas bloquer le livre ni garder un crédit réservé.
    $abandonnees = Generation::where('statut', 'en_cours')->where('differe', false)->where('updated_at', '<', now()->subDays(7))
        ->whereDoesntHave('etapes', fn ($q) => $q->where('updated_at', '>=', now()->subDays(7)))->get();
    $abandonnees->each(fn (Generation $g) => $generations->annuler($g));
    $operations = DB::table('operations')->where('cree_le', '<', now()->subDays(7))->delete();
    $sessions = DB::table('sessions')->where('last_activity', '<', now()->subMinutes(config('session.lifetime'))->timestamp)->delete();
    DB::table('cache')->where('expiration', '<', now()->timestamp)->delete();
    DB::table('password_reset_tokens')->where('created_at', '<', now()->subDay())->delete();
    $lots = $generations->releverLots();
    $this->info("{$lots} lot(s) d'IA relevé(s), {$abandonnees->count()} génération(s), {$operations} opération(s), {$sessions} session(s) nettoyées.");
})->purpose('Nettoyage horaire');

Artisan::command('bookalvo:consommation {--par=fonction : utilisateur, projet, chapitre, fonction ou modele} {--jours=30}', function () {
    $colonne = ['utilisateur' => 'user_id', 'projet' => 'projet_id', 'chapitre' => 'chapitre_id', 'fonction' => 'fonction', 'modele' => 'modele'][$this->option('par')] ?? null;
    if (! $colonne) {
        $this->error('Regroupement inconnu.');

        return 1;
    }
    $euros = fn ($v) => number_format($v / 1e6, 4, ',', ' ').' €';
    $lignes = DB::table('appels_ia')->where('created_at', '>=', now()->subDays((int) $this->option('jours')))
        ->groupBy($colonne, 'fournisseur')->orderByRaw('sum(cout) desc')->limit(200)
        ->selectRaw("coalesce({$colonne}, '(aucun)') as cle, fournisseur, count(*) as appels, sum(tentative > 1) as reessais, sum(statut in ('inconnu', 'reserve')) as inconnus,
            sum(tokens_entree) as entree, sum(tokens_cache_lu) as cache, sum(tokens_sortie) as sortie, sum(tokens_raisonnement) as raisonnement, sum(cout) as cout")->get();
    $this->table([$this->option('par'), 'fournisseur', 'appels', 'réessais', 'non confirmés', 'tokens entrée', 'cache lu', 'sortie', 'dont raisonnement', 'coût'],
        $lignes->map(fn ($l) => [$l->cle, $l->fournisseur, $l->appels, $l->reessais, $l->inconnus, $l->entree, $l->cache, $l->sortie, $l->raisonnement, $euros($l->cout)]));

    return 0;
})->purpose("Coût réel de l'IA, réessais compris");

Artisan::command('bookalvo:banc-essai {--reel : Appelle réellement le fournisseur, de façon payante} {--budget= : Dépense maximale autorisée, en euros} {--profils=economique,courant,avance} {--fonctions= : Toutes par défaut} {--repetitions=1} {--sans-base : Fonctionne sans MySQL, les coûts ne vont que dans le rapport}', function (BancEssai $banc) {
    if ($this->option('sans-base')) {
        AppelIa::saving(fn () => false);
    }

    return $banc->executer($this, array_filter(explode(',', $this->option('profils'))), array_filter(explode(',', (string) $this->option('fonctions'))),
        max(1, min(10, (int) $this->option('repetitions'))), (bool) $this->option('reel'), (float) str_replace(',', '.', (string) $this->option('budget')));
})->purpose('Compare les modèles sur les mêmes textes fictifs. Gratuit sans --reel');
