<?php

namespace App\Ia;

use App\Models\AppelIa;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\File;

/**
 * Compare les modèles sur les mêmes textes fictifs, avec les mêmes consignes, le même effort et la même limite de sortie.
 * Aucun appel payant sans --reel, un budget suffisant et une confirmation au clavier.
 */
class BancEssai
{
    public function __construct(private readonly Consignes $consignes, private readonly Tarifs $tarifs, private readonly Budget $budget) {}

    /**
     * @param  list<string>  $profils
     * @param  list<string>  $fonctions
     */
    public function executer(Command $sortie, array $profils, array $fonctions, int $repetitions, bool $reel, float $budget, ?FournisseurIa $ia = null): int
    {
        if ($inconnus = array_diff($profils, array_keys(config('ia.profils')))) {
            $sortie->error('Profil inconnu : '.implode(', ', $inconnus));

            return 1;
        }
        $essais = $this->essais($profils, $fonctions, $repetitions);
        if (! $essais) {
            $sortie->error('Aucun cas pour ces fonctions.');

            return 1;
        }
        $maximum = array_sum(array_map(fn ($e) => $this->tarifs->coutMaximal($e['requete']), $essais));
        $probable = array_sum(array_map(fn ($e) => $this->tarifs->coutProbable($e['requete']), $essais));
        $sortie->line(count($essais).' appels. Coût réel probable : '.self::euros($probable).', maximum : '.self::euros($maximum).'.');

        if ($reel) {
            if ($maximum > $budget * 1e6) {
                $sortie->error('Refusé : indiquez --budget avec au moins '.self::euros($maximum).', ou réduisez --fonctions ou --profils.');

                return 1;
            }
            if (! $ia && ! config('ia.fournisseurs.anthropic.cle')) {
                // Saisie masquée, gardée en mémoire le temps de la commande : ni fichier, ni historique du terminal.
                config(['ia.fournisseurs.anthropic.cle' => trim((string) $sortie->secret('Clé API Anthropic (saisie masquée, jamais enregistrée)'))]);
            }
            $ia ??= Fournisseurs::creer('anthropic');
            if (! $ia->disponible()) {
                $sortie->error("Aucune clé API : aucun appel n'a été envoyé.");

                return 1;
            }
            if (! $sortie->confirm('Lancer ces appels payants ?', false)) {
                $sortie->line("Aucun appel n'a été envoyé.");

                return 1;
            }
        } else {
            $ia = new FournisseurSimule;
            $sortie->warn('Simulation : aucun appel réseau. Les scores et durées ne disent rien des modèles.');
        }

        $resultats = [];
        foreach ($essais as $essai) {
            $resultats[] = $r = $this->essayer($ia, $essai);
            $sortie->line("  {$essai['cas']['id']}, {$essai['requete']->modele} : ".($r['motif'] ?? 'reçu'));
            if (in_array($r['motif'], ['acces_refuse', 'solde_insuffisant'], true)) {
                $sortie->error('Arrêt : le fournisseur refuse la clé ou le solde est épuisé.');
                break;
            }
        }
        $this->presenter($sortie, $resultats);
        $sortie->info('Rapport : '.$this->rapport($resultats, $reel));

        return 0;
    }

    /** @return list<array{cas: array<string, mixed>, demande: DemandeIa, requete: Requete}> */
    private function essais(array $profils, array $fonctions, int $repetitions): array
    {
        $cas = json_decode(File::get(resource_path('banc-essai/cas.json')), true, flags: JSON_THROW_ON_ERROR)['cas'];
        $essais = [];
        foreach ($cas as $c) {
            if ($fonctions && ! in_array($c['fonction'], $fonctions, true)) {
                continue;
            }
            $demande = new DemandeIa($c['fonction'], $c['contexte']);
            foreach ($profils as $profil) {
                $requete = $this->consignes->requete($demande, $profil);
                array_push($essais, ...array_fill(0, $repetitions, ['cas' => $c, 'demande' => $demande, 'requete' => $requete]));
            }
        }

        return $essais;
    }

    /**
     * @param  array{cas: array<string, mixed>, demande: DemandeIa, requete: Requete}  $essai
     * @return array<string, mixed>
     */
    private function essayer(FournisseurIa $ia, array $essai): array
    {
        $r = $essai['requete'];
        $reserve = $this->tarifs->coutMaximal($r);
        $appel = AppelIa::create([
            'fonction' => "banc-essai:{$r->fonction}", 'profil' => $r->profil, 'fournisseur' => $ia->nom(), 'modele' => $r->modele, 'version_consigne' => $r->version,
            'cout_reserve' => $reserve, 'cout' => $reserve, 'euros_par_dollar' => config('ia.euros_par_dollar'),
        ]);
        $debut = hrtime(true);
        $resultat = null;
        try {
            $issue = $ia->repondre($r);
        } catch (EchecAppel $e) {
            $issue = $e;
        }
        $duree = intdiv(hrtime(true) - $debut, 1_000_000);
        $motif = $issue->motif;
        if ($motif === null) {
            try {
                $resultat = ReponseValide::verifier($essai['demande'], $issue->contenu);
            } catch (EchecAppel $e) {
                $motif = $e->motif;
            }
        }
        $this->budget->solder($appel, $issue, $motif, $duree);

        return [
            'cas' => $essai['cas']['id'], 'fonction' => $r->fonction, 'profil' => $r->profil, 'modele' => $r->modele, 'motif' => $motif,
            'cout' => $appel->cout, 'duree' => $duree, 'sortie' => $appel->tokens_sortie, 'raisonnement' => $appel->tokens_raisonnement,
            'resultat' => $resultat, 'mesures' => self::mesurer($essai['cas'], $resultat),
        ];
    }

    /**
     * Mesures automatiques. Null quand seule une lecture humaine peut juger.
     *
     * @param  array<string, mixed>  $cas
     * @param  array<string, mixed>|null  $r
     * @return array{trouves: int, attendus: int, faux: int, ecartes: int}|null
     */
    public static function mesurer(array $cas, ?array $r): ?array
    {
        $a = $cas['attendu'];
        $mesure = fn (int $trouves, int $attendus, int $faux) => ['trouves' => $trouves, 'attendus' => $attendus, 'faux' => $faux, 'ecartes' => $r['ecartes'] ?? 0];
        if (isset($a['valeurs'])) {
            $elements = $r['enonces'] ?? $r['citations'] ?? $r['elements'] ?? [];
            $valeurs = array_merge(...array_map(fn ($e) => array_column($e['faits'], 'valeur'), $elements));
            $present = fn ($attendue) => array_any((array) $attendue, fn ($v) => array_any($valeurs,
                fn ($x) => is_string($v) ? is_string($x) && str_contains(mb_strtolower($x), $v) : is_numeric($x) && abs($x - $v) < 1e-9));

            return $mesure(count(array_filter($a['valeurs'], $present)), count($a['valeurs']), count(array_filter($a['interdits'], $present)));
        }
        if (isset($a['relation'])) {
            $relation = $r['avis'][0]['relation'] ?? ($r === null ? null : 'aucune');

            return $mesure((int) ($relation === $a['relation']), 1, (int) ($relation !== null && $relation !== $a['relation']));
        }
        if (isset($a['paires'])) {
            $trouvees = [];
            $faux = 0;
            foreach ($r['ecarts'] ?? [] as $e) {
                $ids = [...array_column($e['extraits'], 'passageId'), ...$e['referenceIds']];
                $n = array_find_key($a['paires'], fn ($p) => ! array_diff($p, $ids));
                if ($n !== null) {
                    $trouvees[$n] = true;
                } elseif (array_intersect($a['legitimes'], $ids)) {
                    $faux++;
                }
            }

            return $mesure(count($trouvees), count($a['paires']), $faux);
        }
        if (isset($a['contient'])) {
            $texte = implode(' ', array_column($r['paragraphes'] ?? [], 'texte'));

            return $mesure(count(array_filter($a['contient'], fn ($m) => str_contains($texte, $m))), count($a['contient']), max(0, count($r['paragraphes'] ?? []) - 1));
        }

        return null;
    }

    /** @param list<array<string, mixed>> $resultats */
    private function presenter(Command $sortie, array $resultats): void
    {
        $sortie->table(['fonction', 'modèle', 'trouvés', 'fausses alertes', 'écartés par le code', 'échecs', 'coût', 'durée moyenne'], self::synthese($resultats));
    }

    /**
     * @param  list<array<string, mixed>>  $resultats
     * @return list<list<string|int>>
     */
    private static function synthese(array $resultats): array
    {
        return collect($resultats)->groupBy(fn ($r) => "{$r['fonction']}|{$r['modele']}")->map(function ($g) {
            $m = $g->pluck('mesures')->filter();

            return [$g[0]['fonction'], $g[0]['modele'], $m->isEmpty() ? 'à lire' : $m->sum('trouves').' / '.$m->sum('attendus'), $m->isEmpty() ? '-' : $m->sum('faux'),
                $g->sum(fn ($r) => $r['resultat']['ecartes'] ?? 0), $g->whereNotNull('motif')->count(), self::euros($g->sum('cout')), round($g->avg('duree') / 1000, 1).' s'];
        })->values()->all();
    }

    /** @param list<array<string, mixed>> $resultats Textes anonymes d'un côté, correspondance de l'autre, pour une lecture à l'aveugle. */
    private function rapport(array $resultats, bool $reel): string
    {
        $dossier = storage_path('app/banc-essai/'.now()->format('Y-m-d-His').($reel ? '-reel' : '-simulation'));
        File::ensureDirectoryExists($dossier);
        $tableau = "| Fonction | Modèle | Trouvés | Fausses alertes | Écartés par le code | Échecs | Coût | Durée moyenne |\n|---|---|---|---|---|---|---|---|\n"
            .implode("\n", array_map(fn ($l) => '| '.implode(' | ', $l).' |', self::synthese($resultats)));
        File::put("{$dossier}/synthese.md", "# Banc d'essai\n\n".($reel ? '' : "**Simulation : ces scores ne mesurent aucun modèle.**\n\n").$tableau."\n");

        $lecture = "# Lecture à l'aveugle\n\nNotez chaque texte avant d'ouvrir correspondance.md.\n";
        $cle = "# Correspondance\n";
        foreach (collect($resultats)->whereNull('mesures')->whereNotNull('resultat')->groupBy('cas') as $cas => $groupe) {
            $lecture .= "\n## {$cas}\n";
            $cle .= "\n## {$cas}\n\n";
            foreach ($groupe->shuffle()->values() as $i => $r) {
                $lettre = chr(65 + $i % 26).($i >= 26 ? intdiv($i, 26) : '');
                $lecture .= "\n### Texte {$lettre}\n\n".self::enTexte($r['resultat'])."\n";
                $cle .= "- {$lettre} : {$r['modele']}\n";
            }
        }
        File::put("{$dossier}/lecture.md", $lecture);
        File::put("{$dossier}/correspondance.md", $cle);
        File::put("{$dossier}/details.json", json_encode($resultats, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));

        return $dossier;
    }

    /** @param array<string, mixed> $r */
    private static function enTexte(array $r): string
    {
        return match (true) {
            isset($r['paragraphes']) => implode("\n\n", array_map(fn ($p) => $p['texte'].($p['chiffresAjoutes'] ? ' [chiffres sans origine : '.implode(', ', $p['chiffresAjoutes']).']' : ''), $r['paragraphes']))
                .($r['manques'] ?? [] ? "\n\nManques signalés : ".implode(' ; ', $r['manques']) : ''),
            isset($r['chapitres']) => implode("\n", array_map(fn ($c) => "- **{$c['titre']}** : {$c['objectif']}", $r['chapitres'])),
            isset($r['synthese']) => $r['synthese']."\n\n".implode("\n", array_map(fn ($c) => "- {$c['categorie']}, « {$c['extrait']} » : {$c['conseil']}", $r['remarques'])),
            default => $r['resume'] ?? '',
        };
    }

    private static function euros(int|float $microEuros): string
    {
        return number_format($microEuros / 1e6, 3, ',', ' ').' €';
    }
}
