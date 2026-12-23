<?php

namespace Tests\Feature;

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
}
