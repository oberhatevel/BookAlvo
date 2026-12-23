<?php

use App\ErreurMetier;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
        // Hors des sessions et du cache : appelée avant que leurs tables existent.
        then: fn () => require __DIR__.'/../routes/entretien.php',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        // Le texte d'un livre est enregistré tel quel : retirer un espace fausserait les positions.
        $livre = fn (Request $request) => $request->is('api/projets/*');
        // Pas de page de connexion côté serveur : l'API répond toujours 401.
        $middleware->redirectGuestsTo(fn () => null);
        $middleware->trimStrings(except: [$livre]);
        $middleware->convertEmptyStringsToNull(except: [$livre]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
        // Le message d'origine contient les valeurs envoyées, donc le texte du livre.
        $exceptions->report(function (QueryException $e) {
            Log::error('Erreur de base de données', ['sql' => $e->getSql(), 'code' => $e->errorInfo[1] ?? $e->getCode()]);
        })->stop();
        // 1452 : référence à un élément absent ou appartenant à un autre projet. 1062 : doublon.
        $exceptions->render(fn (QueryException $e) => in_array($e->errorInfo[1] ?? null, [1062, 1452], true)
            ? (new ErreurMetier('lien_invalide', 'Un élément lié est introuvable dans ce livre.'))->render()
            : response()->json(['message' => 'Erreur interne.'], 500));
    })->create();
