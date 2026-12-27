<?php

namespace App\Ia;

use App\ErreurMetier;
use App\Models\Projet;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Construit la demande à partir du livre enregistré.
 * Le navigateur désigne des éléments ; il n'envoie jamais de consigne libre.
 */
class Contexte
{
    /**
     * Découpe une demande en étapes assez courtes pour l'hébergement et pour rester sous le seuil tarifaire.
     *
     * @param  list<array<string, mixed>>  $entrees
     * @return list<array<string, mixed>>
     */
    public function decouper(Projet $projet, string $type, array $entrees): array
    {
        $etapes = [];
        foreach ($entrees as $entree) {
            if ($type === 'citations') {
                $source = DB::table('sources')->where('projet_id', $projet->id)->where('id', $entree['sourceId'])
                    ->whereIn('statut', ['exploitable', 'partielle'])->first(['texte']) ?? $this->introuvable();
                $debut = 0;
                foreach (self::parties($source->texte, config('ia.volumes.partie_source')) as $partie) {
                    $etapes[] = ['sourceId' => $entree['sourceId'], 'debut' => $debut, 'longueur' => mb_strlen($partie)];
                    $debut += mb_strlen($partie);
                }
            } elseif (in_array($type, ['faits', 'bible', 'correction'], true)) {
                $groupe = [];
                $taille = 0;
                foreach ($this->passages($projet, $entree) as $p) {
                    $longueur = mb_strlen($p['texte']);
                    if ($groupe && $taille + $longueur > config('ia.volumes.groupe_passages')) {
                        $etapes[] = ['passageIds' => $groupe];
                        [$groupe, $taille] = [[], 0];
                    }
                    $groupe[] = $p['id'];
                    $taille += $longueur;
                }
                if ($groupe) {
                    $etapes[] = ['passageIds' => $groupe];
                }
            } else {
                $etapes[] = $entree;
            }
        }
        if (! $etapes) {
            throw new ErreurMetier('rien_a_traiter', "Il n'y a pas encore de texte à traiter.");
        }
        if (count($etapes) > 400) {
            throw new ErreurMetier('demande_trop_longue', 'Cette demande est trop longue. Choisissez moins de contenu.');
        }

        return $etapes;
    }

    /**
     * @param  array<string, mixed>  $entree
     * @param  list<string>  $precedents  Textes déjà proposés par les étapes précédentes.
     */
    public function construire(Projet $projet, string $type, array $entree, bool $repetee = false, array $precedents = []): DemandeIa
    {
        $commun = ['typeProjet' => $projet->type, 'titre' => $projet->titre, 'brief' => $projet->brief,
            'personnages' => $projet->type === 'fiction' ? ($projet->personnages ?? []) : []];
        $demande = fn (array $c, ?string $chapitre = null, array $avertissements = []) => new DemandeIa($type, $commun + $c, $repetee, $chapitre, $avertissements);

        switch ($type) {
            case 'plan':
                [$sources, $coupees] = $this->sourcesDuPlan($projet);

                return $demande(['sources' => $sources], avertissements: $coupees ? ['Vos sources sont longues : seul leur début servira à proposer le plan.'] : []);
            case 'citations':
                $source = DB::table('sources')->where('projet_id', $projet->id)->where('id', $entree['sourceId'])
                    ->whereIn('statut', ['exploitable', 'partielle'])->first() ?? $this->introuvable();

                return $demande(['sourceId' => $source->id, 'nom' => $source->nom, 'texte' => mb_substr($source->texte, $entree['debut'], $entree['longueur'])]);
            case 'faits':
            case 'correction':
            case 'reformulation':
            case 'bible':
                $passages = $this->passages($projet, $entree);

                return $demande([
                    'passages' => $passages,
                    'intention' => $entree['intention'] ?? null,
                    'references' => $type === 'bible' ? $this->references($projet) : [],
                ], $passages[0]['chapitreId'] ?? null);
            case 'changement':
                if (isset($entree['chapitreId'])) {
                    $passages = $this->passages($projet, ['chapitreId' => $entree['chapitreId']]);
                    if (! $passages) {
                        throw new ErreurMetier('rien_a_traiter', "Ce chapitre n'a pas encore de texte.");
                    }

                    return $demande(['consigne' => trim($entree['consigne']), 'passages' => $passages, 'elements' => []], $entree['chapitreId']);
                }

                return $demande(['consigne' => trim($entree['consigne']), 'passages' => [], 'elements' => array_values($entree['elements'] ?? [])]);
            case 'titres':
                return $demande(['indications' => trim((string) ($entree['indications'] ?? '')), 'plan' => DB::table('chapitres')->where('projet_id', $projet->id)->orderBy('position')
                    ->get(['id', 'titre', 'objectif', 'resume'])->map(fn ($c) => (array) $c)->all()]);
            case 'couverture':
                return $demande(['indications' => trim((string) ($entree['indications'] ?? ''))]);
            case 'roue':
                $passage = $this->passages($projet, ['passageIds' => $entree['passageIds']])[0] ?? $this->introuvable();
                // Les positions viennent du navigateur, qui compte en unités UTF-16.
                $brut = mb_convert_encoding($passage['texte'], 'UTF-16LE', 'UTF-8');
                [$debut, $fin] = [(int) $entree['debut'], (int) $entree['fin']];
                $part = fn (int $de, ?int $longueur = null) => mb_convert_encoding(substr($brut, $de * 2, $longueur === null ? null : $longueur * 2), 'UTF-8', 'UTF-16LE');
                $selection = $fin > $debut && $fin * 2 <= strlen($brut) ? $part($debut, $fin - $debut) : '';
                if (trim($selection) === '' || ! mb_check_encoding($selection, 'UTF-8')) {
                    throw new ErreurMetier('selection_introuvable', 'Le texte a changé depuis la sélection. Sélectionnez à nouveau le passage.');
                }
                if (mb_strlen($selection) > config('ia.volumes.roue_selection')) {
                    throw new ErreurMetier('selection_trop_longue', 'Cette sélection est trop longue pour la roue. Choisissez un passage plus court.');
                }
                $voisins = $this->passages($projet, ['chapitreId' => $passage['chapitreId']]);
                $rang = array_search($passage['id'], array_column($voisins, 'id'), true);
                $textes = array_column($voisins, 'texte');
                $volume = config('ia.volumes.roue_contexte');
                $avant = ($entree['avant'] ?? true) ? mb_substr(implode("\n\n", [...array_slice($textes, 0, (int) $rang), $part(0, $debut)]), -$volume) : '';
                $apres = ($entree['apres'] ?? true) ? mb_substr(implode("\n\n", [$part($fin), ...array_slice($textes, (int) $rang + 1)]), 0, $volume) : '';

                return $demande([
                    'passageId' => $passage['id'], 'debut' => $debut, 'fin' => $fin, 'selection' => $selection,
                    'avantTexte' => trim($avant), 'apresTexte' => trim($apres),
                    'x' => max(-1, min(1, (float) ($entree['x'] ?? 0))), 'y' => max(-1, min(1, (float) ($entree['y'] ?? 0))),
                    'idee' => trim((string) ($entree['idee'] ?? '')),
                ], $passage['chapitreId']);
            case 'verification':
                $enonce = DB::table('enonces')->where('projet_id', $projet->id)->where('id', $entree['enonceId'])->first() ?? $this->introuvable();
                $passage = $this->passages($projet, ['passageIds' => [$enonce->passage_id]])[0];
                $references = $this->references($projet);
                if (! $references) {
                    throw new ErreurMetier('aucune_reference', 'Confirmez au moins une preuve ou un élément de la bible avant de demander cet avis.');
                }

                return $demande(['enonceId' => $enonce->id, 'affirmation' => $enonce->texte, 'passage' => $passage, 'references' => $references], $passage['chapitreId']);
            case 'coherence':
                return $demande(['passages' => $this->passages($projet, []), 'references' => $this->references($projet)]);
        }

        $plan = DB::table('chapitres')->where('projet_id', $projet->id)->orderBy('position')
            ->get(['id', 'titre', 'objectif', 'resume'])->map(fn ($c) => (array) $c);
        $chapitre = $plan->firstWhere('id', $entree['chapitreId']) ?? $this->introuvable();
        $c = ['plan' => $plan->all(), 'chapitre' => $chapitre];

        if (in_array($type, ['resume', 'revision', 'intensite', 'interactions'], true)) {
            $passages = $this->passages($projet, ['chapitreId' => $chapitre['id']]);
            if (! $passages) {
                throw new ErreurMetier('rien_a_traiter', "Ce chapitre n'a pas encore de texte.");
            }

            return $demande($c + ['passages' => $passages, 'references' => $type === 'revision' ? $this->references($projet) : []], $chapitre['id']);
        }

        if ($type === 'sections') {
            $existant = implode("\n\n", array_column($this->passages($projet, ['chapitreId' => $chapitre['id']]), 'texte'));

            return $demande($c + ['references' => $this->references($projet), 'existant' => mb_substr($existant, 0, config('ia.volumes.style'))], $chapitre['id']);
        }

        // Rédaction. Seules les références confirmées et choisies par l'auteur sont transmises (R5).
        $ids = array_values(array_unique($entree['referenceIds'] ?? []));
        $references = $this->references($projet, $ids);
        if (count($references) !== count($ids)) {
            $this->introuvable();
        }
        $existant = implode("\n\n", array_column($this->passages($projet, ['chapitreId' => $chapitre['id']]), 'texte'));
        $volume = config('ia.volumes.style');

        return $demande($c + [
            'section' => $entree['section'],
            // Conseils de lecture tirés des mesures du chapitre : des observations, jamais des faits.
            'conseils' => array_values(array_filter(array_map(fn ($t) => trim((string) $t), $entree['conseils'] ?? []))),
            'references' => $references,
            'style' => mb_substr($this->texteDeLAuteur($projet), 0, $volume),
            'precedent' => mb_substr($existant.($existant && $precedents ? "\n\n" : '').implode("\n\n", $precedents), -$volume),
        ], $chapitre['id']);
    }

    /**
     * Paragraphes demandés, ou tout le livre. L'ordre est celui de la lecture.
     *
     * @param  array<string, mixed>  $entree
     * @return list<array{id: string, chapitreId: string, chapitre: string, texte: string, moment: float|null}>
     */
    private function passages(Projet $projet, array $entree): array
    {
        $ids = isset($entree['passageIds']) ? array_values(array_unique($entree['passageIds'])) : null;
        $passages = DB::table('passages')->join('chapitres', 'chapitres.id', '=', 'passages.chapitre_id')
            ->where('passages.projet_id', $projet->id)->where('passages.archive', false)
            ->when($ids !== null, fn ($q) => $q->whereIn('passages.id', $ids))
            ->when(isset($entree['chapitreId']), fn ($q) => $q->where('passages.chapitre_id', $entree['chapitreId']))
            ->orderBy('chapitres.position')->orderBy('passages.position')
            ->get(['passages.id', 'passages.chapitre_id as chapitreId', 'chapitres.titre as chapitre', 'passages.texte', 'passages.moment']);
        if ($ids !== null && $passages->count() !== count($ids)) {
            $this->introuvable();
        }

        return $passages->filter(fn ($p) => trim($p->texte) !== '')->map(fn ($p) => (array) $p)->values()->all();
    }

    /**
     * @param  list<string>|null  $ids
     * @return list<array<string, mixed>>
     */
    private function references(Projet $projet, ?array $ids = null): array
    {
        return DB::table('references_livre')->leftJoin('sources', 'sources.id', '=', 'references_livre.source_id')
            ->where('references_livre.projet_id', $projet->id)->where('references_livre.statut', 'confirmee')
            ->when($ids !== null, fn ($q) => $q->whereIn('references_livre.id', $ids))
            // Ordre stable : une même liste donne le même début de demande, donc un cache utilisable.
            ->orderBy('references_livre.id')
            ->get(['references_livre.id', 'references_livre.contenu', 'references_livre.faits', 'sources.nom as source'])
            ->map(fn ($r) => ['id' => $r->id, 'contenu' => $r->contenu, 'source' => $r->source, 'faits' => self::decrire(json_decode($r->faits, true))])->all();
    }

    /** @param list<array<string, mixed>> $faits */
    private static function decrire(array $faits): string
    {
        return implode(' ; ', array_map(function ($f) {
            $precisions = array_filter([
                $f['population'] ?? null, $f['periode'] ?? null,
                isset($f['moment']) ? "en {$f['moment']}" : null,
                isset($f['validite']['de']) ? "à partir de {$f['validite']['de']}" : null,
                isset($f['validite']['a']) ? "jusqu'à {$f['validite']['a']}" : null,
            ]);

            return "{$f['sujet']}, {$f['attribut']} : {$f['valeur']}".(isset($f['unite']) ? " {$f['unite']}" : '').($precisions ? ' ('.implode(', ', $precisions).')' : '');
        }, $faits));
    }

    /** @return array{list<array{nom: string, texte: string}>, bool} */
    private function sourcesDuPlan(Projet $projet): array
    {
        /** @var Collection<int, object> $sources */
        $sources = DB::table('sources')->where('projet_id', $projet->id)->whereIn('statut', ['exploitable', 'partielle'])->orderBy('id')->get(['nom', 'texte']);
        $part = intdiv(config('ia.volumes.sources_du_plan'), max(1, $sources->count()));

        return [
            $sources->map(fn ($s) => ['nom' => $s->nom, 'texte' => mb_substr($s->texte, 0, $part)])->all(),
            $sources->contains(fn ($s) => mb_strlen($s->texte) > $part),
        ];
    }

    private function texteDeLAuteur(Projet $projet): string
    {
        return DB::table('passages')->join('chapitres', 'chapitres.id', '=', 'passages.chapitre_id')
            ->where('passages.projet_id', $projet->id)->where('passages.archive', false)->whereRaw('char_length(passages.texte) > 80')
            ->orderBy('chapitres.position')->orderBy('passages.position')->limit(30)->pluck('passages.texte')->implode("\n\n");
    }

    /** @return list<string> Parties contiguës, coupées de préférence entre deux paragraphes ou deux phrases. */
    public static function parties(string $texte, int $taille): array
    {
        $parties = [];
        $debut = 0;
        $total = mb_strlen($texte);
        while ($debut < $total) {
            $partie = mb_substr($texte, $debut, $taille);
            if ($debut + $taille < $total) {
                foreach (["\n\n", "\n", '. '] as $limite) {
                    $coupe = mb_strrpos($partie, $limite);
                    if ($coupe !== false && $coupe > $taille / 2) {
                        $partie = mb_substr($partie, 0, $coupe + mb_strlen($limite));
                        break;
                    }
                }
            }
            $parties[] = $partie;
            $debut += mb_strlen($partie);
        }

        return $parties;
    }

    private function introuvable(): never
    {
        throw new ErreurMetier('element_introuvable', "Un élément demandé n'existe pas ou n'est pas confirmé dans ce livre.");
    }
}
