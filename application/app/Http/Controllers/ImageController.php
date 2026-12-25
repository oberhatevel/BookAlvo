<?php

namespace App\Http\Controllers;

use App\ErreurMetier;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Images d'un livre, gardées en base : couverture importée et illustrations du texte. Toujours du JPEG, réduit avant l'envoi. */
class ImageController extends Controller
{
    public function ajouter(Request $request, string $projet): JsonResponse
    {
        ProjetController::trouver($request, $projet);
        $limites = config('bookalvo.images');
        $donnees = $request->validate([
            'role' => 'required|in:couverture,illustration',
            'image' => ['required', 'file', 'max:'.intdiv($limites['taille_max'], 1024)],
        ]);
        $octets = (string) file_get_contents($donnees['image']->getRealPath());
        $infos = @getimagesizefromstring($octets);
        if (! $infos || $infos[2] !== IMAGETYPE_JPEG || $infos[0] > 4000 || $infos[1] > 4000) {
            throw new ErreurMetier('image_refusee', "Cette image n'est pas acceptée : il faut un JPEG de 4 000 px au plus.");
        }

        return DB::transaction(function () use ($projet, $donnees, $octets, $infos, $limites) {
            DB::table('projets')->where('id', $projet)->lockForUpdate()->first();
            // Illustrations retirées du texte depuis plus d'un jour : la place est rendue. Une annulation récente reste possible.
            $anciennes = DB::table('images')->where(['projet_id' => $projet, 'role' => 'illustration'])->where('cree_le', '<', now()->subDay())->pluck('id');
            $gardees = $anciennes->filter(fn ($id) => DB::table('passages')->where('projet_id', $projet)->where('forme', 'like', "%{$id}%")->exists());
            DB::table('images')->whereIn('id', $anciennes->diff($gardees))->delete();
            $existantes = DB::table('images')->where('projet_id', $projet);
            if ((clone $existantes)->count() >= $limites['nombre_max'] || (int) (clone $existantes)->sum('taille') + strlen($octets) > $limites['total_max']) {
                throw new ErreurMetier('trop_d_images', 'Ce livre contient déjà trop d\'images. Supprimez-en avant d\'en ajouter.');
            }
            $id = (string) Str::uuid();
            DB::table('images')->insert(['id' => $id, 'projet_id' => $projet, 'role' => $donnees['role'], 'largeur' => $infos[0], 'hauteur' => $infos[1],
                'taille' => strlen($octets), 'donnees' => $octets]);

            return response()->json(['id' => $id, 'largeur' => $infos[0], 'hauteur' => $infos[1]], 201);
        });
    }

    public function lire(Request $request, string $projet, string $image): Response
    {
        ProjetController::trouver($request, $projet);
        $ligne = DB::table('images')->where(['projet_id' => $projet, 'id' => $image])->first(['donnees']) ?? abort(404);

        // L'image ne change jamais sous un même identifiant ; elle reste privée.
        return response($ligne->donnees, 200, ['Content-Type' => 'image/jpeg', 'Cache-Control' => 'private, max-age=31536000, immutable', 'X-Content-Type-Options' => 'nosniff']);
    }

    public function supprimer(Request $request, string $projet, string $image): Response
    {
        ProjetController::trouver($request, $projet);
        DB::table('images')->where(['projet_id' => $projet, 'id' => $image])->delete();

        return response()->noContent();
    }
}
