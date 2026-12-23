<?php

namespace Tests;

use App\Livre\Credits;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;

abstract class TestCase extends BaseTestCase
{
    use RefreshDatabase;

    protected function auteur(int $credits = 0): User
    {
        $user = User::factory()->create();
        $user->forceFill(['conditions_ia' => config('ia.conditions.version')])->save();
        if ($credits) {
            app(Credits::class)->ouvrir($user, (string) Str::uuid(), $credits, 14900 * $credits);
        }
        $this->actingAs($user);

        return $user;
    }

    protected function projet(string $type = 'documentaire'): string
    {
        return $this->postJson('/api/projets', ['type' => $type, 'titre' => 'Livre'])->assertCreated()->json('id');
    }

    /** @param array<string, mixed> $contenu */
    protected function envoyer(string $projet, int $revision, array $contenu): TestResponse
    {
        return $this->postJson("/api/projets/{$projet}/synchronisation", $contenu + [
            'operationId' => (string) Str::uuid(), 'revisionBase' => $revision,
        ]);
    }

    /** @return array<string, mixed> Livre avec source, référence, passage, énoncé et verdict. */
    protected function livre(): array
    {
        $id = fn () => (string) Str::uuid();
        $faits = [['sujet' => "outils d'IA", 'attribut' => 'taux', 'valeur' => 62, 'population' => '100 répondants']];
        [$chapitre, $source, $reference, $passage, $enonce] = [$id(), $id(), $id(), $id(), $id()];

        return [
            'chapitres' => [['id' => $chapitre, 'position' => 0, 'titre' => 'Un', 'etat' => 'brouillon']],
            'sources' => [['id' => $source, 'nom' => 'Enquête', 'texte' => '62 % des 100 répondants', 'statut' => 'exploitable']],
            'references' => [['id' => $reference, 'type' => 'extrait', 'contenu' => '62 % des 100 répondants', 'faits' => $faits, 'statut' => 'confirmee', 'version' => 1, 'sourceId' => $source]],
            'passages' => [['id' => $passage, 'chapitreId' => $chapitre, 'position' => 0, 'texte' => ' 62 % des 100 répondants ', 'version' => 1, 'archive' => false]],
            'enonces' => [['id' => $enonce, 'passageId' => $passage, 'passageVersion' => 1, 'debut' => 1, 'fin' => 24, 'texte' => '62 % des 100 répondants', 'faits' => $faits, 'controlable' => true, 'obsolete' => false]],
            'verdicts' => [[
                'id' => $id(), 'enonceId' => $enonce, 'valeur' => 'compatible', 'passageVersion' => 1, 'aReexaminer' => false,
                'referenceVersions' => [$reference => 1],
                'liens' => [['id' => $id(), 'referenceId' => $reference, 'relation' => 'soutient', 'explication' => 'Même valeur.']],
            ]],
        ];
    }
}
