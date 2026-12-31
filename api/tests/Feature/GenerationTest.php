<?php

namespace Tests\Feature;

use App\ErreurMetier;
use App\Ia\Budget;
use App\Ia\Consommation;
use App\Ia\EchecAppel;
use App\Ia\FournisseurAbsent;
use App\Ia\FournisseurIa;
use App\Ia\FournisseurSimule;
use App\Ia\Generations;
use App\Ia\ReponseIa;
use App\Ia\Requete;
use App\Ia\Tarifs;
use App\Livre\Credits;
use App\Models\AppelIa;
use App\Models\Generation;
use Closure;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Testing\TestResponse;
use RuntimeException;
use Tests\TestCase;

class GenerationTest extends TestCase
{
    private string $projet;

    /** Lue à chaque appel : Laravel conserve le contrôleur entre deux requêtes d'un même test. */
    private Closure $reponse;

    /** @var array<string, mixed> */
    private array $livre;

    private function preparer(int $credits = 0, bool $planValide = true): void
    {
        $this->auteur($credits);
        $this->projet = $this->projet();
        $this->livre = $this->livre();
        $this->envoyer($this->projet, 0, $this->livre)->assertOk();
        if ($planValide) {
            $this->patchJson("/api/projets/{$this->projet}", ['planValide' => true])->assertOk();
        }
    }

    private function demarrer(string $type, int $etapes = 1): TestResponse
    {
        return $this->postJson("/api/projets/{$this->projet}/generations", ['type' => $type, 'etapes' => array_fill(0, $etapes, $type === 'faits'
            ? ['passageIds' => [$this->livre['passages'][0]['id']]]
            : ['chapitreId' => $this->livre['chapitres'][0]['id'], 'section' => 'Début', 'referenceIds' => [$this->livre['references'][0]['id']]])]);
    }

    private function suivante(string $generation): TestResponse
    {
        return $this->postJson("/api/projets/{$this->projet}/generations/{$generation}/etape-suivante");
    }

    /** @param Closure(Requete): ReponseIa $repondre */
    private function fournisseur(Closure $repondre): void
    {
        $this->reponse = $repondre;
        $this->app->bind(FournisseurIa::class, fn () => new class(fn (Requete $r) => ($this->reponse)($r)) extends FournisseurSimule
        {
            public function __construct(private Closure $repondre) {}

            public function repondre(Requete $r): ReponseIa
            {
                return ($this->repondre)($r);
            }
        });
    }

    /** @param list<string> $textes */
    private static function redaction(array $textes, int $sortie = 100): ReponseIa
    {
        return new ReponseIa(['paragraphes' => array_map(fn ($t) => ['texte' => $t, 'references' => [1]], $textes), 'manques' => []], new Consommation(sortie: $sortie), 'm');
    }

    private static function cout(int $sortie, string $profil = 'avance'): int
    {
        return app(Tarifs::class)->cout($profil, new Consommation(sortie: $sortie));
    }

    private function coutProjet(): int
    {
        return DB::table('projets')->where('id', $this->projet)->value('cout_ia');
    }

    private function credit(): ?string
    {
        return DB::table('credits')->orderByRaw('projet_id is null')->value('statut');
    }

    public function test_un_chapitre_utilise_un_seul_credit(): void
    {
        $this->preparer(2);
        $g = $this->demarrer('chapitre', 2)->assertCreated()->json('id');
        $this->assertSame('reserve', $this->credit());
        $this->suivante($g)->assertJsonPath('statut', 'en_cours')->assertJsonPath('etapes.0.statut', 'reussie');
        $this->assertSame('utilise', $this->credit());
        $this->suivante($g)->assertJsonPath('statut', 'terminee');
        $this->suivante($g)->assertOk()->assertJsonPath('statut', 'terminee');

        $g = $this->demarrer('chapitre')->assertCreated()->json('id');
        $this->suivante($g)->assertJsonPath('statut', 'terminee');
        $this->getJson('/api/moi')->assertJsonPath('creditsDisponibles', 1);
        // Seul le coût réel reste compté.
        $this->assertSame((int) DB::table('appels_ia')->sum('cout'), $this->coutProjet());
        $this->assertSame(3, DB::table('appels_ia')->where('statut', 'facture')->where('fonction', 'chapitre')->whereNotNull('chapitre_id')->count());
        $this->assertGreaterThan(0, $this->coutProjet());
    }

    public function test_conditions_pour_rediger(): void
    {
        $this->preparer(0, false);
        $this->demarrer('chapitre')->assertStatus(422)->assertJsonPath('code', 'plan_non_valide');
        $this->patchJson("/api/projets/{$this->projet}", ['planValide' => true])->assertOk();
        $this->demarrer('chapitre')->assertStatus(402)->assertJsonPath('code', 'credit_requis');
        $this->assertDatabaseCount('generations', 0);
    }

    public function test_un_credit_expire_ne_sert_plus(): void
    {
        $this->preparer(1);
        $this->travel(13)->months();
        $this->demarrer('chapitre')->assertStatus(402);
    }

    public function test_echec_repris_puis_credit_rendu(): void
    {
        Log::spy();
        $this->preparer(1);
        $this->fournisseur(fn () => throw new EchecAppel('fournisseur_sature'));
        $g = $this->demarrer('chapitre')->json('id');
        $this->suivante($g)->assertOk()->assertJsonPath('statut', 'en_cours')->assertJsonPath('etapes.0.statut', 'echouee');
        $this->suivante($g);
        $this->suivante($g)->assertJsonPath('statut', 'echouee');
        $this->assertSame('disponible', $this->credit());
        $this->assertDatabaseHas('projets', ['id' => $this->projet, 'cout_ia' => 0]);
        $this->assertSame([1, 2, 3], DB::table('appels_ia')->where('statut', 'non_facture')->orderBy('tentative')->pluck('tentative')->all());
        Log::shouldHaveReceived('warning')->times(3);
    }

    public function test_un_appel_a_l_issue_inconnue_reste_compte_et_rien_n_est_journalise(): void
    {
        Log::spy();
        $this->preparer(1);
        $this->fournisseur(fn () => throw new RuntimeException('TEXTE SECRET'));
        $this->suivante($this->demarrer('chapitre')->json('id'))->assertJsonPath('etapes.0.motif', 'erreur_interne');
        $appel = DB::table('appels_ia')->first();
        $this->assertSame(['inconnu', $appel->cout_reserve], [$appel->statut, $appel->cout]);
        $this->assertSame($appel->cout_reserve, $this->coutProjet());
        Log::shouldHaveReceived('error')->once()->withArgs(fn ($m, $c) => ! str_contains($m.json_encode($c), 'SECRET'));
    }

    public function test_un_refus_n_est_pas_retente(): void
    {
        $this->preparer(1);
        $this->fournisseur(fn () => new ReponseIa(null, new Consommation(sortie: 10), 'm', 'refus'));
        $this->suivante($this->demarrer('chapitre')->json('id'))->assertJsonPath('statut', 'echouee')->assertJsonPath('etapes.0.motif', 'refus');
        $this->assertSame(self::cout(10), $this->coutProjet());
        $this->assertSame('disponible', $this->credit());
    }

    public function test_un_echec_apres_un_premier_succes_garde_le_credit_utilise(): void
    {
        $this->preparer(1);
        $n = 0;
        $this->fournisseur(function () use (&$n) {
            return $n++ ? throw new EchecAppel('fournisseur_sature') : self::redaction(['ok']);
        });
        $g = $this->demarrer('chapitre', 2)->json('id');
        foreach (range(1, 4) as $_) {
            $r = $this->suivante($g);
        }
        $r->assertJsonPath('statut', 'echouee')->assertJsonPath('etapes.0.statut', 'reussie');
        $this->assertSame('utilise', $this->credit());
    }

    public function test_une_reponse_mal_formee_est_rejetee_et_un_enonce_invente_ecarte(): void
    {
        $this->preparer();
        $conso = new Consommation(sortie: 700);
        $this->fournisseur(fn () => new ReponseIa(['autre' => 1], $conso, 'm'));
        $g = $this->demarrer('faits')->json('id');
        $this->suivante($g)->assertJsonPath('etapes.0.statut', 'echouee')->assertJsonPath('etapes.0.motif', 'reponse_mal_formee')->assertJsonPath('etapes.0.resultat', null);
        $this->postJson("/api/projets/{$this->projet}/generations/{$g}/annulation")->assertJsonPath('statut', 'annulee');
        // Un appel facturé compte, même inutilisable.
        $this->assertSame(self::cout(700, 'economique'), $this->coutProjet());

        $fait = ['sujet' => 'a', 'attribut' => 'b', 'valeur' => 62, 'unite' => null, 'population' => null, 'periode' => null];
        $enonce = fn (int $n, string $t) => ['paragraphe' => $n, 'texte' => $t, 'controlable' => true, 'faits' => [$fait]];
        $this->fournisseur(fn () => new ReponseIa(['enonces' => [
            $enonce(1, 'absent du passage'), $enonce(9, '62 % des 100 répondants'), $enonce(1, '62 % des 100 répondants'),
        ]], $conso, 'm'));
        $this->suivante($this->demarrer('faits')->json('id'))->assertJsonPath('statut', 'terminee')->assertJsonPath('nature', 'extraction')
            ->assertJsonCount(1, 'etapes.0.resultat.enonces')->assertJsonPath('etapes.0.resultat.ecartes', 2)
            ->assertJsonPath('etapes.0.resultat.enonces.0.faits.0', ['sujet' => 'a', 'valeur' => 62, 'attribut' => 'b']);
    }

    public function test_une_reference_ou_un_chiffre_invente_est_signale(): void
    {
        $this->preparer();
        $this->fournisseur(fn () => new ReponseIa(['paragraphes' => [['texte' => 'Soit 62 % des 100 répondants, et 87 % ailleurs.', 'references' => [1, 4]]], 'manques' => ['Une étude']], new Consommation, 'm'));
        $this->suivante($this->demarrer('extrait')->json('id'))
            ->assertJsonPath('etapes.0.resultat.paragraphes.0.referenceIds', [$this->livre['references'][0]['id']])
            ->assertJsonPath('etapes.0.resultat.paragraphes.0.chiffresAjoutes', ['87'])
            ->assertJsonPath('etapes.0.resultat.ecartes', 1);
    }

    public function test_un_chiffre_present_dans_un_identifiant_reste_signale(): void
    {
        $this->preparer();
        // Un identifiant contient presque toujours des chiffres : aucun ne doit rendre « connu » un chiffre inventé.
        preg_match('/\d+/', $this->livre['chapitres'][0]['id'].$this->livre['references'][0]['id'], $m);
        $invente = $m[0] === '62' || $m[0] === '100' ? '87' : $m[0];
        $this->fournisseur(fn () => new ReponseIa(['paragraphes' => [['texte' => "Soit $invente % ailleurs.", 'references' => [1]]], 'manques' => []], new Consommation, 'm'));
        $this->suivante($this->demarrer('extrait')->json('id'))
            ->assertJsonPath('etapes.0.resultat.paragraphes.0.chiffresAjoutes', [$invente]);
    }

    public function test_une_etape_ne_s_execute_pas_deux_fois_en_meme_temps(): void
    {
        $this->preparer();
        $appels = 0;
        $code = null;
        $this->fournisseur(function () use (&$appels, &$code) {
            $appels++;
            try {
                app(Generations::class)->executerSuivante(Generation::firstOrFail());
            } catch (ErreurMetier $e) {
                $code = $e->codeErreur;
            }

            return self::redaction(['ok']);
        });
        $this->suivante($this->demarrer('extrait')->json('id'))->assertJsonPath('statut', 'terminee');
        $this->assertSame([1, 'etape_en_cours'], [$appels, $code]);
    }

    public function test_reprise_apres_interruption_et_resultat_tardif_ignore(): void
    {
        $this->preparer();
        $n = 0;
        $this->fournisseur(function () use (&$n) {
            if (! $n++) {
                // Le premier appel dépasse son délai : l'étape est reprise ailleurs.
                $this->travel(200)->seconds();
                app(Generations::class)->executerSuivante(Generation::firstOrFail());

                return self::redaction(['tardif']);
            }

            return self::redaction(['bon']);
        });
        $this->suivante($this->demarrer('extrait')->json('id'))
            ->assertJsonPath('statut', 'terminee')->assertJsonPath('etapes.0.resultat.paragraphes.0.texte', 'bon');
        // Les deux appels ont été facturés.
        $this->assertSame(2 * self::cout(100), $this->coutProjet());
    }

    public function test_plafond_de_cout_verifie_avant_l_appel(): void
    {
        $this->preparer();
        config(['ia.plafonds.decouverte' => 49_999]);
        $this->fournisseur(fn () => $this->fail("L'IA ne doit pas être appelée."));
        $this->suivante($this->demarrer('extrait')->json('id'))->assertStatus(402)->assertJsonPath('code', 'plafond_atteint');
        $this->assertDatabaseCount('appels_ia', 0);
    }

    public function test_plafond_mensuel_du_site_verifie_avant_l_appel(): void
    {
        $this->preparer();
        config(['ia.plafonds.mois' => 0]);
        $this->fournisseur(fn () => self::redaction(['bon']));
        $this->suivante($this->demarrer('extrait')->json('id'))->assertJsonPath('statut', 'terminee');
        $faits = AppelIa::count();
        // Le site a déjà dépensé son budget du mois, quel que soit le compte : plus aucun appel.
        config(['ia.plafonds.mois' => app(Budget::class)->depenseDuMois()]);
        $this->fournisseur(fn () => $this->fail("L'IA ne doit pas être appelée."));
        $this->suivante($this->demarrer('extrait')->json('id'))->assertStatus(402)->assertJsonPath('code', 'plafond_mensuel');
        $this->assertDatabaseCount('appels_ia', $faits);
        // La dépense du mois dernier ne compte plus.
        AppelIa::query()->update(['created_at' => now()->startOfMonth()->subDay()]);
        $this->assertSame(0, app(Budget::class)->depenseDuMois());
    }

    public function test_mistral_au_choix_pour_un_livre_paye(): void
    {
        $this->preparer(credits: 1);
        config(['ia.fournisseurs.mistral.cle' => 'cle-mistral']);
        $this->getJson("/api/projets/{$this->projet}/consommation")->assertJsonPath('fournisseurs.actuel', 'simule')
            ->assertJsonPath('fournisseurs.ouvert', true)->assertJsonPath('fournisseurs.choix.1.id', 'mistral');
        $this->patchJson("/api/projets/{$this->projet}", ['fournisseurIa' => 'mistral'])->assertOk();
        $this->fournisseur(fn () => $this->fail('Le fournisseur du site ne doit pas être appelé.'));
        Http::fake(['api.mistral.ai/*' => Http::response([
            'model' => 'mistral-large-2411',
            'choices' => [['finish_reason' => 'stop', 'message' => ['content' => json_encode(['paragraphes' => [['texte' => 'bon', 'references' => [1]]], 'manques' => []])]]],
            'usage' => ['prompt_tokens' => 1000, 'completion_tokens' => 200],
        ])]);

        $estimation = $this->postJson("/api/projets/{$this->projet}/generations/estimation", ['type' => 'extrait', 'etapes' => [
            ['chapitreId' => $this->livre['chapitres'][0]['id'], 'section' => 'Début', 'referenceIds' => [$this->livre['references'][0]['id']]]]]);
        $estimation->assertOk()->assertJsonPath('modele', config('ia.profils.mistral_avance.nom'))->assertJsonPath('differe', null);
        $this->suivante($this->demarrer('extrait')->json('id'))->assertJsonPath('statut', 'terminee');

        Http::assertSent(fn ($r) => $r->url() === 'https://api.mistral.ai/v1/chat/completions' && $r->hasHeader('Authorization', 'Bearer cle-mistral')
            && $r['model'] === config('ia.profils.mistral_avance.modele') && $r['max_tokens'] === config('ia.fonctions.extrait.sortie_max')
            && $r['response_format']['json_schema']['strict'] === true && $r['messages'][0]['role'] === 'system');
        $appel = AppelIa::firstOrFail();
        $consommation = new Consommation(entree: 1000, sortie: 200);
        $this->assertSame(['mistral', 'mistral_avance', 'mistral-large-2411'], [$appel->fournisseur, $appel->profil, $appel->modele]);
        // Le coût suit le tarif de Mistral : le même plafond en euros laisse donc plus de volume.
        $this->assertSame(app(Tarifs::class)->cout('mistral_avance', $consommation), $appel->cout);
        $this->assertLessThan(app(Tarifs::class)->cout('avance', $consommation), $appel->cout);
        $this->assertSame($appel->cout, $this->coutProjet());

        // Retour au fournisseur du site.
        $this->patchJson("/api/projets/{$this->projet}", ['fournisseurIa' => 'simule'])->assertOk();
        $this->getJson("/api/projets/{$this->projet}/consommation")->assertJsonPath('fournisseurs.actuel', 'simule');
    }

    public function test_une_erreur_de_mistral_n_est_pas_facturee(): void
    {
        $this->preparer(credits: 1);
        config(['ia.fournisseurs.mistral.cle' => 'cle-mistral']);
        $this->patchJson("/api/projets/{$this->projet}", ['fournisseurIa' => 'mistral'])->assertOk();
        Http::fake(['api.mistral.ai/*' => Http::response(['message' => 'Unauthorized'], 401)]);
        $this->suivante($this->demarrer('extrait')->json('id'))->assertJsonPath('statut', 'echouee');
        $this->assertSame(['non_facture', 'acces_refuse', 0], [AppelIa::firstOrFail()->statut, AppelIa::firstOrFail()->motif, $this->coutProjet()]);
    }

    public function test_un_compte_illimite_redige_sans_credit(): void
    {
        $this->preparer();
        $this->fournisseur(fn () => self::redaction(['bon']));
        $this->demarrer('chapitre')->assertStatus(402)->assertJsonPath('code', 'credit_requis');
        config(['bookalvo.comptes_illimites' => ' Autre@exemple.test , '.mb_strtoupper(auth()->user()->email)]);
        $this->getJson('/api/moi')->assertJsonPath('illimite', true);
        $this->getJson("/api/projets/{$this->projet}/consommation")->assertJsonPath('budget.plafond', config('ia.plafonds.projet'));
        $this->suivante($this->demarrer('chapitre')->assertCreated()->json('id'))->assertJsonPath('statut', 'terminee');
        // Les garde-fous de dépense restent en place.
        config(['ia.plafonds.mois' => 1]);
        $this->suivante($this->demarrer('chapitre')->json('id'))->assertStatus(402)->assertJsonPath('code', 'plafond_mensuel');
    }

    public function test_le_choix_du_fournisseur_est_reserve_aux_livres_payes(): void
    {
        $this->preparer();
        $this->patchJson("/api/projets/{$this->projet}", ['fournisseurIa' => 'mistral'])->assertStatus(422)->assertJsonPath('code', 'fournisseur_inconnu');
        config(['ia.fournisseurs.mistral.cle' => 'cle-mistral']);
        $this->getJson("/api/projets/{$this->projet}/consommation")->assertJsonPath('fournisseurs.ouvert', false);
        $this->patchJson("/api/projets/{$this->projet}", ['fournisseurIa' => 'mistral'])->assertStatus(402)->assertJsonPath('code', 'choix_reserve');
        Http::fake();
        $this->fournisseur(fn () => self::redaction(['bon']));
        $this->suivante($this->demarrer('extrait')->json('id'))->assertJsonPath('statut', 'terminee');
        Http::assertNothingSent();
    }

    public function test_supprimer_un_livre_ne_recharge_pas_la_decouverte(): void
    {
        config(['bookalvo.etapes_decouverte' => 1]);
        $this->preparer();
        $this->suivante($this->demarrer('extrait')->json('id'))->assertJsonPath('statut', 'terminee');
        $this->deleteJson("/api/projets/{$this->projet}")->assertNoContent();
        $this->projet = $this->projet();
        $g = $this->postJson("/api/projets/{$this->projet}/generations", ['type' => 'plan'])->assertCreated()->json('id');
        $this->suivante($g)->assertStatus(402)->assertJsonPath('code', 'decouverte_epuisee');
    }

    public function test_seules_les_references_confirmees_sont_transmises(): void
    {
        $this->preparer();
        $this->envoyer($this->projet, 1, ['references' => [['statut' => 'retiree', 'version' => 2] + $this->livre['references'][0]]])->assertOk();
        $this->demarrer('extrait')->assertStatus(422)->assertJsonPath('code', 'element_introuvable');
    }

    public function test_une_seule_generation_a_la_fois_et_suppression_rend_le_credit(): void
    {
        $this->preparer(1);
        $this->demarrer('chapitre')->assertCreated();
        $this->demarrer('extrait')->assertConflict();
        $this->deleteJson("/api/projets/{$this->projet}")->assertNoContent();
        $this->assertSame('disponible', $this->credit());
    }

    public function test_sans_fournisseur_aucun_credit_n_est_touche(): void
    {
        $this->preparer(1);
        $this->app->bind(FournisseurIa::class, FournisseurAbsent::class);
        $this->demarrer('chapitre')->assertStatus(503);
        $this->assertSame('disponible', $this->credit());
    }

    public function test_paiement_traite_une_seule_fois_et_nettoyage(): void
    {
        $user = $this->auteur();
        $commande = ['email' => $user->email, 'nombre' => 10, 'montant' => 99000, 'reference' => 'pi_1'];
        $this->artisan('bookalvo:credits', $commande)->assertSuccessful();
        $this->artisan('bookalvo:credits', $commande)->assertFailed();
        $this->assertSame(10, app(Credits::class)->disponibles($user));

        $this->projet = $this->projet();
        $this->livre = $this->livre();
        $this->envoyer($this->projet, 0, $this->livre)->assertOk();
        $this->patchJson("/api/projets/{$this->projet}", ['planValide' => true]);
        $this->demarrer('chapitre')->assertCreated();
        $this->artisan('bookalvo:nettoyer')->assertSuccessful();
        $this->assertSame(9, app(Credits::class)->disponibles($user));
        $this->travel(8)->days();
        $this->artisan('bookalvo:nettoyer')->assertSuccessful();
        $this->assertSame(10, app(Credits::class)->disponibles($user));
        $this->assertDatabaseCount('operations', 0);
    }
}
