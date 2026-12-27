<?php

namespace App\Ia;

use Illuminate\Support\Facades\Cache;

/**
 * Réponses fictives, sans réseau ni coût, mais avec des tokens et un cache vraisemblables :
 * le budget, le suivi et l'interface se testent comme en réel. Interdit en production.
 */
class FournisseurSimule implements FournisseurIa
{
    public function nom(): string
    {
        return 'simule';
    }

    public function disponible(): bool
    {
        return true;
    }

    public function repondre(Requete $r): ReponseIa
    {
        $contenu = $this->contenu($r);
        $prefixe = (int) ceil((strlen($r->consigne) + strlen($r->stable)) / 3.2);
        $reste = (int) ceil((strlen($r->variable) + strlen(json_encode($r->schema))) / 3.2);
        $raisonnement = ['low' => 150, 'medium' => 600, 'high' => 1500][$r->effort] ?? 600;
        $sortie = min($r->sortieMax, $raisonnement + (int) ceil(strlen(json_encode($contenu, JSON_UNESCAPED_UNICODE)) / 3.2));
        $cle = 'ia-simulee:'.sha1($r->modele.$r->consigne.$r->stable);
        $enCache = $r->cache && ! Cache::add($cle, true, 300);

        return new ReponseIa($contenu, new Consommation(
            entree: $reste + ($r->cache ? 0 : $prefixe),
            cacheEcrit5m: $r->cache && ! $enCache ? $prefixe : 0,
            cacheLu: $enCache ? $prefixe : 0,
            sortie: $sortie,
            raisonnement: min($raisonnement, $sortie),
        ), $r->modele);
    }

    public function envoyerLot(array $requetes): string
    {
        $lot = 'simule-'.bin2hex(random_bytes(8));
        Cache::put($lot, array_map(serialize(...), $requetes), 86400);

        return $lot;
    }

    public function releverLot(string $lot): ?array
    {
        return array_map(fn ($r) => $this->repondre(unserialize($r, ['allowed_classes' => [Requete::class]])), Cache::get($lot) ?? []);
    }

    public function annulerLot(string $lot): void {}

    public function oublierLot(string $lot): void
    {
        Cache::forget($lot);
    }

    /** @return array<string, mixed> */
    private function contenu(Requete $r): array
    {
        $paragraphes = self::balises($r->variable, 'paragraphe');
        $references = self::balises($r->stable.$r->variable, 'reference');
        $fiction = str_contains($r->stable.$r->variable, 'Genre : roman');
        $fait = fn (string $phrase) => ['sujet' => 'Sujet simulé', 'attribut' => 'valeur', 'valeur' => preg_match('/\d+/', $phrase, $m) ? (int) $m[0] : $phrase]
            + ($fiction ? ['moment' => null, 'validite' => ['de' => null, 'a' => null]] : ['unite' => null, 'population' => null, 'periode' => null]);

        return match ($r->fonction) {
            'plan' => ['chapitres' => [
                ['titre' => '[Simulation] Introduction', 'objectif' => 'Présenter le sujet.'],
                ['titre' => '[Simulation] Méthode', 'objectif' => 'Détailler la démarche.'],
            ]],
            'faits' => ['enonces' => array_merge(...array_values(array_map(fn ($t, $n) => array_map(
                fn ($p) => ['paragraphe' => $n, 'texte' => $p, 'controlable' => true, 'faits' => [$fait($p)]], self::phrases($t),
            ), $paragraphes, array_keys($paragraphes))))],
            'citations' => ['citations' => array_map(
                fn ($p) => ['extrait' => $p, 'faits' => [$fait($p)]], array_slice(self::phrases(self::balises($r->variable, 'document')[1] ?? ''), 0, 5),
            )],
            'bible' => ['elements' => array_merge(...array_values(array_map(fn ($t, $n) => array_map(
                fn ($p) => ['type' => 'fiche', 'contenu' => $p, 'paragraphe' => $n, 'preuve' => $p, 'faits' => [$fait($p)]], self::phrases($t),
            ), $paragraphes, array_keys($paragraphes))))],
            'sections' => ['sections' => array_map(fn ($t) => ['titre' => "[Simulation] {$t}", 'options' => array_map(fn ($o) => [
                'titre' => "Option {$o}", 'resume' => "{$t}, traitée selon l'option {$o}.",
                'elements' => [['type' => 'fiche', 'contenu' => "Personnage de l'option {$o} ({$t})"]],
            ], ['A', 'B'])], ['Ouverture', 'Bascule'])],
            'roue' => ['texte' => '[Simulation '.trim(preg_replace('/\s+/', ' ', self::balises($r->variable, 'demande')[1] ?? '')).'] '.(self::balises($r->variable, 'selection')[1] ?? ''),
                'explication' => '[Simulation] Texte repris tel quel.'],
            'intensite' => ['paragraphes' => array_map(fn ($t, $n) => ['paragraphe' => $n, 'action' => 9, 'emotion' => 1, 'rythme' => 7, 'soutenu' => 4,
                'complexite' => min(10, intdiv(mb_strlen($t), 40)), 'description' => 2, 'naturel' => 7], $paragraphes, array_keys($paragraphes))],
            'titres' => ['recommandation' => '[Simulation] Le premier titre est le plus proche du sujet. Vérifiez qu\'il n\'est pas déjà pris.',
                'titres' => array_map(fn ($n) => ['titre' => "[Simulation] Titre {$n}", 'sousTitre' => $n % 2 ? "Sous-titre {$n}" : '', 'note' => 11 - $n, 'raison' => "Raison du titre {$n}."], range(1, 10))],
            'couverture' => ['description' => '[Simulation] Un soleil clair au-dessus d\'une ligne d\'horizon.',
                'svg' => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 2400"><defs><linearGradient id="ciel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1B3A5C"/><stop offset="1" stop-color="#E9A46A"/></linearGradient></defs><rect width="1600" height="2400" fill="url(#ciel)"/><circle cx="800" cy="1500" r="260" fill="#F6D58B"/><rect y="1760" width="1600" height="640" fill="#12263A"/></svg>'],
            // « Remplacer « A » par « B » » : remplacement mot pour mot ; toute autre consigne ne change rien.
            'changement' => (function () use ($r, $paragraphes) {
                if (! preg_match('~«\\s*(.+?)\\s*»\\s+(?:par|en)\\s+«\\s*(.+?)\\s*»~u', self::balises($r->variable, 'changement')[1] ?? '', $m)) {
                    return ['modifications' => []];
                }
                $modifications = [];
                foreach ($paragraphes ?: self::balises($r->variable, 'element') as $n => $t) {
                    if (str_contains($t, $m[1])) {
                        $modifications[] = ['numero' => $n, 'texte' => str_replace($m[1], $m[2], $t), 'raison' => '[Simulation] Remplacement demandé.'];
                    }
                }

                return ['modifications' => $modifications];
            })(),
            'resume' => ['resume' => '[Simulation] '.mb_substr(implode(' ', $paragraphes), 0, 200)],
            // Les deux premiers personnages se croisent au premier paragraphe, s'ils existent.
            'interactions' => substr_count(self::balises($r->variable, 'personnages')[1] ?? '', "\n") >= 1
                ? ['echanges' => [['a' => 1, 'b' => 2, 'paragraphe' => 1, 'resume' => '[Simulation] Ils se parlent.']], 'relations' => [['a' => 2, 'b' => 1, 'resume' => '[Simulation] Une relation tendue, qui s\'apaise.']]]
                : ['echanges' => [], 'relations' => []],
            'verification' => ['avis' => array_map(
                fn ($t, $n) => ['reference' => $n, 'relation' => 'nuance', 'extrait' => $t, 'explication' => '[Simulation] La référence porte sur un autre périmètre.'],
                array_slice($references, 0, 1), array_slice(array_keys($references), 0, 1),
            )],
            'coherence' => ['ecarts' => count($paragraphes) < 2 ? [] : [[
                'extraits' => [['paragraphe' => 1, 'extrait' => $paragraphes[1]], ['paragraphe' => 2, 'extrait' => $paragraphes[2]]],
                'references' => [], 'explication' => '[Simulation] Ces deux passages se contredisent peut-être.', 'certitude' => 'possible',
            ]]],
            'correction', 'reformulation' => ['paragraphes' => array_map(
                fn ($t, $n) => ['paragraphe' => $n, 'texte' => "{$t} [Simulation]", 'explication' => 'Modification simulée.'], $paragraphes, array_keys($paragraphes),
            )],
            'extrait', 'chapitre' => [
                'paragraphes' => [['texte' => '[Simulation] '.(self::balises($r->variable, 'section')[1] ?? ''), 'references' => $references ? [1] : []]],
                'manques' => [],
            ],
            'revision' => ['synthese' => '[Simulation] Le chapitre tient son objectif.', 'remarques' => array_map(
                fn ($t, $n) => ['paragraphe' => $n, 'extrait' => $t, 'categorie' => 'clarte', 'conseil' => '[Simulation] Précisez ce passage.', 'proposition' => null],
                array_slice($paragraphes, 0, 2), array_slice(array_keys($paragraphes), 0, 2),
            )],
        };
    }

    /** @return array<int, string> Contenus des balises, numérotés à partir de 1. */
    private static function balises(string $texte, string $nom): array
    {
        preg_match_all("~<{$nom}\\b[^>]*>\n(.*?)\n</{$nom}>~su", $texte, $m);

        return $m[1] ? array_combine(range(1, count($m[1])), $m[1]) : [];
    }

    /** @return list<string> Phrases qui contiennent un chiffre. */
    private static function phrases(string $texte): array
    {
        return array_values(array_filter(array_map(trim(...), preg_split('/(?<=[.!?])\s+/u', $texte)), fn ($p) => preg_match('/\d/', $p) && mb_strlen($p) < 2000));
    }
}
