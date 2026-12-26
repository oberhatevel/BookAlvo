<?php

namespace Tests\Feature;

use App\Livre\Credits;
use App\Models\AppelIa;
use App\Models\Projet;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class VoixTest extends TestCase
{
    private string $projet;

    private function preparer(bool $paye = true): void
    {
        config(['ia.fournisseurs.mistral.cle' => 'cle-de-test', 'ia.voix.fournisseur' => 'mistral']);
        $this->auteur(1);
        $this->projet = $this->projet('fiction');
        if ($paye) {
            DB::transaction(fn () => app(Credits::class)->reserver(Projet::findOrFail($this->projet)));
        }
        Http::preventStrayRequests();
    }

    private function dire(string $texte = 'La porte claqua.', string $voix = 'voice_592')
    {
        return $this->postJson("/api/projets/{$this->projet}/voix", ['texte' => $texte, 'voix' => $voix]);
    }

    public function test_un_passage_est_dit_compte_et_plafonne(): void
    {
        $this->preparer();
        Http::fake(['api.mistral.ai/*' => Http::response(['audio_data' => base64_encode('son')])]);

        $etat = $this->getJson("/api/projets/{$this->projet}/voix")->assertOk()->json();
        $this->assertTrue($etat['disponible']);
        $this->assertSame(['Marie', 'Camille'], array_column($etat['voix'], 'nom'));

        $texte = str_repeat('a', 1000);
        $reponse = $this->dire($texte)->assertOk();
        // 1 000 caractères à 16 $ le million, à 0,95 € le dollar.
        $this->assertSame(15200, $reponse->json('cout'));
        $this->assertSame('son', base64_decode($reponse->json('audio')));
        $this->assertSame(15200, $reponse->json('depense'));
        Http::assertSent(fn ($r) => str_ends_with($r->url(), '/audio/speech') && $r['voice_id'] === 'voice_592' && $r['input'] === $texte
            && $r['model'] === config('ia.voix.modele') && $r->hasHeader('Authorization', 'Bearer cle-de-test'));
        $appel = AppelIa::where('fonction', 'voix')->sole();
        $this->assertSame(['facture', 1000, 15200], [$appel->statut, $appel->tokens_entree, $appel->cout]);
        // Le budget audio est distinct de celui du livre.
        $this->assertSame(0, (int) Projet::findOrFail($this->projet)->cout_ia);

        config(['ia.voix.plafond_projet' => 20000]);
        $this->dire($texte)->assertStatus(402)->assertJsonPath('code', 'plafond_atteint');
        config(['ia.voix.plafond_projet' => 8_000_000, 'ia.plafonds.mois' => 20000]);
        $this->dire($texte)->assertStatus(402)->assertJsonPath('code', 'plafond_mensuel');
        Http::assertSentCount(1);
    }

    public function test_refus_sans_facturation_et_coupure_comptee(): void
    {
        $this->preparer();
        Http::fake(['api.mistral.ai/*' => Http::sequence()->push(['message' => 'non'], 400)->push(['audio_data' => ''], 200)]);
        $this->dire()->assertStatus(422)->assertJsonPath('code', 'voix_en_echec');
        $this->assertSame(['non_facture', 0], [AppelIa::sole()->statut, AppelIa::sole()->cout]);
        // Réponse reçue mais illisible : peut-être facturée, donc comptée.
        $this->dire()->assertStatus(422);
        $this->assertSame(1, AppelIa::where('statut', 'inconnu')->where('cout', '>', 0)->count());
    }

    public function test_reservee_aux_livres_payes_avec_conditions_acceptees(): void
    {
        $this->preparer(paye: false);
        Http::fake();
        $this->assertSame('livre_non_paye', $this->getJson("/api/projets/{$this->projet}/voix")->json('motif'));
        $this->dire()->assertForbidden()->assertJsonPath('code', 'voix_indisponible');
        DB::transaction(fn () => app(Credits::class)->reserver(Projet::findOrFail($this->projet)));
        $this->dire('x', 'voix_inconnue')->assertStatus(422);
        $this->dire(str_repeat('a', 1201))->assertStatus(422);
        auth()->user()->forceFill(['conditions_ia' => null])->save();
        $this->dire()->assertForbidden()->assertJsonPath('code', 'conditions_ia');
        // Le livre d'un autre compte reste introuvable.
        $this->auteur();
        $this->dire()->assertNotFound();
        Http::assertNothingSent();
    }

    public function test_sans_cle_la_voix_n_est_pas_proposee(): void
    {
        $this->preparer();
        config(['ia.fournisseurs.mistral.cle' => null, 'ia.voix.fournisseur' => null, 'ia.fournisseur' => 'absent']);
        $this->assertFalse($this->getJson("/api/projets/{$this->projet}/voix")->json('disponible'));
        // En développement, une voix simulée produit un vrai fichier sans appel payant.
        config(['ia.fournisseur' => 'simule']);
        $son = base64_decode($this->dire()->assertOk()->json('audio'));
        $this->assertSame('RIFF', substr($son, 0, 4));
        $this->assertGreaterThan(3000, strlen($son));
    }
}
