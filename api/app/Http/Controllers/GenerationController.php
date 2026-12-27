<?php

namespace App\Http\Controllers;

use App\ErreurMetier;
use App\Ia\Budget;
use App\Ia\Consignes;
use App\Ia\Fournisseurs;
use App\Ia\Generations;
use App\Models\AppelIa;
use App\Models\Generation;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class GenerationController extends Controller
{
    public function __construct(private readonly Generations $generations) {}

    public function lister(Request $request, string $projet): JsonResponse
    {
        $liste = ProjetController::trouver($request, $projet)->generations()->latest()->limit(50)->get();

        return response()->json($liste->map(fn (Generation $g) => ['id' => $g->id, 'type' => $g->type, 'statut' => $g->statut, 'differe' => $g->differe, 'creeLe' => $g->created_at->toIso8601String()]));
    }

    /** @return array<string, mixed> */
    public function estimer(Request $request, string $projet): array
    {
        $modele = ProjetController::trouver($request, $projet);
        [$type, $entrees] = $this->demande($request);

        return $this->generations->estimer($modele, $type, $entrees) + [
            'conditionsAcceptees' => $request->user()->conditions_ia === config('ia.conditions.version'),
        ];
    }

    public function demarrer(Request $request, string $projet): JsonResponse
    {
        $modele = ProjetController::trouver($request, $projet);
        [$type, $entrees] = $this->demande($request);
        if ($request->user()->conditions_ia !== config('ia.conditions.version')) {
            throw new ErreurMetier('conditions_ia', "Prenez connaissance des conditions de traitement avant d'utiliser l'IA.", 403);
        }

        return response()->json($this->generations->demarrer($modele, $type, $entrees, $request->boolean('differe'))->resume(), 201);
    }

    /** @return array<string, mixed> */
    public function lire(Request $request, string $projet, string $generation): array
    {
        return $this->trouver($request, $projet, $generation)->resume();
    }

    /** @return array<string, mixed> */
    public function etapeSuivante(Request $request, string $projet, string $generation): array
    {
        $modele = $this->trouver($request, $projet, $generation);

        return $this->generations->executerSuivante($modele)->resume();
    }

    /** @return array<string, mixed> */
    public function annuler(Request $request, string $projet, string $generation): array
    {
        return $this->generations->annuler($this->trouver($request, $projet, $generation))->resume();
    }

    /** @return array<string, mixed> */
    public function consommation(Request $request, string $projet, Budget $budget): array
    {
        $modele = ProjetController::trouver($request, $projet);
        $lignes = fn (string $colonne) => AppelIa::where('projet_id', $modele->id)->groupBy($colonne)->orderByRaw('sum(cout) desc')
            ->selectRaw("{$colonne} as cle, count(*) as appels, cast(sum(cout) as unsigned) as cout")->toBase()->get();

        return [
            'budget' => $budget->etat($modele),
            'simulation' => config('ia.fournisseur') === 'simule',
            'fournisseurs' => Fournisseurs::etat($modele),
            'parFonction' => $lignes('fonction'),
            'parModele' => $lignes('modele'),
            'parChapitre' => $lignes('chapitre_id'),
        ];
    }

    /** @return array<string, mixed> */
    public function conditions(Request $request): array
    {
        return config('ia.conditions') + ['acceptees' => $request->user()->conditions_ia === config('ia.conditions.version')];
    }

    /** @return array<string, mixed> */
    public function accepterConditions(Request $request): array
    {
        $version = $request->validate(['version' => ['required', Rule::in([config('ia.conditions.version')])]])['version'];
        $request->user()->forceFill(['conditions_ia' => $version, 'conditions_ia_le' => now()])->save();

        return $this->conditions($request);
    }

    /** @return array{string, list<array<string, mixed>>} */
    private function demande(Request $request): array
    {
        $type = $request->validate(['type' => ['required', Rule::in(array_keys(config('ia.fonctions')))], 'differe' => 'sometimes|boolean'])['type'];
        if ($type === 'plan' || $type === 'coherence') {
            return [$type, [[]]];
        }
        $regles = match ($type) {
            // Sans précision, tout le livre est parcouru.
            'faits', 'bible', 'correction' => ['etapes.*.passageIds' => 'sometimes|list|min:1|max:5000', 'etapes.*.passageIds.*' => 'uuid', 'etapes.*.chapitreId' => 'sometimes|uuid'],
            'reformulation' => ['etapes.*.passageIds' => 'required|list|size:1', 'etapes.*.passageIds.*' => 'uuid', 'etapes.*.intention' => ['required', Rule::in(Consignes::TYPES_INTENTION)]],
            'roue' => ['etapes' => 'required|list|size:1', 'etapes.*.passageIds' => 'required|list|size:1', 'etapes.*.passageIds.*' => 'uuid',
                'etapes.*.debut' => 'required|integer|min:0', 'etapes.*.fin' => 'required|integer|gt:etapes.*.debut',
                'etapes.*.x' => 'required|numeric|between:-1,1', 'etapes.*.y' => 'required|numeric|between:-1,1',
                'etapes.*.idee' => 'sometimes|nullable|string|max:300', 'etapes.*.avant' => 'required|boolean', 'etapes.*.apres' => 'required|boolean'],
            'couverture', 'titres' => ['etapes' => 'required|list|size:1', 'etapes.*.indications' => 'sometimes|nullable|string|max:300'],
            // Une étape par chapitre, ou un lot d'éléments du dossier du livre, envoyés par le navigateur avec leur clé.
            'changement' => ['etapes.*.consigne' => 'required|string|min:3|max:600', 'etapes.*.chapitreId' => 'required_without:etapes.*.elements|uuid',
                'etapes.*.elements' => 'required_without:etapes.*.chapitreId|list|min:1|max:200', 'etapes.*.elements.*' => 'array:cle,libelle,texte,max',
                'etapes.*.elements.*.cle' => 'required|string|max:160', 'etapes.*.elements.*.libelle' => 'required|string|max:200',
                'etapes.*.elements.*.texte' => 'required|string|max:20000', 'etapes.*.elements.*.max' => 'required|integer|between:1,50000'],
            'citations' => ['etapes.*.sourceId' => 'required|uuid'],
            'verification' => ['etapes.*.enonceId' => 'required|uuid'],
            'resume', 'revision', 'sections', 'intensite', 'interactions' => ['etapes.*.chapitreId' => 'required|uuid'],
            'extrait', 'chapitre' => ['etapes.*.chapitreId' => 'required|uuid', 'etapes.*.section' => 'required|string|max:2000',
                'etapes.*.conseils' => 'sometimes|list|max:5', 'etapes.*.conseils.*' => 'string|max:500',
                'etapes.*.referenceIds' => 'sometimes|list|max:200', 'etapes.*.referenceIds.*' => 'uuid',
                // Section du plan détaillé visée : sert seulement à ranger le texte accepté.
                'etapes.*.sectionId' => 'sometimes|uuid'],
        };
        $request->validate(['etapes' => ['required', 'list', 'max:'.(in_array($type, ['extrait', 'roue', 'couverture', 'titres'], true) ? 1 : ($type === 'changement' ? 120 : 50))], 'etapes.*' => 'array'] + $regles);
        // Une étape vide désigne tout le livre : la validation de Laravel l'omettrait.
        $permis = ['passageIds' => 1, 'chapitreId' => 1, 'intention' => 1, 'sourceId' => 1, 'enonceId' => 1, 'section' => 1, 'referenceIds' => 1, 'sectionId' => 1, 'conseils' => 1, 'indications' => 1,
            'consigne' => 1, 'elements' => 1, 'debut' => 1, 'fin' => 1, 'x' => 1, 'y' => 1, 'idee' => 1, 'avant' => 1, 'apres' => 1];

        return [$type, array_map(fn (array $e) => array_intersect_key($e, $permis), $request->input('etapes'))];
    }

    private function trouver(Request $request, string $projet, string $generation): Generation
    {
        return ProjetController::trouver($request, $projet)->generations()->findOrFail($generation);
    }
}
