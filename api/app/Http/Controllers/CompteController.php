<?php

namespace App\Http\Controllers;

use App\ErreurMetier;
use App\Livre\Credits;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password as RegleMotDePasse;

class CompteController extends Controller
{
    public function inscrire(Request $request, Credits $credits): JsonResponse
    {
        $user = User::create($request->validate([
            'name' => 'required|string|max:255',
            'email' => 'required|string|email|max:255|unique:users',
            'password' => ['required', 'string', 'max:255', RegleMotDePasse::min(10)],
        ]));
        Auth::login($user);
        $request->session()->regenerate();

        return response()->json($this->profil($user->refresh(), $credits), 201);
    }

    /** @return array<string, mixed> */
    public function connecter(Request $request, Credits $credits): array
    {
        $identifiants = $request->validate(['email' => 'required|string', 'password' => 'required|string']);
        if (! Auth::attempt($identifiants)) {
            throw new ErreurMetier('identifiants_invalides', 'Adresse ou mot de passe incorrect.');
        }
        $request->session()->regenerate();

        return $this->profil($request->user(), $credits);
    }

    public function deconnecter(Request $request): Response
    {
        Auth::guard('web')->logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->noContent();
    }

    /** @return array<string, mixed> */
    public function moi(Request $request, Credits $credits): array
    {
        return $this->profil($request->user(), $credits);
    }

    public function demanderReinitialisation(Request $request): Response
    {
        // Réponse identique que l'adresse existe ou non.
        Password::sendResetLink($request->validate(['email' => 'required|string|email']));

        return response()->noContent();
    }

    public function reinitialiser(Request $request): Response
    {
        $donnees = $request->validate([
            'token' => 'required|string',
            'email' => 'required|string|email',
            'password' => ['required', 'string', 'max:255', RegleMotDePasse::min(10)],
        ]);
        $statut = Password::reset($donnees, function (User $user, string $motDePasse) {
            $user->forceFill(['password' => $motDePasse, 'remember_token' => Str::random(60)])->save();
            DB::table('sessions')->where('user_id', $user->id)->delete();
        });
        if ($statut !== Password::PASSWORD_RESET) {
            throw new ErreurMetier('lien_invalide', 'Ce lien est invalide ou a expiré.');
        }

        return response()->noContent();
    }

    /** Supprime le compte et tous ses livres. */
    public function supprimer(Request $request): Response
    {
        $request->validate(['password' => 'required|string|current_password']);
        $user = $request->user();
        Auth::guard('web')->logout();
        DB::table('sessions')->where('user_id', $user->id)->delete();
        DB::table('password_reset_tokens')->where('email', $user->email)->delete();
        $user->delete();
        $request->session()->invalidate();

        return response()->noContent();
    }

    /** @return array<string, mixed> */
    private function profil(User $user, Credits $credits): array
    {
        return [
            'name' => $user->name,
            'email' => $user->email,
            'creditsDisponibles' => $credits->disponibles($user),
            'illimite' => $credits->illimite($user),
            'etapesDecouverteRestantes' => max(0, config('bookalvo.etapes_decouverte') - $user->etapes_decouverte),
        ];
    }
}
