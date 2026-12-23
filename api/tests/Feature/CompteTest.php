<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

class CompteTest extends TestCase
{
    private const MDP = 'un-mot-de-passe-long';

    public function test_inscription_connexion_et_deconnexion(): void
    {
        $this->postJson('/api/inscription', ['name' => 'A', 'email' => 'a@exemple.fr', 'password' => self::MDP])
            ->assertCreated()->assertJsonPath('creditsDisponibles', 0)->assertJsonMissing(['password']);
        $this->assertAuthenticated();
        $this->postJson('/api/deconnexion')->assertNoContent();
        $this->assertGuest();
        $this->postJson('/api/connexion', ['email' => 'a@exemple.fr', 'password' => 'faux'])->assertStatus(422);
        $this->postJson('/api/connexion', ['email' => 'a@exemple.fr', 'password' => self::MDP])->assertOk();
    }

    public function test_acces_refuse_sans_connexion_meme_sans_entete_json(): void
    {
        $this->get('/api/projets')->assertUnauthorized()->assertJsonStructure(['message']);
    }

    public function test_connexions_repetees_limitees(): void
    {
        foreach (range(1, 5) as $_) {
            $this->postJson('/api/connexion', ['email' => 'a@exemple.fr', 'password' => 'faux'])->assertStatus(422);
        }
        $this->postJson('/api/connexion', ['email' => 'a@exemple.fr', 'password' => 'faux'])->assertStatus(429);
    }

    public function test_reinitialisation_du_mot_de_passe(): void
    {
        Notification::fake();
        $user = User::factory()->create();
        $this->postJson('/api/mot-de-passe/oubli', ['email' => 'inconnu@exemple.fr'])->assertNoContent();
        $this->postJson('/api/mot-de-passe/oubli', ['email' => $user->email])->assertNoContent();
        $jeton = null;
        Notification::assertSentTo($user, ResetPassword::class, function ($n) use (&$jeton, $user) {
            $jeton = $n->token;

            return str_contains($n->toMail($user)->actionUrl, '/app/reinitialisation?token=');
        });
        $donnees = ['email' => $user->email, 'token' => $jeton, 'password' => self::MDP];
        $this->postJson('/api/mot-de-passe/reinitialisation', $donnees)->assertNoContent();
        $this->postJson('/api/mot-de-passe/reinitialisation', $donnees)->assertStatus(422);
        $this->postJson('/api/connexion', ['email' => $user->email, 'password' => self::MDP])->assertOk();
    }

    public function test_suppression_du_compte_et_de_ses_livres(): void
    {
        $user = $this->auteur(1);
        $projet = $this->projet();
        $this->envoyer($projet, 0, $this->livre())->assertOk();
        $this->deleteJson('/api/moi', ['password' => 'faux'])->assertStatus(422);
        $this->deleteJson('/api/moi', ['password' => 'password'])->assertNoContent();
        foreach (['users', 'projets', 'passages', 'versions_passages', 'sources', 'verdicts', 'liens', 'credits'] as $table) {
            $this->assertDatabaseCount($table, 0);
        }
    }
}
