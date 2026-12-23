<?php

use App\Http\Controllers\CompteController;
use App\Http\Controllers\GenerationController;
use App\Http\Controllers\ProjetController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

// Toute autre adresse affiche l'interface, compilée dans public/app.
Route::fallback(function (Request $request) {
    abort_if($request->is('api/*'), 404);
    $page = public_path('app/index.html');
    abort_unless(is_file($page), 503, "L'interface n'est pas compilée.");

    return response(file_get_contents($page))->withHeaders([
        'Cache-Control' => 'no-cache',
        'Content-Security-Policy' => "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
        'Referrer-Policy' => 'no-referrer',
        'X-Content-Type-Options' => 'nosniff',
    ]);
});

// Interface et API partagent le même domaine : session par cookie et protection CSRF.
Route::prefix('api')->group(function () {
    Route::get('csrf', fn () => response()->noContent());

    Route::middleware('throttle:connexion')->group(function () {
        Route::post('inscription', [CompteController::class, 'inscrire']);
        Route::post('connexion', [CompteController::class, 'connecter']);
        Route::post('mot-de-passe/oubli', [CompteController::class, 'demanderReinitialisation']);
        Route::post('mot-de-passe/reinitialisation', [CompteController::class, 'reinitialiser']);
    });

    Route::middleware(['auth', 'throttle:api'])->group(function () {
        Route::post('deconnexion', [CompteController::class, 'deconnecter']);
        Route::get('moi', [CompteController::class, 'moi']);
        Route::delete('moi', [CompteController::class, 'supprimer']);

        Route::get('ia/conditions', [GenerationController::class, 'conditions']);
        Route::post('ia/conditions', [GenerationController::class, 'accepterConditions']);

        Route::get('projets', [ProjetController::class, 'lister']);
        Route::post('projets', [ProjetController::class, 'creer']);

        Route::prefix('projets/{projet}')->whereUuid(['projet', 'passage', 'generation'])->group(function () {
            Route::get('/', [ProjetController::class, 'lire']);
            Route::patch('/', [ProjetController::class, 'modifier']);
            Route::delete('/', [ProjetController::class, 'supprimer']);
            Route::post('synchronisation', [ProjetController::class, 'synchroniser']);
            Route::get('passages/{passage}/versions', [ProjetController::class, 'versionsDuPassage']);

            Route::get('generations', [GenerationController::class, 'lister']);
            Route::post('generations', [GenerationController::class, 'demarrer']);
            Route::post('generations/estimation', [GenerationController::class, 'estimer']);
            Route::get('consommation', [GenerationController::class, 'consommation']);
            Route::get('generations/{generation}', [GenerationController::class, 'lire']);
            Route::post('generations/{generation}/etape-suivante', [GenerationController::class, 'etapeSuivante']);
            Route::post('generations/{generation}/annulation', [GenerationController::class, 'annuler']);
        });
    });
});
