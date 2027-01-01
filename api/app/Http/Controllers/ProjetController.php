<?php

namespace App\Http\Controllers;

use App\ErreurMetier;
use App\Ia\Fournisseurs;
use App\Ia\Generations;
use App\Ia\Illustration;
use App\Livre\Credits;
use App\Livre\EtatProjet;
use App\Livre\FaitsValides;
use App\Livre\Synchronisation;
use App\Models\Projet;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class ProjetController extends Controller
{
    public function lister(Request $request): JsonResponse
    {
        return response()->json($request->user()->projets()->latest('updated_at')->get()->map->resume());
    }

    public function creer(Request $request): JsonResponse
    {
        $projet = $request->user()->projets()->create($request->validate([
            // Le moteur crée l'identifiant dans le navigateur.
            'id' => 'sometimes|uuid',
            'type' => 'required|in:documentaire,fiction',
            'titre' => 'required|string|max:255',
            'brief' => 'nullable|array',
        ]));

        return response()->json($projet->refresh()->resume(), 201);
    }

    /** @return array<string, mixed> */
    public function lire(Request $request, string $projet, EtatProjet $etat): array
    {
        return $etat->lire(self::trouver($request, $projet));
    }

    /** @return array<string, mixed> */
    public function modifier(Request $request, string $projet): array
    {
        self::trouver($request, $projet);
        $donnees = $request->validate([
            'type' => 'sometimes|in:documentaire,fiction',
            'titre' => 'sometimes|string|max:255',
            'brief' => 'sometimes|nullable|array',
            'planValide' => 'sometimes|boolean',
            'archive' => 'sometimes|boolean',
            'fournisseurIa' => 'sometimes|string|max:20',
            // Plans détaillés par chapitre : sections, options proposées, choix de l'auteur et fiches de bible qui en viennent.
            // Mesures de l'IA : par chapitre, une ligne par paragraphe, liée à l'empreinte du texte mesuré.
            'intensites' => ['sometimes', 'array', 'max:300', fn ($a, $v, $echec) => strlen(json_encode($v)) > 600_000 && $echec('Les mesures sont trop volumineuses.')],
            // Une illustration de l'IA (dessin vectoriel) ou une image importée, gardée dans la table des images.
            // Déclarations de l'auteur pour la publication : reprises telles quelles dans la page de mentions et sur la couverture.
            'edition' => 'sometimes|nullable|array:auteur,isbnPapier,isbnNumerique,imprimeur,depotLegal,prix,quatrieme,pages,papier,fondPerdu',
            'edition.auteur' => 'sometimes|nullable|string|max:200', 'edition.imprimeur' => 'sometimes|nullable|string|max:300',
            'edition.isbnPapier' => 'sometimes|nullable|string|max:20', 'edition.isbnNumerique' => 'sometimes|nullable|string|max:20',
            'edition.depotLegal' => 'sometimes|nullable|string|max:60', 'edition.prix' => 'sometimes|nullable|string|max:30',
            'edition.quatrieme' => 'sometimes|nullable|string|max:2000', 'edition.pages' => 'sometimes|nullable|integer|between:1,2000',
            'edition.papier' => 'sometimes|nullable|numeric|between:0.03,0.3', 'edition.fondPerdu' => 'sometimes|nullable|numeric|between:0,10',
            'couverture' => ['sometimes', 'nullable', 'array:svg,description,creeLe,imageId',
                fn ($a, $v, $echec) => is_array($v) && isset($v['svg']) === isset($v['imageId']) && $echec('La couverture est une illustration ou une image importée.')],
            'couverture.description' => 'required_with:couverture.svg|string|max:500', 'couverture.creeLe' => 'required_with:couverture|date',
            'couverture.imageId' => ['sometimes', 'uuid', Rule::exists('images', 'id')->where('projet_id', $projet)],
            'couverture.svg' => ['sometimes', 'string', fn ($a, $v, $echec) => is_string($v) && ! Illustration::sure($v) && $echec("Cette illustration n'est pas acceptée.")],
            'interactions' => ['sometimes', 'array', 'max:300', fn ($a, $v, $echec) => strlen(json_encode($v)) > 600_000 && $echec('Le relevé des interactions est trop volumineux.')],
            'interactions.*.analyseLe' => 'required|date', 'interactions.*.echanges' => 'present|list|max:500', 'interactions.*.relations' => 'present|list|max:200',
            'interactions.*.echanges.*.a' => 'required|uuid', 'interactions.*.echanges.*.b' => 'required|uuid', 'interactions.*.echanges.*.passageId' => 'required|uuid', 'interactions.*.echanges.*.resume' => 'required|string|max:1000',
            'interactions.*.relations.*.a' => 'required|uuid', 'interactions.*.relations.*.b' => 'required|uuid', 'interactions.*.relations.*.resume' => 'required|string|max:2000',
            'dictionnaire' => 'sometimes|list|max:2000', 'dictionnaire.*' => 'required|string|min:1|max:60|distinct',
            'intensites.*.analyseLe' => 'required|date', 'intensites.*.mesures' => 'present|list|max:5000',
            'intensites.*.mesures.*.passageId' => 'required|uuid', 'intensites.*.mesures.*.empreinte' => 'required|string|max:32',
            'intensites.*.mesures.*.action' => 'required|integer|between:0,10', 'intensites.*.mesures.*.emotion' => 'required|integer|between:0,10', 'intensites.*.mesures.*.rythme' => 'sometimes|integer|between:0,10', 'intensites.*.mesures.*.soutenu' => 'sometimes|integer|between:0,10', 'intensites.*.mesures.*.naturel' => 'sometimes|integer|between:0,10',
            'intensites.*.mesures.*.complexite' => 'required|integer|between:0,10', 'intensites.*.mesures.*.description' => 'required|integer|between:0,10',
            'plansDetailles' => ['sometimes', 'array', 'max:300', fn ($a, $v, $echec) => strlen(json_encode($v)) > 400_000 && $echec('Les plans détaillés sont trop volumineux.')],
            // Fiches de personnages : toutes les rubriques sont facultatives, elles se complètent au fil de l'écriture.
            'personnages' => 'sometimes|list|max:200',
            'personnages.*' => 'array:id,prenom,nom,age,lieu,qualites,defauts,physique,loisirs,description,notes,enneagramme,majLe',
            'personnages.*.description' => 'sometimes|nullable|string|max:2000',
            'personnages.*.id' => 'required|uuid|distinct',
            ...array_fill_keys(array_map(fn ($c) => "personnages.*.{$c}", ['prenom', 'nom', 'age', 'lieu']), 'present|nullable|string|max:200'),
            ...array_fill_keys(array_map(fn ($c) => "personnages.*.{$c}", ['qualites', 'defauts', 'physique', 'loisirs', 'notes']), 'present|nullable|string|max:2000'),
            'personnages.*.enneagramme' => 'present|nullable|integer|between:1,9',
            'personnages.*.majLe' => 'required|string|max:40',
            'blocNotes' => 'sometimes|list|max:300',
            'blocNotes.*' => 'array:id,titre,texte,creeLe,lien',
            // Lien d'une note vers une section, un paragraphe ou une sélection.
            'blocNotes.*.lien' => 'sometimes|nullable|array:chapitreId,sectionId,passageId,extrait',
            'blocNotes.*.lien.chapitreId' => 'required_with:blocNotes.*.lien|uuid', 'blocNotes.*.lien.sectionId' => 'sometimes|uuid',
            'blocNotes.*.lien.passageId' => 'sometimes|uuid', 'blocNotes.*.lien.extrait' => 'sometimes|string|max:300',
            'blocNotes.*.id' => 'required|uuid',
            'blocNotes.*.titre' => 'present|nullable|string|max:200',
            'blocNotes.*.texte' => 'present|nullable|string|max:20000',
            'blocNotes.*.creeLe' => 'required|string|max:40',
        ]);

        return DB::transaction(function () use ($projet, $donnees) {
            $modele = Projet::lockForUpdate()->findOrFail($projet);
            $contient = fn (string $table) => DB::table($table)->where('projet_id', $projet)->exists();
            if (isset($donnees['type']) && $donnees['type'] !== $modele->type
                && ($contient('passages') || $contient('references_livre'))) {
                throw new ErreurMetier('type_fige', 'Le type ne peut plus changer : ce livre a déjà du contenu.');
            }
            if (array_key_exists('couverture', $donnees)) {
                // L'image de couverture remplacée ne sert plus à rien.
                DB::table('images')->where(['projet_id' => $projet, 'role' => 'couverture'])
                    ->where('id', '!=', $donnees['couverture']['imageId'] ?? '')->delete();
            }
            if (array_key_exists('interactions', $donnees)) {
                $donnees['interactions'] = $donnees['interactions'] ?: null;
            }
            if (array_key_exists('dictionnaire', $donnees)) {
                $donnees['dictionnaire'] = $donnees['dictionnaire'] ?: null;
            }
            if (array_key_exists('intensites', $donnees)) {
                $donnees['intensites'] = $donnees['intensites'] ?: null;
            }
            if (array_key_exists('plansDetailles', $donnees)) {
                $donnees['plans_detailles'] = $donnees['plansDetailles'] ?: null;
                unset($donnees['plansDetailles']);
            }
            if (array_key_exists('blocNotes', $donnees)) {
                $donnees['bloc_notes'] = $donnees['blocNotes'];
                unset($donnees['blocNotes']);
            }
            if (isset($donnees['fournisseurIa'])) {
                $choix = $donnees['fournisseurIa'];
                unset($donnees['fournisseurIa']);
                $defaut = $choix === config('ia.fournisseur');
                if (! $defaut && ! in_array($choix, Fournisseurs::auChoix(), true)) {
                    throw new ErreurMetier('fournisseur_inconnu', "Ce fournisseur d'IA n'est pas proposé.");
                }
                if (! $defaut && ! Fournisseurs::choixOuvert($modele)) {
                    throw new ErreurMetier('choix_reserve', "Le choix du fournisseur d'IA est réservé aux livres payés.", 402);
                }
                // Une demande en cours a réservé son coût au tarif du fournisseur actuel.
                if ($modele->generations()->where('statut', 'en_cours')->exists()) {
                    throw new ErreurMetier('generation_en_cours', "Une demande d'IA est en cours : attendez sa fin pour changer de fournisseur.", 409);
                }
                $donnees['fournisseur_ia'] = $defaut ? null : $choix;
            }
            if (($donnees['planValide'] ?? false) && ! $contient('chapitres')) {
                throw new ErreurMetier('plan_vide', 'Le plan ne contient aucun chapitre.');
            }
            foreach (['planValide' => 'plan_valide_le', 'archive' => 'archive_le'] as $champ => $colonne) {
                if (isset($donnees[$champ])) {
                    $donnees[$colonne] = $donnees[$champ] ? ($modele->$colonne ?? now()) : null;
                    unset($donnees[$champ]);
                }
            }
            $modele->update($donnees);

            return $modele->resume();
        });
    }

    public function supprimer(Request $request, string $projet, Credits $credits, Generations $generations): Response
    {
        // Arrête aussi les traitements différés encore chez le fournisseur.
        self::trouver($request, $projet)->generations()->where('statut', 'en_cours')->where('differe', true)->get()->each(fn ($g) => $generations->annuler($g));
        DB::transaction(function () use ($projet, $credits) {
            $modele = Projet::lockForUpdate()->findOrFail($projet);
            $credits->liberer($projet);
            $modele->delete();
        });

        return response()->noContent();
    }

    /** @return array{revision: int} */
    public function synchroniser(Request $request, string $projet, Synchronisation $synchronisation): array
    {
        self::trouver($request, $projet);
        $envoi = $request->validate(self::reglesSynchronisation());

        return ['revision' => $synchronisation->enregistrer($projet, $envoi)];
    }

    public function versionsDuPassage(Request $request, string $projet, string $passage): JsonResponse
    {
        self::trouver($request, $projet);
        abort_unless(DB::table('passages')->where(['projet_id' => $projet, 'id' => $passage])->exists(), 404);

        return response()->json(DB::table('versions_passages')->where('passage_id', $passage)
            ->orderByDesc('version')->limit(200)->get(['version', 'texte', 'moment', 'cree_le as creeLe']));
    }

    /** Un livre d'un autre compte est indiscernable d'un livre inexistant. */
    public static function trouver(Request $request, string $id): Projet
    {
        return $request->user()->projets()->findOrFail($id);
    }

    /** @return array<string, mixed> */
    private static function reglesSynchronisation(): array
    {
        $entier = 'required|integer:strict|min:0|max:4000000000';
        $version = 'required|integer:strict|min:1|max:4000000000';
        $booleen = 'required|boolean:strict';
        // Tailles en caractères, sous la limite de MEDIUMTEXT.
        $long = 'present|string|max:4000000';
        $faits = ['present', new FaitsValides];

        return [
            'operationId' => 'required|uuid',
            'revisionBase' => $entier,

            'chapitres' => 'sometimes|list|max:200',
            'chapitres.*.id' => 'required|uuid|distinct',
            'chapitres.*.position' => $entier,
            'chapitres.*.titre' => 'required|string|max:255',
            'chapitres.*.objectif' => 'nullable|string|max:10000',
            'chapitres.*.resume' => 'nullable|string|max:50000',
            'chapitres.*.citation' => 'sometimes|nullable|string|max:2000',
            'chapitres.*.citationAuteur' => 'sometimes|nullable|string|max:300',
            'chapitres.*.role' => 'sometimes|nullable|in:preface,avant-propos,prologue,conclusion',
            'chapitres.*.etat' => 'required|in:a_rediger,brouillon,en_revision,valide',

            'sources' => 'sometimes|list|max:50',
            'sources.*.id' => 'required|uuid|distinct',
            'sources.*.nom' => 'required|string|max:255',
            'sources.*.texte' => $long,
            'sources.*.pages' => 'nullable|list|max:5000',
            'sources.*.metadonnees' => 'nullable|array',
            'sources.*.statut' => 'required|in:exploitable,partielle,non_exploitable,retiree',
            'sources.*.publique' => 'sometimes|boolean:strict',

            'references' => 'sometimes|list|max:1000',
            'references.*.id' => 'required|uuid|distinct',
            'references.*.type' => 'required|in:extrait,fiche,evenement,regle',
            'references.*.contenu' => 'present|string|max:100000',
            'references.*.faits' => $faits,
            'references.*.statut' => 'required|in:proposee,confirmee,retiree',
            'references.*.version' => $version,
            'references.*.sourceId' => 'nullable|uuid|required_if:references.*.type,extrait',
            'references.*.localisation' => 'nullable|array:debut,fin,page',

            'passages' => 'sometimes|list|max:1000',
            'passages.*.id' => 'required|uuid|distinct',
            'passages.*.chapitreId' => 'required|uuid',
            'passages.*.position' => $entier,
            'passages.*.texte' => 'present|string|max:100000',
            'passages.*.version' => $version,
            'passages.*.archive' => $booleen,
            'passages.*.moment' => 'nullable|numeric:strict',
            'passages.*.forme' => 'nullable|array:style,marques,image',
            'passages.*.forme.style' => 'sometimes|in:titre,citation,puce,scene,image',
            // Illustration placée dans le texte : le paragraphe porte sa légende.
            'passages.*.forme.image' => 'required_if:passages.*.forme.style,image|array:id,largeur,hauteur',
            'passages.*.forme.image.id' => 'required_with:passages.*.forme.image|uuid',
            'passages.*.forme.image.largeur' => 'required_with:passages.*.forme.image|integer|between:1,4000',
            'passages.*.forme.image.hauteur' => 'required_with:passages.*.forme.image|integer|between:1,4000',
            'passages.*.forme.marques' => 'sometimes|list|max:2000',
            'passages.*.forme.marques.*' => 'array:de,a,type,note',
            'passages.*.forme.marques.*.de' => $entier,
            'passages.*.forme.marques.*.a' => $entier,
            'passages.*.forme.marques.*.type' => 'required|in:gras,italique,barre,souligne,surligne,note',
            // Remarque de l'auteur sur un passage : jamais exportée ni envoyée à l'IA.
            'passages.*.forme.marques.*.note' => 'sometimes|string|max:2000',

            'enonces' => 'sometimes|list|max:1000',
            'enonces.*.id' => 'required|uuid|distinct',
            'enonces.*.passageId' => 'required|uuid',
            'enonces.*.passageVersion' => $version,
            'enonces.*.debut' => $entier,
            'enonces.*.fin' => $entier,
            'enonces.*.texte' => 'required|string|max:10000',
            'enonces.*.faits' => $faits,
            'enonces.*.controlable' => $booleen,
            'enonces.*.obsolete' => $booleen,

            'verdicts' => 'sometimes|list|max:1000',
            'verdicts.*.id' => 'required|uuid|distinct',
            'verdicts.*.enonceId' => 'required|uuid',
            'verdicts.*.valeur' => 'required|in:compatible,incertain,sans_reference,contradictoire,non_applicable',
            'verdicts.*.passageVersion' => $version,
            'verdicts.*.aReexaminer' => $booleen,
            'verdicts.*.referenceVersions' => 'present|array|max:1000',
            'verdicts.*.referenceVersions.*' => $version,
            'verdicts.*.liens' => 'present|list|max:1000',
            'verdicts.*.liens.*.id' => 'required|uuid',
            'verdicts.*.liens.*.referenceId' => 'required|uuid',
            'verdicts.*.liens.*.relation' => 'required|in:soutient,nuance,contredit',
            'verdicts.*.liens.*.explication' => 'present|string|max:5000',
            'verdicts.*.decision' => 'nullable|array:type,motif',
            'verdicts.*.decision.type' => 'required_with:verdicts.*.decision|in:valide,ecart_accepte',
            'verdicts.*.decision.motif' => 'nullable|string|max:2000|required_if:verdicts.*.decision.type,ecart_accepte',

            'enoncesSupprimes' => 'sometimes|list|max:1000',
            'enoncesSupprimes.*' => 'uuid',
            'chapitresSupprimes' => 'sometimes|list|max:200',
            'chapitresSupprimes.*' => 'uuid',
        ];
    }
}
