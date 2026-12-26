<?php

namespace App\Http\Controllers;

use App\ErreurMetier;
use App\Ia\Voix;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Voix en ligne pour le fichier audio d'un chapitre : un passage par appel, car l'hébergement coupe les traitements longs. */
class VoixController extends Controller
{
    public function __construct(private readonly Voix $voix) {}

    /** @return array<string, mixed> */
    public function etat(Request $request, string $projet): array
    {
        return $this->voix->etat(ProjetController::trouver($request, $projet)) + [
            'conditionsAcceptees' => $request->user()->conditions_ia === config('ia.conditions.version'),
        ];
    }

    /** @return array<string, mixed> */
    public function dire(Request $request, string $projet): array
    {
        $modele = ProjetController::trouver($request, $projet);
        $donnees = $request->validate([
            'texte' => 'required|string|max:'.config('ia.voix.caracteres_max'),
            'voix' => ['required', Rule::in(array_column(config('ia.voix.voix'), 'id'))],
            'chapitreId' => 'sometimes|nullable|uuid',
        ]);
        if ($request->user()->conditions_ia !== config('ia.conditions.version')) {
            throw new ErreurMetier('conditions_ia', 'Prenez connaissance des conditions de traitement avant d\'utiliser la voix en ligne.', 403);
        }

        return $this->voix->dire($modele, $donnees['texte'], $donnees['voix'], $donnees['chapitreId'] ?? null) + ['depense' => $this->voix->depense($modele)];
    }
}
