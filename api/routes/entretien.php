<?php

use App\Livre\Credits;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Route;

// Sans SSH, la mise en ligne ne peut pas lancer de commande sur le serveur : elle appelle cette adresse,
// qui met la base à jour et fait le nettoyage, comme cron.php. Sans jeton configuré, l'adresse n'existe pas.
Route::post('/api/entretien', function (Request $request) {
    $attendu = (string) config('bookalvo.jeton_entretien');
    abort_unless(strlen($attendu) >= 32 && hash_equals($attendu, (string) $request->header('X-Jeton-Entretien')), 404);

    try {
        foreach (['migrate' => ['--force' => true], 'bookalvo:nettoyer' => []] as $commande => $options) {
            if (Artisan::call($commande, $options) !== 0) {
                throw new RuntimeException("La commande $commande a échoué.");
            }
        }
        // Crédits offerts à un compte, faute de paiement en ligne : « adresse:nombre:référence ».
        // Une référence ne compte qu'une fois ; la changer en ouvre de nouveaux. Rien n'en sort dans la réponse.
        $offre = explode(':', (string) config('bookalvo.credits_offerts'));
        if (count($offre) === 3 && ($compte = User::where('email', trim($offre[0]))->first()) && (int) $offre[1] >= 1 && (int) $offre[1] <= 20) {
            app(Credits::class)->ouvrir($compte, 'offert-'.trim($offre[2]), (int) $offre[1], 0);
        }
    } catch (Throwable $e) {
        // La réponse part dans un journal public : seuls la nature de l'erreur et son numéro en sortent.
        $pdo = $e instanceof PDOException ? $e : ($e->getPrevious() instanceof PDOException ? $e->getPrevious() : null);
        $resume = $pdo ? 'base '.($pdo->errorInfo[1] ?? $pdo->getCode()) : class_basename($e);
        try {
            Log::error('Entretien en échec', ['erreur' => $e::class, 'message' => $e->getMessage()]);
        } catch (Throwable) {
            $resume .= ' journal';
        }

        return response("echec $resume\n", 500, ['Content-Type' => 'text/plain']);
    }

    return response("ok\n", 200, ['Content-Type' => 'text/plain']);
});
