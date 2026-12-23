<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Les identifiants (UUID) sont créés par le moteur dans le navigateur.
 * Les clés étrangères composées (projet_id, id) empêchent tout lien entre deux projets.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $t) {
            $t->unsignedInteger('etapes_decouverte')->default(0);
        });

        Schema::create('projets', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->enum('type', ['documentaire', 'fiction']);
            $t->string('titre');
            $t->json('brief')->nullable();
            // Augmente à chaque enregistrement : protège contre deux onglets ouverts.
            $t->unsignedInteger('revision')->default(0);
            $t->timestamp('plan_valide_le')->nullable();
            $t->timestamp('archive_le')->nullable();
            $t->unsignedBigInteger('cout_ia')->default(0);
            $t->timestamps();
        });

        Schema::create('chapitres', function (Blueprint $t) {
            $this->contenu($t);
            $t->unsignedInteger('position');
            $t->string('titre');
            $t->text('objectif')->nullable();
            $t->mediumText('resume')->nullable();
            $t->enum('etat', ['a_rediger', 'brouillon', 'en_revision', 'valide'])->default('a_rediger');
        });

        Schema::create('passages', function (Blueprint $t) {
            $this->contenu($t);
            $t->uuid('chapitre_id');
            $t->unsignedInteger('position');
            $t->mediumText('texte');
            $t->unsignedInteger('version');
            $t->boolean('archive')->default(false);
            $t->double('moment')->nullable();
            $this->lien($t, 'chapitre_id', 'chapitres');
        });

        Schema::create('versions_passages', function (Blueprint $t) {
            $t->id();
            $t->foreignUuid('passage_id')->constrained('passages')->cascadeOnDelete();
            $t->unsignedInteger('version');
            $t->mediumText('texte');
            $t->double('moment')->nullable();
            $t->timestamp('cree_le')->useCurrent();
            $t->unique(['passage_id', 'version']);
        });

        Schema::create('sources', function (Blueprint $t) {
            $this->contenu($t);
            $t->string('nom');
            $t->mediumText('texte');
            $t->json('pages')->nullable();
            $t->json('metadonnees')->nullable();
            $t->enum('statut', ['exploitable', 'partielle', 'non_exploitable', 'retiree'])->default('exploitable');
            // Interne par défaut : une source n'est jamais citée publiquement sans accord.
            $t->boolean('publique')->default(false);
        });

        // « references » est un mot réservé de MySQL.
        Schema::create('references_livre', function (Blueprint $t) {
            $this->contenu($t);
            $t->uuid('source_id')->nullable();
            $t->enum('type', ['extrait', 'fiche', 'evenement', 'regle']);
            $t->mediumText('contenu');
            $t->json('faits');
            $t->enum('statut', ['proposee', 'confirmee', 'retiree']);
            $t->unsignedInteger('version');
            $t->json('localisation')->nullable();
            $this->lien($t, 'source_id', 'sources');
        });

        Schema::create('versions_references', function (Blueprint $t) {
            $t->id();
            $t->foreignUuid('reference_id')->constrained('references_livre')->cascadeOnDelete();
            $t->unsignedInteger('version');
            $t->mediumText('contenu');
            $t->json('faits');
            $t->enum('statut', ['proposee', 'confirmee', 'retiree']);
            $t->timestamp('cree_le')->useCurrent();
            $t->unique(['reference_id', 'version']);
        });

        Schema::create('enonces', function (Blueprint $t) {
            $this->contenu($t);
            $t->uuid('passage_id');
            $t->unsignedInteger('passage_version');
            $t->unsignedInteger('debut');
            $t->unsignedInteger('fin');
            $t->text('texte');
            $t->json('faits');
            $t->boolean('controlable');
            $t->boolean('obsolete');
            $this->lien($t, 'passage_id', 'passages');
        });

        Schema::create('verdicts', function (Blueprint $t) {
            $this->contenu($t);
            $t->uuid('enonce_id');
            // Ordre d'arrivée : le plus grand rang est le verdict courant.
            $t->unsignedBigInteger('rang');
            $t->enum('valeur', ['compatible', 'incertain', 'sans_reference', 'contradictoire', 'non_applicable']);
            $t->unsignedInteger('passage_version');
            $t->boolean('a_reexaminer');
            $t->enum('decision', ['valide', 'ecart_accepte'])->nullable();
            $t->text('motif')->nullable();
            $t->unique(['enonce_id', 'rang']);
            $this->lien($t, 'enonce_id', 'enonces');
        });

        // Versions des références utilisées par un verdict (R3).
        Schema::create('verdict_references', function (Blueprint $t) {
            $t->uuid('projet_id');
            $t->uuid('verdict_id');
            $t->uuid('reference_id');
            $t->unsignedInteger('version');
            $t->primary(['verdict_id', 'reference_id']);
            $this->lien($t, 'verdict_id', 'verdicts');
            $this->lien($t, 'reference_id', 'references_livre');
        });

        Schema::create('liens', function (Blueprint $t) {
            $this->contenu($t);
            $t->uuid('verdict_id');
            $t->uuid('reference_id');
            $t->enum('relation', ['soutient', 'nuance', 'contredit']);
            $t->text('explication');
            $this->lien($t, 'verdict_id', 'verdicts');
            $this->lien($t, 'reference_id', 'references_livre');
        });

        // Permet de renvoyer sans risque un enregistrement dont la réponse s'est perdue.
        Schema::create('operations', function (Blueprint $t) {
            $t->uuid('projet_id');
            $t->uuid('id');
            $t->unsignedInteger('revision');
            $t->timestamp('cree_le')->useCurrent()->index();
            $t->primary(['projet_id', 'id']);
            $t->foreign('projet_id')->references('id')->on('projets')->cascadeOnDelete();
        });
    }

    private function contenu(Blueprint $t): void
    {
        $t->uuid('id')->primary();
        $t->foreignUuid('projet_id')->constrained('projets')->cascadeOnDelete();
        $t->unique(['projet_id', 'id']);
    }

    private function lien(Blueprint $t, string $colonne, string $table): void
    {
        $t->foreign(['projet_id', $colonne])->references(['projet_id', 'id'])->on($table)->cascadeOnDelete();
    }

    public function down(): void
    {
        foreach (['operations', 'liens', 'verdict_references', 'verdicts', 'enonces', 'versions_references', 'references_livre', 'sources', 'versions_passages', 'passages', 'chapitres', 'projets'] as $table) {
            Schema::dropIfExists($table);
        }
        Schema::table('users', fn (Blueprint $t) => $t->dropColumn('etapes_decouverte'));
    }
};
