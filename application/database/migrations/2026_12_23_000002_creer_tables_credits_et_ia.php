<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('paiements', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            // Unique : un même paiement ne peut pas ouvrir deux fois des droits.
            $t->string('reference')->unique();
            $t->unsignedInteger('credits');
            $t->unsignedInteger('montant_ht_centimes');
            $t->timestamps();
        });

        Schema::create('credits', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->foreignId('paiement_id')->constrained('paiements')->cascadeOnDelete();
            // Unique : un projet n'utilise jamais deux crédits.
            $t->foreignUuid('projet_id')->nullable()->unique()->constrained('projets')->nullOnDelete();
            $t->enum('statut', ['disponible', 'reserve', 'utilise'])->default('disponible');
            $t->timestamp('expire_le');
            $t->timestamps();
            $t->index(['user_id', 'statut', 'expire_le']);
        });

        Schema::create('generations', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignUuid('projet_id')->constrained('projets')->cascadeOnDelete();
            $t->enum('type', ['plan', 'faits', 'extrait', 'chapitre']);
            $t->enum('statut', ['en_cours', 'terminee', 'echouee', 'annulee'])->default('en_cours');
            $t->timestamps();
            $t->index(['projet_id', 'statut']);
        });

        Schema::create('etapes_ia', function (Blueprint $t) {
            $t->id();
            $t->foreignUuid('generation_id')->constrained('generations')->cascadeOnDelete();
            $t->unsignedInteger('position');
            $t->enum('statut', ['a_faire', 'en_cours', 'reussie', 'echouee'])->default('a_faire');
            $t->json('entree');
            $t->json('resultat')->nullable();
            $t->unsignedTinyInteger('tentatives')->default(0);
            $t->uuid('verrou')->nullable();
            $t->timestamp('verrou_expire_le')->nullable();
            $t->string('modele')->nullable();
            $t->string('version_consigne')->nullable();
            $t->unsignedInteger('duree_ms')->nullable();
            $t->unsignedBigInteger('cout')->default(0);
            $t->timestamps();
            $t->unique(['generation_id', 'position']);
        });
    }

    public function down(): void
    {
        foreach (['etapes_ia', 'generations', 'credits', 'paiements'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
