<?php

namespace Tests\Feature;

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Tests\TestCase;

class ProjetTest extends TestCase
{
    public function test_le_livre_relu_est_identique_a_l_envoi(): void
    {
        $this->auteur();
        $projet = $this->projet();
        $livre = $this->livre();
        $this->envoyer($projet, 0, $livre)->assertOk()->assertExactJson(['revision' => 1]);
        $etat = $this->getJson("/api/projets/{$projet}")->assertOk()->json();
        // Les espaces en début et fin sont conservés : les positions en dépendent.
        $this->assertSame(' 62 % des 100 répondants ', $etat['passages'][0]['texte']);
        $this->assertArrayNotHasKey('moment', $etat['passages'][0]);
        $this->assertEquals($livre['references'][0]['faits'], $etat['references'][0]['faits']);
        $this->assertSame($livre['verdicts'][0]['referenceVersions'], $etat['verdicts'][0]['referenceVersions']);
        $this->assertSame($livre['verdicts'][0]['liens'][0]['id'], $etat['verdicts'][0]['liens'][0]['id']);
        $this->assertFalse($etat['sources'][0]['publique']);
    }

    public function test_un_autre_compte_ne_voit_rien(): void
    {
        $this->auteur();
        $projet = $this->projet();
        $livre = $this->livre();
        $this->envoyer($projet, 0, $livre)->assertOk();

        $this->auteur();
        $url = "/api/projets/{$projet}";
        $this->getJson('/api/projets')->assertExactJson([]);
        $this->getJson($url)->assertNotFound();
        $this->patchJson($url, ['titre' => 'x'])->assertNotFound();
        $this->deleteJson($url)->assertNotFound();
        $this->envoyer($projet, 1, [])->assertNotFound();
        $this->getJson("{$url}/passages/{$livre['passages'][0]['id']}/versions")->assertNotFound();
        $this->getJson("{$url}/generations")->assertNotFound();

        // Réutiliser les identifiants d'un autre livre ne permet ni de le lire, ni de le modifier.
        $mien = $this->projet();
        $livre['passages'][0]['texte'] = 'piraté';
        $livre['passages'][0]['version'] = 9;
        $livre['chapitres'][0]['titre'] = 'piraté';
        $this->envoyer($mien, 0, $livre)->assertStatus(422);
        $this->envoyer($mien, 0, ['passages' => $livre['passages']])->assertStatus(422);
        $this->envoyer($mien, 0, ['enonces' => array_map(fn ($e) => ['id' => (string) Str::uuid()] + $e, $livre['enonces'])])->assertStatus(422);
        $this->getJson("/api/projets/{$mien}/passages/{$livre['passages'][0]['id']}/versions")->assertNotFound();
        $this->assertDatabaseMissing('passages', ['texte' => 'piraté']);
        $this->assertDatabaseMissing('chapitres', ['titre' => 'piraté']);
        $this->assertDatabaseHas('projets', ['id' => $mien, 'revision' => 0]);
    }

    public function test_conflit_entre_deux_onglets_et_renvoi_sans_risque(): void
    {
        $this->auteur();
        $projet = $this->projet();
        $envoi = $this->livre() + ['operationId' => (string) Str::uuid()];
        $this->envoyer($projet, 0, $envoi)->assertOk();
        $this->envoyer($projet, 0, $envoi)->assertOk()->assertExactJson(['revision' => 1]);
        $this->assertDatabaseCount('verdicts', 1);
        $this->envoyer($projet, 0, [])->assertConflict()->assertJson(['code' => 'conflit', 'revision' => 1]);
    }

    public function test_un_envoi_partiellement_invalide_n_enregistre_rien(): void
    {
        $this->auteur();
        $projet = $this->projet();
        $livre = $this->livre();
        $livre['verdicts'][0]['enonceId'] = (string) Str::uuid();
        $this->envoyer($projet, 0, $livre)->assertStatus(422)->assertJsonPath('code', 'lien_invalide');
        $this->assertDatabaseCount('passages', 0);
    }

    public function test_versions_et_verdict_perime_par_le_serveur(): void
    {
        $this->auteur();
        $projet = $this->projet();
        $livre = $this->livre();
        $this->envoyer($projet, 0, $livre)->assertOk();
        $passage = ['texte' => '72 %'] + $livre['passages'][0];
        $this->envoyer($projet, 1, ['passages' => [$passage]])->assertStatus(422)->assertJsonPath('code', 'version_invalide');
        $this->envoyer($projet, 1, ['passages' => [['version' => 3] + $passage]])->assertOk();
        $this->assertDatabaseHas('verdicts', ['a_reexaminer' => true]);
        $this->getJson("/api/projets/{$projet}/passages/{$passage['id']}/versions")
            ->assertJsonPath('*.version', [3, 1])->assertJsonPath('1.texte', ' 62 % des 100 répondants ');
    }

    public function test_reference_modifiee_perime_et_ne_se_retablit_pas(): void
    {
        $this->auteur();
        $projet = $this->projet();
        $livre = $this->livre();
        $this->envoyer($projet, 0, $livre)->assertOk();
        // Même contenu, version supérieure : la source a été remplacée.
        $this->envoyer($projet, 1, ['references' => [['version' => 2] + $livre['references'][0]]])->assertOk();
        $this->assertDatabaseHas('verdicts', ['a_reexaminer' => true]);
        $this->envoyer($projet, 2, ['verdicts' => $livre['verdicts']])->assertOk();
        $this->assertDatabaseHas('verdicts', ['a_reexaminer' => true]);
        $this->envoyer($projet, 3, ['verdicts' => [$livre['verdicts'][0] + ['decision' => ['type' => 'valide']]]])
            ->assertStatus(422)->assertJsonPath('code', 'verdict_perime');
    }

    public function test_decisions_de_l_auteur(): void
    {
        $this->auteur();
        $projet = $this->projet();
        $livre = $this->livre();
        $livre['verdicts'][0]['valeur'] = 'contradictoire';
        $this->envoyer($projet, 0, $livre)->assertOk();
        $avec = fn (array $d) => ['verdicts' => [$livre['verdicts'][0] + ['decision' => $d]]];
        $this->envoyer($projet, 1, $avec(['type' => 'valide']))->assertStatus(422);
        $this->envoyer($projet, 1, $avec(['type' => 'ecart_accepte']))->assertStatus(422);
        $this->envoyer($projet, 1, $avec(['type' => 'ecart_accepte', 'motif' => 'Volontaire']))->assertOk();
        $this->getJson("/api/projets/{$projet}")->assertJsonPath('verdicts.0.decision.motif', 'Volontaire');
    }

    public function test_decider_puis_modifier_dans_un_meme_envoi(): void
    {
        $this->auteur();
        $projet = $this->projet();
        $livre = $this->livre();
        $this->envoyer($projet, 0, $livre)->assertOk();
        $this->envoyer($projet, 1, [
            'passages' => [['texte' => 'autre', 'version' => 2, 'forme' => ['style' => 'titre', 'marques' => [['de' => 0, 'a' => 5, 'type' => 'gras']]]] + $livre['passages'][0]],
            'enonces' => [['obsolete' => true] + $livre['enonces'][0]],
            'verdicts' => [['aReexaminer' => true, 'decision' => ['type' => 'valide']] + $livre['verdicts'][0]],
        ])->assertOk();
        $this->assertDatabaseHas('verdicts', ['a_reexaminer' => true, 'decision' => 'valide']);
        $this->getJson("/api/projets/{$projet}")->assertJsonPath('passages.0.forme.marques.0.a', 5);
    }

    public function test_couverture_gardee_si_c_est_un_simple_dessin(): void
    {
        $this->auteur();
        $projet = $this->projet();
        $svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 2400"><defs><linearGradient id="g"><stop offset="0" stop-color="#123"/></linearGradient></defs><rect width="1600" height="2400" fill="url(#g)"/></svg>';
        $couverture = fn (string $dessin) => ['couverture' => ['svg' => $dessin, 'description' => 'Un fond uni.', 'creeLe' => '2026-12-26T10:00:00.000Z']];
        $this->patchJson("/api/projets/{$projet}", $couverture($svg))->assertOk()->assertJsonPath('couverture.svg', $svg);
        foreach ([
            str_replace('<rect', '<script>alert(1)</script><rect', $svg), str_replace('<rect', '<rect onload="x()"', $svg),
            str_replace('<rect', '<image href="https://exemple.test/a.png"/><rect', $svg), str_replace('url(#g)', 'url(https://exemple.test/a)', $svg),
            str_replace('<rect', '<text>Titre</text><rect', $svg), str_replace('<rect', '<foreignObject/><rect', $svg), '<p>pas un dessin</p>',
        ] as $refuse) {
            $this->patchJson("/api/projets/{$projet}", $couverture($refuse))->assertStatus(422);
        }
        $this->patchJson("/api/projets/{$projet}", ['couverture' => null])->assertOk()->assertJsonPath('couverture', null);
        $edition = ['auteur' => 'A. Auteur', 'isbnPapier' => '978-3-16-148410-0', 'pages' => 220, 'papier' => 0.0572, 'quatrieme' => 'Un livre.'];
        $this->patchJson("/api/projets/{$projet}", ['edition' => $edition])->assertOk()->assertJsonPath('edition.isbnPapier', '978-3-16-148410-0')->assertJsonPath('edition.pages', 220);
        $this->patchJson("/api/projets/{$projet}", ['edition' => ['pages' => 0]])->assertStatus(422);
        $this->patchJson("/api/projets/{$projet}", ['edition' => ['inconnu' => 'x']])->assertStatus(422);
    }

    public function test_images_du_livre_gardees_en_base(): void
    {
        $this->auteur();
        $projet = $this->projet();
        $toile = imagecreatetruecolor(60, 90);
        ob_start();
        imagejpeg($toile);
        $jpeg = (string) ob_get_clean();
        $fichier = fn (string $octets, string $nom = 'c.jpg') => UploadedFile::fake()->createWithContent($nom, $octets);
        $image = $this->post("/api/projets/{$projet}/images", ['role' => 'couverture', 'image' => $fichier($jpeg)], ['Accept' => 'application/json'])
            ->assertCreated()->assertJsonPath('largeur', 60)->assertJsonPath('hauteur', 90)->json('id');
        $lue = $this->get("/api/projets/{$projet}/images/{$image}")->assertOk()->assertHeader('Content-Type', 'image/jpeg');
        $this->assertSame($jpeg, $lue->getContent());
        // Ni autre format, ni fichier déguisé.
        ob_start();
        imagepng($toile);
        $this->post("/api/projets/{$projet}/images", ['role' => 'illustration', 'image' => $fichier((string) ob_get_clean(), 'c.png')], ['Accept' => 'application/json'])->assertStatus(422);
        $this->post("/api/projets/{$projet}/images", ['role' => 'illustration', 'image' => $fichier('<?php echo 1;')], ['Accept' => 'application/json'])->assertStatus(422);

        // La couverture importée désigne une image de ce livre ; une illustration se place dans le texte.
        $this->patchJson("/api/projets/{$projet}", ['couverture' => ['imageId' => $image, 'creeLe' => '2026-12-26T10:00:00.000Z']])->assertOk()->assertJsonPath('couverture.imageId', $image);
        $this->patchJson("/api/projets/{$projet}", ['couverture' => ['imageId' => (string) Str::uuid(), 'creeLe' => '2026-12-26T10:00:00.000Z']])->assertStatus(422);
        $livre = $this->livre();
        $forme = ['style' => 'image', 'image' => ['id' => $image, 'largeur' => 60, 'hauteur' => 90]];
        $this->envoyer($projet, 0, ['passages' => [['forme' => $forme] + $livre['passages'][0]]] + $livre)->assertOk();
        $this->assertEquals($forme, $this->getJson("/api/projets/{$projet}")->json('passages.0.forme'));
        $this->envoyer($projet, 1, ['passages' => [['forme' => ['style' => 'image'], 'version' => 2] + $livre['passages'][0]]])->assertStatus(422);

        // Un autre compte ne voit rien ; la limite par livre est tenue ; la suppression du livre emporte ses images.
        config(['bookalvo.images.nombre_max' => 1]);
        $this->post("/api/projets/{$projet}/images", ['role' => 'illustration', 'image' => $fichier($jpeg)], ['Accept' => 'application/json'])->assertStatus(422)->assertJsonPath('code', 'trop_d_images');
        $this->auteur();
        $this->get("/api/projets/{$projet}/images/{$image}")->assertNotFound();
    }

    public function test_surlignage_note_de_l_auteur_et_bloc_notes(): void
    {
        $this->auteur();
        $projet = $this->projet();
        $livre = $this->livre();
        $marques = [['de' => 0, 'a' => 3, 'type' => 'surligne'], ['de' => 0, 'a' => 3, 'type' => 'barre'], ['de' => 0, 'a' => 2, 'type' => 'souligne'], ['de' => 1, 'a' => 2, 'type' => 'note', 'note' => 'À revoir']];
        $this->envoyer($projet, 0, ['passages' => [['forme' => ['marques' => $marques]] + $livre['passages'][0]]] + $livre)->assertOk();
        $this->getJson("/api/projets/{$projet}")->assertJsonPath('passages.0.forme.marques.3.note', 'À revoir');
        $this->envoyer($projet, 1, ['passages' => [['forme' => ['marques' => [['de' => 0, 'a' => 1, 'type' => 'clignotant']]]] + $livre['passages'][0]]])->assertStatus(422);

        $note = ['id' => (string) Str::uuid(), 'titre' => 'Mis de côté', 'texte' => 'Un passage.', 'creeLe' => '2026-12-24T10:00:00.000Z'];
        $this->patchJson("/api/projets/{$projet}", ['blocNotes' => [$note]])->assertOk()->assertJsonPath('blocNotes.0.titre', 'Mis de côté');
        $this->getJson("/api/projets/{$projet}")->assertJsonPath('projet.blocNotes.0.texte', 'Un passage.');
        $this->patchJson("/api/projets/{$projet}", ['blocNotes' => [['id' => 'x'] + $note]])->assertStatus(422);
        // Une note liée à une sélection ; un lien mal formé est refusé.
        $lien = ['chapitreId' => $livre['chapitres'][0]['id'], 'passageId' => $livre['passages'][0]['id'], 'extrait' => 'Un passage'];
        $this->patchJson("/api/projets/{$projet}", ['blocNotes' => [$note + ['lien' => $lien]]])->assertOk()->assertJsonPath('blocNotes.0.lien.extrait', 'Un passage');
        $this->patchJson("/api/projets/{$projet}", ['blocNotes' => [$note + ['lien' => null]]])->assertOk()->assertJsonPath('blocNotes.0.lien', null);
        $this->patchJson("/api/projets/{$projet}", ['blocNotes' => [$note + ['lien' => ['passageId' => $lien['passageId']]]]])->assertStatus(422);
        $this->patchJson("/api/projets/{$projet}", ['blocNotes' => [$note + ['lien' => $lien + ['ailleurs' => 1]]]])->assertStatus(422);
        $this->patchJson("/api/projets/{$projet}", ['blocNotes' => []])->assertOk()->assertJsonPath('blocNotes', []);

        $plan = [$livre['chapitres'][0]['id'] => ['sections' => [['id' => 's1', 'titre' => 'Ouverture', 'choix' => 'o1', 'referenceIds' => [], 'options' => [['id' => 'o1', 'titre' => 'A', 'resume' => 'R', 'elements' => []]]]]]];
        $this->patchJson("/api/projets/{$projet}", ['plansDetailles' => $plan])->assertOk();
        $this->getJson("/api/projets/{$projet}")->assertJsonPath('projet.plansDetailles.'.$livre['chapitres'][0]['id'].'.sections.0.choix', 'o1');
    }

    public function test_un_chapitre_avec_du_texte_ne_se_supprime_pas(): void
    {
        $this->auteur();
        $projet = $this->projet();
        $livre = $this->livre();
        $this->envoyer($projet, 0, $livre)->assertOk();
        $this->envoyer($projet, 1, ['chapitresSupprimes' => [$livre['chapitres'][0]['id']]])
            ->assertStatus(422)->assertJsonPath('code', 'chapitre_non_vide');
        $this->assertDatabaseCount('passages', 1);
    }

    public function test_source_retiree_efface_son_texte(): void
    {
        $this->auteur();
        $projet = $this->projet();
        $livre = $this->livre();
        $this->envoyer($projet, 0, $livre)->assertOk();
        $this->envoyer($projet, 1, ['sources' => [['statut' => 'retiree'] + $livre['sources'][0]]])->assertOk();
        $this->assertDatabaseHas('sources', ['texte' => '', 'statut' => 'retiree']);
    }

    public function test_faits_mal_formes_refuses(): void
    {
        $this->auteur();
        $projet = $this->projet();
        foreach ([['sujet' => 'x'], ['sujet' => 'x', 'attribut' => 'y', 'valeur' => true], ['sujet' => 'x', 'attribut' => 'y', 'valeur' => 1, 'autre' => 1]] as $fait) {
            $livre = $this->livre();
            $livre['references'][0]['faits'] = [$fait];
            $this->envoyer($projet, 0, $livre)->assertStatus(422);
        }
    }

    public function test_type_et_plan(): void
    {
        $this->auteur();
        $projet = $this->projet();
        $url = "/api/projets/{$projet}";
        $this->patchJson($url, ['planValide' => true])->assertStatus(422)->assertJsonPath('code', 'plan_vide');
        $this->patchJson($url, ['type' => 'fiction'])->assertOk()->assertJsonPath('type', 'fiction');
        $this->envoyer($projet, 0, $this->livre())->assertOk();
        $this->patchJson($url, ['type' => 'documentaire'])->assertStatus(422);
        $this->assertNotNull($this->patchJson($url, ['planValide' => true])->assertOk()->json('planValideLe'));
        $this->patchJson($url, ['user_id' => 999, 'cout_ia' => 0, 'revision' => 0])->assertOk();
        $this->assertDatabaseHas('projets', ['id' => $projet, 'revision' => 1, 'user_id' => auth()->id()]);
    }

    public function test_une_erreur_sql_ne_journalise_pas_le_texte(): void
    {
        Log::spy();
        $this->auteur();
        $projet = $this->projet();
        $livre = $this->livre();
        $livre['passages'][0]['texte'] = 'TEXTE SECRET';
        $livre['passages'][0]['chapitreId'] = (string) Str::uuid();
        $reponse = $this->envoyer($projet, 0, $livre)->assertStatus(422);
        $this->assertStringNotContainsString('SECRET', $reponse->getContent());
        Log::shouldHaveReceived('error')->once()->withArgs(
            fn ($m, $c) => ! str_contains($m.json_encode($c), 'SECRET') && $c['code'] === 1452,
        );
    }

    public function test_un_roman_de_60000_mots_s_enregistre_et_se_relit_vite(): void
    {
        $this->auteur();
        $projet = $this->projet('fiction');
        $livre = $this->livre();
        $modele = $livre['passages'][0];
        $texte = str_repeat('mot ', 60);
        $livre['passages'] = array_merge([$modele], array_map(
            fn ($i) => ['id' => (string) Str::uuid(), 'position' => $i, 'texte' => $texte] + $modele, range(1, 999)));
        $debut = microtime(true);
        $this->envoyer($projet, 0, $livre)->assertOk();
        $envoi = microtime(true) - $debut;
        $this->getJson("/api/projets/{$projet}")->assertJsonCount(1000, 'passages');
        $total = microtime(true) - $debut;
        fwrite(STDERR, sprintf("\n1 000 passages : envoi %.2f s, total %.2f s\n", $envoi, $total));
        $this->assertLessThan(10, $total);
        $this->assertSame(1000, DB::table('versions_passages')->count());
    }
}
