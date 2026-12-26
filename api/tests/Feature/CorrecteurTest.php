<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class CorrecteurTest extends TestCase
{
    public function test_sans_cle_le_navigateur_interroge_le_service_public(): void
    {
        $this->getJson('/api/correcteur')->assertUnauthorized();
        $this->auteur();
        Http::fake();
        $this->getJson('/api/correcteur')->assertOk()->assertJson(['mode' => 'direct', 'adresse' => 'https://api.languagetool.org/v2/check']);
        $this->postJson('/api/correcteur', ['texte' => 'Les chat.', 'langue' => 'fr'])->assertNotFound();
        config(['bookalvo.correcteur.actif' => false]);
        $this->getJson('/api/correcteur')->assertJson(['mode' => 'absent']);
        Http::assertNothingSent();
    }

    public function test_avec_un_compte_le_serveur_relaie_et_garde_la_cle(): void
    {
        $this->auteur();
        config(['bookalvo.correcteur.utilisateur' => 'compte', 'bookalvo.correcteur.cle' => 'secret']);
        Http::fake(['api.languagetoolplus.com/*' => Http::sequence()
            ->push(['software' => ['name' => 'LanguageTool'], 'matches' => [['offset' => 4, 'length' => 4, 'message' => 'Accord.', 'replacements' => [['value' => 'chats']], 'rule' => ['id' => 'ACCORD', 'category' => ['name' => 'Grammaire'], 'urls' => ['x']]]]])
            ->push([], 429)]);
        $etat = $this->getJson('/api/correcteur')->assertOk()->json();
        $this->assertSame(['serveur', null], [$etat['mode'], $etat['adresse']]);

        $reponse = $this->postJson('/api/correcteur', ['texte' => 'Les chat.', 'langue' => 'fr'])->assertOk();
        $this->assertSame([['offset' => 4, 'length' => 4, 'message' => 'Accord.', 'shortMessage' => '', 'replacements' => [['value' => 'chats']], 'rule' => ['id' => 'ACCORD', 'issueType' => '', 'category' => ['name' => 'Grammaire']]]], $reponse->json('matches'));
        $this->assertStringNotContainsString('secret', $reponse->getContent());
        Http::assertSent(fn ($r) => $r['text'] === 'Les chat.' && $r['language'] === 'fr' && $r['apiKey'] === 'secret' && $r['username'] === 'compte');

        $this->postJson('/api/correcteur', ['texte' => 'Les chat.', 'langue' => 'fr'])->assertStatus(429)->assertJsonPath('code', 'correcteur_en_panne');
        $this->postJson('/api/correcteur', ['texte' => str_repeat('a', 6001), 'langue' => 'fr'])->assertStatus(422);
        $this->postJson('/api/correcteur', ['texte' => 'a', 'langue' => 'xx'])->assertStatus(422);
    }
}
