<?php

namespace App\Ia;

use App\Livre\FaitsValides;
use Illuminate\Support\Facades\Validator;

/**
 * Contrôle une réponse par le code avant de l'enregistrer (R1).
 * Une citation introuvable ou un numéro inconnu écarte l'élément entier, quoi que dise le modèle.
 */
class ReponseValide
{
    private int $ecartes = 0;

    private function __construct(private readonly DemandeIa $demande) {}

    /**
     * @param  array<string, mixed>  $contenu
     * @return array<string, mixed>
     *
     * @throws EchecAppel
     */
    public static function verifier(DemandeIa $demande, array $contenu): array
    {
        $valide = Validator::make($contenu, self::regles($demande->type));
        if ($valide->fails()) {
            throw new EchecAppel('reponse_mal_formee');
        }

        return (new self($demande))->controler($valide->validated());
    }

    /** @return array<string, mixed> */
    private static function regles(string $type): array
    {
        $texte = 'required|string|max:20000';
        $court = 'required|string|max:5000';
        $numero = 'required|integer:strict';

        return match ($type) {
            'plan' => ['chapitres' => 'required|list|max:60', 'chapitres.*.titre' => 'required|string|max:255', 'chapitres.*.objectif' => $court],
            'sections' => ['sections' => 'required|list|min:1|max:12', 'sections.*.titre' => 'required|string|max:255',
                'sections.*.options' => 'required|list|min:1|max:4', 'sections.*.options.*.titre' => 'required|string|max:255', 'sections.*.options.*.resume' => 'required|string|max:1500',
                'sections.*.options.*.elements' => 'present|list|max:6', 'sections.*.options.*.elements.*.type' => 'required|in:fiche,evenement,regle',
                'sections.*.options.*.elements.*.contenu' => 'required|string|max:500'],
            'faits' => ['enonces' => 'present|list|max:300', 'enonces.*.paragraphe' => $numero, 'enonces.*.texte' => $texte,
                'enonces.*.controlable' => 'required|boolean:strict', 'enonces.*.faits' => 'present|list'],
            'citations' => ['citations' => 'present|list|max:100', 'citations.*.extrait' => $texte, 'citations.*.faits' => 'present|list'],
            'bible' => ['elements' => 'present|list|max:200', 'elements.*.type' => 'required|in:fiche,evenement,regle', 'elements.*.contenu' => $court,
                'elements.*.paragraphe' => $numero, 'elements.*.preuve' => $texte, 'elements.*.faits' => 'present|list'],
            'resume' => ['resume' => $court],
            'changement' => ['modifications' => 'present|list|max:400', 'modifications.*.numero' => $numero, 'modifications.*.texte' => 'present|string|max:20000', 'modifications.*.raison' => 'required|string|max:1000'],
            'interactions' => ['echanges' => 'present|list|max:500', 'echanges.*.a' => $numero, 'echanges.*.b' => $numero, 'echanges.*.paragraphe' => $numero, 'echanges.*.resume' => 'required|string|max:1000',
                'relations' => 'present|list|max:200', 'relations.*.a' => $numero, 'relations.*.b' => $numero, 'relations.*.resume' => 'required|string|max:2000'],
            'intensite' => ['paragraphes' => 'present|list|max:5000', 'paragraphes.*.paragraphe' => $numero]
                + array_fill_keys(['paragraphes.*.action', 'paragraphes.*.emotion', 'paragraphes.*.rythme', 'paragraphes.*.soutenu', 'paragraphes.*.complexite', 'paragraphes.*.description', 'paragraphes.*.naturel'], $numero),
            'roue' => ['texte' => $texte, 'explication' => $court],
            'titres' => ['titres' => 'required|list|min:1|max:20', 'titres.*.titre' => 'required|string|max:200', 'titres.*.sousTitre' => 'present|nullable|string|max:300',
                'titres.*.note' => 'required|integer', 'titres.*.raison' => 'required|string|max:1000', 'recommandation' => 'required|string|max:3000'],
            'couverture' => ['description' => 'required|string|max:500',
                'svg' => ['required', 'string', fn ($a, $v, $echec) => is_string($v) && ! Illustration::sure($v) && $echec("L'illustration reçue n'est pas un dessin acceptable.")]],
            'verification' => ['avis' => 'present|list|max:300', 'avis.*.reference' => $numero, 'avis.*.relation' => 'required|in:soutient,nuance,contredit,sans_rapport',
                'avis.*.extrait' => 'present|nullable|string|max:20000', 'avis.*.explication' => $court],
            'coherence' => ['ecarts' => 'present|list|max:200', 'ecarts.*.extraits' => 'present|list|max:20', 'ecarts.*.extraits.*.paragraphe' => $numero,
                'ecarts.*.extraits.*.extrait' => $texte, 'ecarts.*.references' => 'present|list|max:20', 'ecarts.*.references.*' => $numero,
                'ecarts.*.explication' => $court, 'ecarts.*.certitude' => 'required|in:probable,possible'],
            'correction', 'reformulation' => ['paragraphes' => 'present|list|max:300', 'paragraphes.*.paragraphe' => $numero,
                'paragraphes.*.texte' => 'required|string|max:100000', 'paragraphes.*.explication' => $court],
            'extrait', 'chapitre' => ['paragraphes' => 'required|list|max:200', 'paragraphes.*.texte' => $texte, 'paragraphes.*.references' => 'present|list|max:50',
                'paragraphes.*.references.*' => $numero, 'manques' => 'present|list|max:50', 'manques.*' => $court],
            'revision' => ['synthese' => $court, 'remarques' => 'present|list|max:50', 'remarques.*.paragraphe' => $numero, 'remarques.*.extrait' => $texte,
                'remarques.*.categorie' => 'required|string|max:30', 'remarques.*.conseil' => $court, 'remarques.*.proposition' => 'present|nullable|string|max:100000'],
        };
    }

    /**
     * @param  array<string, mixed>  $r
     * @return array<string, mixed>
     */
    private function controler(array $r): array
    {
        $c = $this->demande->contexte;
        $resultat = match ($this->demande->type) {
            'plan', 'resume' => $r,
            'couverture' => ['svg' => trim($r['svg']), 'description' => self::ligne($r['description'])],
            // Seuls les personnages et les paragraphes connus sont gardés ; une paire se range toujours dans l'ordre des fiches.
            'interactions' => (function () use ($r) {
                $fiches = array_values($this->demande->contexte['personnages'] ?? []);
                $paire = function (array $e) use ($fiches): ?array {
                    [$a, $b] = [min($e['a'], $e['b']), max($e['a'], $e['b'])];

                    return $a !== $b && isset($fiches[$a - 1]['id'], $fiches[$b - 1]['id']) ? ['a' => $fiches[$a - 1]['id'], 'b' => $fiches[$b - 1]['id']] : null;
                };

                return [
                    'echanges' => $this->garder($r['echanges'], function ($e) use ($paire) {
                        $passage = $this->demande->contexte['passages'][$e['paragraphe'] - 1] ?? null;
                        $p = $paire($e);

                        return $passage && $p ? $p + ['passageId' => $passage['id'], 'resume' => self::ligne($e['resume'])] : null;
                    }),
                    'relations' => $this->garder($r['relations'], fn ($e) => ($p = $paire($e)) ? $p + ['resume' => trim($e['resume'])] : null),
                ];
            })(),
            // Chaque modification porte l'ancienne version, pour le rapport et le retour arrière. Un texte inconnu, inchangé, vidé ou trop long est écarté.
            'changement' => (function () use ($r) {
                $c = $this->demande->contexte;
                $vus = [];

                return ['modifications' => $this->garder($r['modifications'], function ($e) use ($c, &$vus) {
                    $cible = ($c['passages'] ?: $c['elements'])[$e['numero'] - 1] ?? null;
                    $apres = $c['passages'] ? self::ligne($e['texte']) : trim($e['texte']);
                    if (! $cible || isset($vus[$e['numero']]) || $apres === '' || $apres === $cible['texte'] || mb_strlen($apres) > ($cible['max'] ?? 20000)) {
                        return null;
                    }
                    $vus[$e['numero']] = true;

                    return ['cle' => $c['passages'] ? 'passage:'.$cible['id'] : $cible['cle'], 'libelle' => $cible['libelle'] ?? null,
                        'avant' => $cible['texte'], 'apres' => $apres, 'raison' => self::ligne($e['raison'])];
                })];
            })(),
            // Dix au plus, sans doublon, la meilleure note d'abord.
            'titres' => ['recommandation' => trim($r['recommandation']), 'titres' => array_slice(collect($r['titres'])
                ->map(fn ($t) => ['titre' => trim(self::ligne($t['titre']), ' «»"'), 'sousTitre' => self::ligne($t['sousTitre'] ?? ''),
                    'note' => max(0, min(10, (int) $t['note'])), 'raison' => self::ligne($t['raison'])])
                ->filter(fn ($t) => $t['titre'] !== '')->unique(fn ($t) => mb_strtolower($t['titre']))->sortByDesc('note')->values()->all(), 0, 10)],
            // Une mesure par paragraphe connu ; les notes sont ramenées entre 0 et 10.
            'intensite' => ['paragraphes' => $this->garder($r['paragraphes'], function ($e) {
                $passage = $this->demande->contexte['passages'][$e['paragraphe'] - 1] ?? null;
                $note = fn (string $cle) => max(0, min(10, $e[$cle]));

                return $passage ? ['passageId' => $passage['id'], 'action' => $note('action'), 'emotion' => $note('emotion'), 'rythme' => $note('rythme'), 'soutenu' => $note('soutenu'),
                    'complexite' => $note('complexite'), 'description' => $note('description'), 'naturel' => $note('naturel')] : null;
            })],
            'faits' => ['enonces' => $this->garder($r['enonces'], function ($e) {
                $passage = $this->passage($e['paragraphe'], $e['texte']);
                $faits = self::faits($e['faits']);

                return $passage && $faits !== null
                    ? ['passageId' => $passage['id'], 'texte' => $e['texte'], 'controlable' => $e['controlable'], 'faits' => $faits] : null;
            })],
            'citations' => ['sourceId' => $c['sourceId'], 'citations' => $this->garder($r['citations'], function ($e) use ($c) {
                $faits = self::faits($e['faits']);

                return $faits && self::contient($c['texte'], $e['extrait']) ? ['extrait' => $e['extrait'], 'faits' => $faits] : null;
            })],
            'bible' => ['elements' => $this->garder($r['elements'], function ($e) {
                $passage = $this->passage($e['paragraphe'], $e['preuve']);
                $faits = self::faits($e['faits']);

                return $passage && $faits
                    ? ['type' => $e['type'], 'contenu' => $e['contenu'], 'preuve' => $e['preuve'], 'passageId' => $passage['id'], 'faits' => $faits] : null;
            })],
            'verification' => ['enonceId' => $c['enonceId'], 'avis' => $this->garder(
                array_values(array_filter($r['avis'], fn ($a) => $a['relation'] !== 'sans_rapport')),
                function ($a) use ($c) {
                    $reference = $c['references'][$a['reference'] - 1] ?? null;

                    return $reference && self::contient($reference['contenu'], $a['extrait'] ?? '')
                        ? ['referenceId' => $reference['id'], 'relation' => $a['relation'], 'extrait' => $a['extrait'], 'explication' => $a['explication']] : null;
                },
            )],
            'coherence' => ['ecarts' => $this->garder($r['ecarts'], function ($e) {
                $extraits = array_map(fn ($x) => ($p = $this->passage($x['paragraphe'], $x['extrait'])) ? ['passageId' => $p['id'], 'extrait' => $x['extrait']] : null, $e['extraits']);
                $references = $this->referenceIds($e['references']);
                // Un écart oppose au moins deux éléments, tous retrouvés dans le livre.
                if (! $extraits || in_array(null, $extraits, true) || $references === null || count($extraits) + count($references) < 2) {
                    return null;
                }

                return ['extraits' => $extraits, 'referenceIds' => $references, 'explication' => $e['explication'], 'certitude' => $e['certitude']];
            })],
            'correction', 'reformulation' => ['paragraphes' => $this->garder(
                array_values(array_filter($r['paragraphes'], fn ($p) => ($c['passages'][$p['paragraphe'] - 1]['texte'] ?? null) !== $p['texte'])),
                function ($p) use ($c) {
                    $passage = $c['passages'][$p['paragraphe'] - 1] ?? null;

                    return $passage ? ['passageId' => $passage['id'], 'avant' => $passage['texte'], 'texte' => self::ligne($p['texte']), 'explication' => $p['explication'],
                        'chiffresAjoutes' => Nombres::ajoutes($p['texte'], $passage['texte'])] : null;
                },
            )],
            // Un ouvrage documentaire ne reçoit aucun élément proposé par l'IA : ses références viennent de ses sources.
            'sections' => ['sections' => array_map(fn ($s) => ['titre' => self::ligne($s['titre']), 'options' => array_map(fn ($o) => [
                'titre' => self::ligne($o['titre']), 'resume' => self::ligne($o['resume']),
                'elements' => $c['typeProjet'] === 'fiction' ? array_map(fn ($e) => ['type' => $e['type'], 'contenu' => self::ligne($e['contenu'])], $o['elements']) : [],
            ], $s['options'])], $r['sections'])],
            'roue' => ['passageId' => $c['passageId'], 'debut' => $c['debut'], 'fin' => $c['fin'], 'avant' => $c['selection'],
                'texte' => self::ligne($r['texte']), 'explication' => $r['explication'], 'chiffresAjoutes' => Nombres::ajoutes($r['texte'], $c['selection'].' '.$c['idee'])],
            'extrait', 'chapitre' => $this->redaction($r),
            'revision' => ['synthese' => $r['synthese'], 'remarques' => $this->garder($r['remarques'], function ($e) {
                $passage = $this->passage($e['paragraphe'], $e['extrait']);

                return $passage ? ['passageId' => $passage['id'], 'avant' => $passage['texte'], 'extrait' => $e['extrait'], 'categorie' => $e['categorie'], 'conseil' => $e['conseil'],
                    'proposition' => $e['proposition'] === null ? null : self::ligne($e['proposition']),
                    'chiffresAjoutes' => Nombres::ajoutes($e['proposition'] ?? '', $passage['texte'])] : null;
            })],
        };

        return $resultat + ['ecartes' => $this->ecartes];
    }

    /** Retire les identifiants techniques d'un contexte, à tous les niveaux. */
    private static function sansIdentifiants(mixed $valeur): mixed
    {
        if (! is_array($valeur)) {
            return $valeur;
        }
        $garde = [];
        foreach ($valeur as $cle => $v) {
            if (! is_string($cle) || ! preg_match('/^id$|Id$|_id$/', $cle)) {
                $garde[$cle] = self::sansIdentifiants($v);
            }
        }

        return $garde;
    }

    /**
     * @param  array<string, mixed>  $r
     * @return array<string, mixed>
     */
    private function redaction(array $r): array
    {
        $c = $this->demande->contexte;
        // Sans les identifiants : un chiffre inventé ne doit pas passer pour connu parce qu'il figure dans l'un d'eux.
        $origine = json_encode(self::sansIdentifiants([$c['titre'], $c['brief'], $c['chapitre'], $c['section'], $c['references'], $c['precedent']]), JSON_UNESCAPED_UNICODE);
        $paragraphes = [];
        foreach ($r['paragraphes'] as $p) {
            // Le modèle peut se tromper de numéro : la référence inconnue est retirée, le texte reste à relire.
            $connues = array_values(array_filter($p['references'], fn ($n) => isset($c['references'][$n - 1])));
            $this->ecartes += count($p['references']) - count($connues);
            $paragraphes[] = [
                'texte' => self::ligne($p['texte']),
                'referenceIds' => $this->referenceIds($connues),
                'chiffresAjoutes' => $c['typeProjet'] === 'documentaire' ? Nombres::ajoutes($p['texte'], $origine) : [],
            ];
        }

        return ['paragraphes' => $paragraphes, 'manques' => $r['manques']];
    }

    /**
     * @param  list<array<string, mixed>>  $elements
     * @param  callable(array<string, mixed>): ?array<string, mixed>  $transformer
     * @return list<array<string, mixed>>
     */
    private function garder(array $elements, callable $transformer): array
    {
        $gardes = array_values(array_filter(array_map($transformer, $elements)));
        $this->ecartes += count($elements) - count($gardes);

        return $gardes;
    }

    /** @return array<string, mixed>|null Le paragraphe, si l'extrait y figure mot pour mot. */
    private function passage(int $numero, string $extrait): ?array
    {
        $passage = $this->demande->contexte['passages'][$numero - 1] ?? null;

        return $passage && trim($extrait) !== '' && str_contains($passage['texte'], $extrait) ? $passage : null;
    }

    /**
     * @param  list<int>  $numeros
     * @return list<string>|null Null si un numéro n'existe pas.
     */
    private function referenceIds(array $numeros): ?array
    {
        $ids = array_map(fn ($n) => $this->demande->contexte['references'][$n - 1]['id'] ?? null, $numeros);

        return in_array(null, $ids, true) ? null : array_values(array_unique($ids));
    }

    /** Seuls les blancs peuvent différer : un PDF coupe les lignes. Le moteur refait ce contrôle à l'ajout. */
    private static function contient(string $texte, string $extrait): bool
    {
        $compact = fn (string $t) => trim(preg_replace('/[\s\x{A0}\x{202F}]+/u', ' ', $t));

        return $compact($extrait) !== '' && str_contains($compact($texte), $compact($extrait));
    }

    /** Un paragraphe du livre tient sur une ligne. */
    private static function ligne(string $texte): string
    {
        return trim(preg_replace('/\s*\R\s*/u', ' ', $texte));
    }

    /**
     * @param  list<mixed>  $faits
     * @return list<array<string, mixed>>|null Null si un fait est mal formé.
     */
    private static function faits(array $faits): ?array
    {
        $propres = array_map(function ($fait) {
            if (! is_array($fait)) {
                return $fait;
            }
            if (is_array($fait['validite'] ?? null)) {
                $fait['validite'] = array_filter($fait['validite'], fn ($v) => $v !== null) ?: null;
            }

            return array_filter($fait, fn ($v) => $v !== null && $v !== '');
        }, $faits);

        return FaitsValides::accepte($propres) ? $propres : null;
    }
}
