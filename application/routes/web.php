<?php

use App\Http\Controllers\CompteController;
use App\Http\Controllers\CorrecteurController;
use App\Http\Controllers\GenerationController;
use App\Http\Controllers\ImageController;
use App\Http\Controllers\ProjetController;
use App\Http\Controllers\VoixController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

// Le site public est fait de pages statiques, produites par site/generer.py dans public/.
// Apache les sert sans passer par ici ; ces routes couvrent le serveur de développement et les adresses inconnues.
Route::get('/', function () {
    $accueil = public_path('index.html');

    return is_file($accueil) ? response()->file($accueil, ['Cache-Control' => 'no-cache']) : redirect('/app/');
});

Route::fallback(function (Request $request) {
    // L'adresse demandée, telle quelle : selon le serveur, le chemin calculé perd le dossier qui contient un index.html.
    $chemin = trim((string) parse_url((string) $request->server('REQUEST_URI'), PHP_URL_PATH), '/');
    abort_if(str_starts_with($chemin, 'api/'), 404);

    // L'application gère elle-même ses adresses ; un fichier manquant reste une erreur 404.
    $dossier = explode('/', $chemin)[0];
    if ($dossier === 'app' && ! preg_match('/\.\w+$/', $chemin)) {
        $page = public_path("$dossier/index.html");
        abort_unless(is_file($page), 503, "L'application n'est pas assemblée : npm run appli.");

        return response(file_get_contents($page))->withHeaders([
            'Cache-Control' => 'no-cache',
            'Content-Security-Policy' => "frame-ancestors 'none'",
            'Referrer-Policy' => 'no-referrer',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    $introuvable = public_path('404.html');
    abort_unless(is_file($introuvable), 404);

    return response(file_get_contents($introuvable), 404)->withHeaders(['Cache-Control' => 'no-cache']);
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

        Route::get('correcteur', [CorrecteurController::class, 'etat']);
        Route::post('correcteur', [CorrecteurController::class, 'verifier'])->middleware('throttle:60,1');
        Route::get('ia/conditions', [GenerationController::class, 'conditions']);
        Route::post('ia/conditions', [GenerationController::class, 'accepterConditions']);

        Route::get('projets', [ProjetController::class, 'lister']);
        Route::post('projets', [ProjetController::class, 'creer']);

        Route::prefix('projets/{projet}')->whereUuid(['projet', 'passage', 'generation', 'image'])->group(function () {
            Route::get('/', [ProjetController::class, 'lire']);
            Route::patch('/', [ProjetController::class, 'modifier']);
            Route::delete('/', [ProjetController::class, 'supprimer']);
            Route::post('synchronisation', [ProjetController::class, 'synchroniser']);
            Route::get('passages/{passage}/versions', [ProjetController::class, 'versionsDuPassage']);

            Route::post('images', [ImageController::class, 'ajouter']);
            Route::get('images/{image}', [ImageController::class, 'lire']);
            Route::delete('images/{image}', [ImageController::class, 'supprimer']);

            Route::get('voix', [VoixController::class, 'etat']);
            Route::post('voix', [VoixController::class, 'dire'])->middleware('throttle:120,1');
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
