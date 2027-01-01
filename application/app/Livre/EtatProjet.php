<?php

namespace App\Livre;

use App\Models\Projet;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/** Livre complet, dans la forme attendue par le moteur TypeScript. */
class EtatProjet
{
    /** @return array<string, mixed> */
    public function lire(Projet $projet): array
    {
        // Une même transaction : l'état lu correspond à une seule révision.
        return DB::transaction(function () use ($projet) {
            $projet = Projet::findOrFail($projet->id);
            $lire = fn (string $table, string ...$ordre): Collection => tap(
                DB::table($table)->where('projet_id', $projet->id),
                fn ($q) => array_walk($ordre, fn ($o) => $q->orderBy($o)),
            )->get();

            $liens = $lire('liens')->groupBy('verdict_id');
            $utilisees = $lire('verdict_references')->groupBy('verdict_id');

            return [
                'projet' => $projet->resume(),
                'chapitres' => $lire('chapitres', 'position', 'id')->map(fn ($c) => [
                    'id' => $c->id, 'position' => $c->position, 'titre' => $c->titre,
                    'objectif' => $c->objectif, 'resume' => $c->resume, 'etat' => $c->etat,
                    'citation' => $c->citation, 'citationAuteur' => $c->citation_auteur, 'role' => $c->role,
                ]),
                'sources' => $lire('sources', 'nom', 'id')->map(fn ($s) => self::sansNull([
                    'id' => $s->id, 'projetId' => $s->projet_id, 'nom' => $s->nom, 'texte' => $s->texte,
                    'pages' => self::decoder($s->pages), 'metadonnees' => self::decoder($s->metadonnees),
                    'statut' => $s->statut, 'publique' => (bool) $s->publique,
                ])),
                'references' => $lire('references_livre', 'id')->map(fn ($r) => self::sansNull([
                    'id' => $r->id, 'projetId' => $r->projet_id, 'type' => $r->type, 'contenu' => $r->contenu,
                    'faits' => self::decoder($r->faits), 'statut' => $r->statut, 'version' => $r->version,
                    'sourceId' => $r->source_id, 'localisation' => self::decoder($r->localisation),
                ])),
                'passages' => $lire('passages', 'chapitre_id', 'position', 'id')->map(fn ($p) => self::sansNull([
                    'id' => $p->id, 'projetId' => $p->projet_id, 'chapitreId' => $p->chapitre_id,
                    'position' => $p->position, 'texte' => $p->texte, 'version' => $p->version,
                    'archive' => (bool) $p->archive, 'moment' => $p->moment,
                    'forme' => self::decoder($p->forme),
                ])),
                'enonces' => $lire('enonces', 'passage_id', 'debut', 'id')->map(fn ($e) => [
                    'id' => $e->id, 'passageId' => $e->passage_id, 'passageVersion' => $e->passage_version,
                    'debut' => $e->debut, 'fin' => $e->fin, 'texte' => $e->texte,
                    'faits' => self::decoder($e->faits),
                    'controlable' => (bool) $e->controlable, 'obsolete' => (bool) $e->obsolete,
                ]),
                // Dans l'ordre : le dernier verdict d'un énoncé est le verdict courant.
                'verdicts' => $lire('verdicts', 'rang')->map(fn ($v) => self::sansNull([
                    'id' => $v->id, 'enonceId' => $v->enonce_id, 'valeur' => $v->valeur,
                    'passageVersion' => $v->passage_version, 'aReexaminer' => (bool) $v->a_reexaminer,
                    'referenceVersions' => (object) ($utilisees->get($v->id)?->pluck('version', 'reference_id')->all() ?? []),
                    'liens' => ($liens->get($v->id) ?? collect())->map(fn ($l) => [
                        'id' => $l->id, 'enonceId' => $v->enonce_id, 'referenceId' => $l->reference_id,
                        'relation' => $l->relation, 'explication' => $l->explication,
                    ])->values(),
                    'decision' => $v->decision === null ? null : self::sansNull(['type' => $v->decision, 'motif' => $v->motif]),
                ])),
            ];
        });
    }

    private static function decoder(?string $json): mixed
    {
        return $json === null ? null : json_decode($json, true, flags: JSON_THROW_ON_ERROR);
    }

    /**
     * Le moteur distingue un champ absent d'un champ vide.
     *
     * @param  array<string, mixed>  $objet
     * @return array<string, mixed>
     */
    private static function sansNull(array $objet): array
    {
        return array_filter($objet, fn ($v) => $v !== null);
    }
}
