<?php

namespace App\Http\Controllers;

use App\ErreurMetier;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;

/** Orthographe et grammaire par LanguageTool. Le texte n'est ni journalisé ni conservé. */
class CorrecteurController extends Controller
{
    /** @return array<string, mixed> */
    public function etat(): array
    {
        $c = config('bookalvo.correcteur');
        $premium = $c['utilisateur'] && $c['cle'];

        return [
            // direct : le navigateur interroge le service public ; serveur : ce serveur relaie, avec la clé.
            'mode' => ! $c['actif'] ? 'absent' : ($premium ? 'serveur' : 'direct'),
            'adresse' => $premium ? null : rtrim($c['adresse'], '/').'/check',
            'caracteresMax' => $c['caracteres_max'],
        ];
    }

    /** @return array{matches: list<array<string, mixed>>} */
    public function verifier(Request $request): array
    {
        $c = config('bookalvo.correcteur');
        if (! $c['actif'] || ! $c['utilisateur'] || ! $c['cle']) {
            throw new ErreurMetier('correcteur_absent', "La vérification par ce serveur n'est pas proposée.", 404);
        }
        $donnees = $request->validate(['texte' => 'required|string|max:'.$c['caracteres_max'], 'langue' => 'required|in:fr,en-US,en-GB,de-DE,es,it,pt-PT,nl']);
        try {
            $reponse = Http::asForm()->acceptJson()->timeout(30)->connectTimeout(10)->post(rtrim($c['adresse_premium'], '/').'/check', [
                'text' => $donnees['texte'], 'language' => $donnees['langue'], 'username' => $c['utilisateur'], 'apiKey' => $c['cle'],
            ]);
        } catch (ConnectionException) {
            throw new ErreurMetier('correcteur_en_panne', 'Le service de vérification ne répond pas. Réessayez dans un instant.', 503);
        }
        if (! $reponse->successful() || ! is_array($reponse->json('matches'))) {
            throw new ErreurMetier('correcteur_en_panne', 'Le service de vérification ne répond pas. Réessayez dans un instant.', $reponse->status() === 429 ? 429 : 503);
        }

        // Seuls les champs utiles repartent : ni l'identité du compte ni le détail du service.
        return ['matches' => array_map(fn (array $m) => [
            'offset' => (int) ($m['offset'] ?? 0), 'length' => (int) ($m['length'] ?? 0),
            'message' => (string) ($m['message'] ?? ''), 'shortMessage' => (string) ($m['shortMessage'] ?? ''),
            'replacements' => array_slice(array_map(fn ($r) => ['value' => (string) ($r['value'] ?? '')], $m['replacements'] ?? []), 0, 8),
            'rule' => ['id' => (string) ($m['rule']['id'] ?? ''), 'issueType' => (string) ($m['rule']['issueType'] ?? ''), 'category' => ['name' => (string) ($m['rule']['category']['name'] ?? '')]],
        ], array_filter($reponse->json('matches'), 'is_array'))];
    }
}
