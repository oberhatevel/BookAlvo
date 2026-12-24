<?php

namespace Tests\Feature;

use App\Livre\Credits;
use Tests\TestCase;

class EntretienTest extends TestCase
{
    public function test_l_adresse_n_existe_pas_sans_jeton_configure(): void
    {
        config(['bookalvo.jeton_entretien' => null]);
        $this->post('/api/entretien', [], ['X-Jeton-Entretien' => ''])->assertNotFound();
    }

    public function test_un_mauvais_jeton_est_refuse_et_le_bon_met_la_base_a_jour(): void
    {
        $jeton = str_repeat('a1', 32);
        config(['bookalvo.jeton_entretien' => $jeton]);
        $this->post('/api/entretien', [], ['X-Jeton-Entretien' => str_repeat('b2', 32)])->assertNotFound();
        $this->get('/api/entretien')->assertStatus(404);
        $this->post('/api/entretien', [], ['X-Jeton-Entretien' => $jeton])->assertOk()->assertSee('ok');
    }

    public function test_un_jeton_trop_court_ne_vaut_rien(): void
    {
        config(['bookalvo.jeton_entretien' => 'court']);
        $this->post('/api/entretien', [], ['X-Jeton-Entretien' => 'court'])->assertNotFound();
    }

    public function test_des_credits_offerts_sont_ouverts_une_seule_fois_par_reference(): void
    {
        $jeton = str_repeat('a1', 32);
        $auteur = $this->auteur();
        config(['bookalvo.jeton_entretien' => $jeton, 'bookalvo.credits_offerts' => "{$auteur->email}:3:lot1"]);
        $appeler = fn () => $this->post('/api/entretien', [], ['X-Jeton-Entretien' => $jeton])->assertOk()->assertSee('ok')->assertDontSee($auteur->email);
        $appeler();
        $appeler();
        $this->assertSame(3, app(Credits::class)->disponibles($auteur));
        config(['bookalvo.credits_offerts' => "{$auteur->email}:2:lot2"]);
        $appeler();
        $this->assertSame(5, app(Credits::class)->disponibles($auteur));
        // Compte inconnu ou réglage mal formé : rien ne casse, rien n'est créé.
        config(['bookalvo.credits_offerts' => 'inconnu@exemple.test:3:lot3']);
        $appeler();
        config(['bookalvo.credits_offerts' => 'nimporte']);
        $appeler();
        $this->assertSame(5, app(Credits::class)->disponibles($auteur));
    }
}
