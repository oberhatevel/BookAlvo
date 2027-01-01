<?php

namespace App\Livre;

use App\ErreurMetier;
use App\Models\Projet;
use Illuminate\Support\Facades\DB;

/**
 * Enregistre en une seule transaction les changements calculés par le moteur.
 * Tout passe ou rien ne passe.
 */
class Synchronisation
{
    /**
     * @param  array<string, mixed>  $envoi  Données déjà validées.
     * @return int Nouvelle révision du projet.
     */
    public function enregistrer(string $projetId, array $envoi): int
    {
        return DB::transaction(function () use ($projetId, $envoi) {
            // Verrou : deux enregistrements du même projet ne se croisent jamais.
            $projet = Projet::lockForUpdate()->findOrFail($projetId);

            $dejaFait = DB::table('operations')
                ->where(['projet_id' => $projetId, 'id' => $envoi['operationId']])
                ->value('revision');
            if ($dejaFait !== null) {
                return $dejaFait;
            }
            if ($projet->revision !== $envoi['revisionBase']) {
                throw new ErreurMetier(
                    'conflit',
                    'Le livre a été modifié ailleurs. Rechargez-le avant de continuer.',
                    409,
                    ['revision' => $projet->revision],
                );
            }

            $this->chapitres($projetId, $envoi['chapitres'] ?? []);
            $this->sources($projetId, $envoi['sources'] ?? []);
            $this->references($projetId, $envoi['references'] ?? []);
            $this->passages($projetId, $envoi['passages'] ?? []);
            $changes = $this->enonces($projetId, $envoi['enonces'] ?? []);
            $this->verdicts($projetId, $envoi['verdicts'] ?? []);
            // Après les décisions : l'auteur a pu décider, puis modifier le texte avant l'envoi.
            DB::table('verdicts')->where('projet_id', $projetId)->whereIn('enonce_id', $changes)->update(['a_reexaminer' => true]);
            $this->suppressions($projetId, $envoi);
            $this->perimerVerdicts($projetId);

            $projet->update(['revision' => $projet->revision + 1]);
            DB::table('operations')->insert([
                'projet_id' => $projetId, 'id' => $envoi['operationId'], 'revision' => $projet->revision,
            ]);

            return $projet->revision;
        }, 3);
    }

    /** @param list<array<string, mixed>> $chapitres */
    private function chapitres(string $projetId, array $chapitres): void
    {
        $this->remplacer('chapitres', $projetId, array_map(fn ($c) => [
            'id' => $c['id'],
            'position' => $c['position'],
            'titre' => $c['titre'],
            'objectif' => $c['objectif'] ?? null,
            'resume' => $c['resume'] ?? null,
            'citation' => $c['citation'] ?? null,
            'citation_auteur' => $c['citationAuteur'] ?? null,
            'role' => $c['role'] ?? null,
            'etat' => $c['etat'],
        ], $chapitres));
    }

    /** @param list<array<string, mixed>> $sources */
    private function sources(string $projetId, array $sources): void
    {
        $this->remplacer('sources', $projetId, array_map(fn ($s) => [
            'id' => $s['id'],
            'nom' => $s['nom'],
            // Le texte d'une source retirée n'est pas conservé.
            'texte' => $s['statut'] === 'retiree' ? '' : $s['texte'],
            'pages' => self::json($s['pages'] ?? null),
            'metadonnees' => self::json($s['metadonnees'] ?? null),
            'statut' => $s['statut'],
            'publique' => $s['publique'] ?? false,
        ], $sources));
    }

    /** @param list<array<string, mixed>> $references */
    private function references(string $projetId, array $references): void
    {
        $anciennes = $this->existants('references_livre', $projetId, $references, ['id', 'version', 'contenu', 'faits', 'statut']);
        $versions = [];
        foreach ($references as $r) {
            $ancienne = $anciennes[$r['id']] ?? null;
            $inchangee = $ancienne
                && $ancienne->contenu === $r['contenu']
                && $ancienne->statut === $r['statut']
                && self::canonique(json_decode($ancienne->faits, true)) === self::canonique($r['faits']);
            if ($this->versionNouvelle($ancienne, $r['version'], $inchangee)) {
                $versions[] = [
                    'reference_id' => $r['id'], 'version' => $r['version'], 'contenu' => $r['contenu'],
                    'faits' => self::json($r['faits']), 'statut' => $r['statut'],
                ];
            }
        }
        $this->remplacer('references_livre', $projetId, array_map(fn ($r) => [
            'id' => $r['id'],
            'source_id' => $r['sourceId'] ?? null,
            'type' => $r['type'],
            'contenu' => $r['contenu'],
            'faits' => self::json($r['faits']),
            'statut' => $r['statut'],
            'version' => $r['version'],
            'localisation' => self::json($r['localisation'] ?? null),
        ], $references));
        $this->inserer('versions_references', $versions);
    }

    /** @param list<array<string, mixed>> $passages */
    private function passages(string $projetId, array $passages): void
    {
        $anciens = $this->existants('passages', $projetId, $passages, ['id', 'version', 'texte', 'moment']);
        $versions = [];
        foreach ($passages as $p) {
            $ancien = $anciens[$p['id']] ?? null;
            $moment = isset($p['moment']) ? (float) $p['moment'] : null;
            $inchange = $ancien && $ancien->texte === $p['texte'] && $ancien->moment === $moment;
            if ($this->versionNouvelle($ancien, $p['version'], $inchange)) {
                $versions[] = [
                    'passage_id' => $p['id'], 'version' => $p['version'],
                    'texte' => $p['texte'], 'moment' => $moment,
                ];
            }
        }
        $this->remplacer('passages', $projetId, array_map(fn ($p) => [
            'id' => $p['id'],
            'chapitre_id' => $p['chapitreId'],
            'position' => $p['position'],
            'texte' => $p['texte'],
            'version' => $p['version'],
            'archive' => $p['archive'],
            'moment' => $p['moment'] ?? null,
            'forme' => self::json($p['forme'] ?? null),
        ], $passages));
        $this->inserer('versions_passages', $versions);
    }

    /**
     * @param  list<array<string, mixed>>  $enonces
     * @return list<string> Énoncés modifiés, dont les verdicts sont à réexaminer.
     */
    private function enonces(string $projetId, array $enonces): array
    {
        $anciens = $this->existants('enonces', $projetId, $enonces, ['id', 'passage_id', 'texte', 'faits']);
        $changes = [];
        foreach ($enonces as $e) {
            $ancien = $anciens[$e['id']] ?? null;
            if ($ancien && ($e['obsolete'] || $ancien->passage_id !== $e['passageId'] || $ancien->texte !== $e['texte']
                || self::canonique(json_decode($ancien->faits, true)) !== self::canonique($e['faits']))) {
                $changes[] = $e['id'];
            }
        }
        $this->remplacer('enonces', $projetId, array_map(fn ($e) => [
            'id' => $e['id'],
            'passage_id' => $e['passageId'],
            'passage_version' => $e['passageVersion'],
            'debut' => $e['debut'],
            'fin' => $e['fin'],
            'texte' => $e['texte'],
            'faits' => self::json($e['faits']),
            'controlable' => $e['controlable'],
            'obsolete' => $e['obsolete'],
        ], $enonces));

        return $changes;
    }

    /**
     * Un verdict enregistré ne change plus : seules la décision de l'auteur
     * et le passage à « à réexaminer » sont acceptés.
     *
     * @param  list<array<string, mixed>>  $verdicts
     */
    private function verdicts(string $projetId, array $verdicts): void
    {
        $existants = $this->existants('verdicts', $projetId, $verdicts, ['id', 'valeur', 'a_reexaminer', 'decision']);
        $rang = (int) DB::table('verdicts')->where('projet_id', $projetId)->max('rang');
        $lignes = $utilisees = $liens = [];

        foreach ($verdicts as $v) {
            $decision = $v['decision']['type'] ?? null;
            $motif = $v['decision']['motif'] ?? null;
            $existant = $existants[$v['id']] ?? null;
            $valeur = $existant->valeur ?? $v['valeur'];
            if ($decision === 'valide' && in_array($valeur, ['contradictoire', 'sans_reference'], true)) {
                throw new ErreurMetier('decision_refusee', 'Sans référence compatible, seul un écart motivé peut être accepté.');
            }
            if ($existant) {
                $modification = ['a_reexaminer' => $existant->a_reexaminer || $v['aReexaminer']];
                if ($decision !== null) {
                    if ($existant->a_reexaminer && $existant->decision === null) {
                        throw new ErreurMetier('verdict_perime', 'Le verdict est périmé : relancez le contrôle.');
                    }
                    $modification += ['decision' => $decision, 'motif' => $motif];
                }
                DB::table('verdicts')->where('id', $v['id'])->update($modification);

                continue;
            }
            $commun = ['projet_id' => $projetId, 'verdict_id' => $v['id']];
            $lignes[] = [
                'id' => $v['id'], 'projet_id' => $projetId, 'enonce_id' => $v['enonceId'], 'rang' => ++$rang,
                'valeur' => $v['valeur'], 'passage_version' => $v['passageVersion'],
                'a_reexaminer' => $v['aReexaminer'], 'decision' => $decision, 'motif' => $motif,
            ];
            foreach ($v['referenceVersions'] as $referenceId => $version) {
                $utilisees[] = $commun + ['reference_id' => $referenceId, 'version' => $version];
            }
            foreach ($v['liens'] as $l) {
                $liens[] = $commun + [
                    'id' => $l['id'], 'reference_id' => $l['referenceId'],
                    'relation' => $l['relation'], 'explication' => $l['explication'],
                ];
            }
        }
        $this->inserer('verdicts', $lignes);
        $this->inserer('verdict_references', $utilisees);
        $this->inserer('liens', $liens);
    }

    /** @param array<string, mixed> $envoi */
    private function suppressions(string $projetId, array $envoi): void
    {
        DB::table('enonces')->where('projet_id', $projetId)->whereIn('id', $envoi['enoncesSupprimes'] ?? [])->delete();

        $chapitres = $envoi['chapitresSupprimes'] ?? [];
        if (DB::table('passages')->where('projet_id', $projetId)->whereIn('chapitre_id', $chapitres)->exists()) {
            throw new ErreurMetier('chapitre_non_vide', 'Un chapitre qui contient ou a contenu du texte ne peut pas être supprimé.');
        }
        DB::table('chapitres')->where('projet_id', $projetId)->whereIn('id', $chapitres)->delete();
    }

    /** Filet de sécurité côté serveur pour la règle R3, même si le navigateur a oublié de le signaler. */
    private function perimerVerdicts(string $projetId): void
    {
        DB::table('verdicts as v')
            ->join('enonces as e', 'e.id', '=', 'v.enonce_id')
            ->join('passages as p', 'p.id', '=', 'e.passage_id')
            ->where('v.projet_id', $projetId)->where('v.a_reexaminer', false)
            ->where(fn ($q) => $q->whereColumn('v.passage_version', '!=', 'p.version')->orWhere('e.obsolete', true))
            ->update(['v.a_reexaminer' => true]);

        DB::table('verdicts as v')
            ->join('verdict_references as u', 'u.verdict_id', '=', 'v.id')
            ->join('references_livre as r', 'r.id', '=', 'u.reference_id')
            ->where('v.projet_id', $projetId)->where('v.a_reexaminer', false)
            ->whereColumn('u.version', '!=', 'r.version')
            ->update(['v.a_reexaminer' => true]);
    }

    private function versionNouvelle(?object $ancien, int $version, bool $inchange): bool
    {
        if (! $ancien) {
            return true;
        }
        if ($version < $ancien->version || ($version === $ancien->version && ! $inchange)) {
            throw new ErreurMetier('version_invalide', 'Un texte modifié doit porter une nouvelle version.');
        }

        return $version > $ancien->version;
    }

    /**
     * @param  list<array<string, mixed>>  $objets
     * @param  list<string>  $colonnes
     * @return array<string, object>
     */
    private function existants(string $table, string $projetId, array $objets, array $colonnes): array
    {
        return DB::table($table)->where('projet_id', $projetId)
            ->whereIn('id', array_column($objets, 'id'))->get($colonnes)->keyBy('id')->all();
    }

    /** @param list<array<string, mixed>> $lignes */
    private function remplacer(string $table, string $projetId, array $lignes): void
    {
        if (! $lignes) {
            return;
        }
        $colonnes = array_keys(array_diff_key($lignes[0], ['id' => 0]));
        foreach (array_chunk($lignes, 200) as $lot) {
            DB::table($table)->upsert(array_map(fn ($l) => $l + ['projet_id' => $projetId], $lot), ['id'], $colonnes);
        }
        // Un identifiant déjà pris par un autre projet annule toute la transaction.
        $ids = array_unique(array_column($lignes, 'id'));
        if (DB::table($table)->where('projet_id', $projetId)->whereIn('id', $ids)->count() !== count($ids)) {
            throw new ErreurMetier('identifiant_invalide', 'Un identifiant envoyé est invalide.');
        }
    }

    /** @param list<array<string, mixed>> $lignes */
    private function inserer(string $table, array $lignes): void
    {
        foreach (array_chunk($lignes, 200) as $lot) {
            DB::table($table)->insert($lot);
        }
    }

    private static function json(mixed $valeur): ?string
    {
        return $valeur === null ? null : json_encode($valeur, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
    }

    /** MySQL réordonne les clés JSON : la comparaison ne doit pas en dépendre. */
    private static function canonique(mixed $valeur): string
    {
        $trier = function (mixed $v) use (&$trier): mixed {
            if (! is_array($v)) {
                return is_float($v) && $v === floor($v) && abs($v) < 1e15 ? (int) $v : $v;
            }
            if (! array_is_list($v)) {
                ksort($v);
            }

            return array_map($trier, $v);
        };

        return json_encode($trier($valeur), JSON_THROW_ON_ERROR);
    }
}
