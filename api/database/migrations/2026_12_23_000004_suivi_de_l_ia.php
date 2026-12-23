<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $t) {
            $t->string('conditions_ia', 30)->nullable();
            $t->timestamp('conditions_ia_le')->nullable();
        });
        Schema::table('generations', function (Blueprint $t) {
            $t->string('type', 30)->change();
            $t->boolean('differe')->default(false);
        });
        Schema::table('etapes_ia', fn (Blueprint $t) => $t->string('motif', 60)->nullable());

        // Traitements différés. Le lot survit au livre : son coût reste à relever.
        Schema::create('lots_ia', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignUuid('generation_id')->nullable()->constrained('generations')->nullOnDelete();
            $t->string('externe')->nullable();
            $t->enum('statut', ['preparation', 'envoye', 'releve', 'echoue', 'inconnu'])->default('preparation');
            $t->timestamp('verifie_le')->nullable();
            $t->timestamps();
            $t->index(['statut', 'verifie_le']);
        });

        // Une ligne par appel, réessais compris. Ne contient jamais de texte du livre.
        Schema::create('appels_ia', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignId('user_id')->nullable()->constrained()->cascadeOnDelete();
            $t->foreignUuid('projet_id')->nullable()->constrained('projets')->nullOnDelete();
            $t->uuid('chapitre_id')->nullable();
            $t->foreignId('etape_id')->nullable()->constrained('etapes_ia')->nullOnDelete();
            $t->foreignUuid('lot_id')->nullable()->constrained('lots_ia')->nullOnDelete();
            $t->string('fonction', 60);
            $t->string('profil', 30);
            $t->string('fournisseur', 30);
            $t->string('modele');
            $t->string('version_consigne', 60);
            $t->unsignedTinyInteger('tentative')->default(1);
            $t->boolean('differe')->default(false);
            // inconnu : l'appel a peut-être été facturé, la réservation reste donc comptée.
            $t->enum('statut', ['reserve', 'facture', 'inconnu', 'non_facture'])->default('reserve');
            $t->string('motif', 60)->nullable();
            foreach (['entree', 'cache_ecrit_5m', 'cache_ecrit_1h', 'cache_lu', 'sortie', 'raisonnement'] as $nature) {
                $t->unsignedInteger("tokens_{$nature}")->default(0);
            }
            $t->unsignedBigInteger('cout_reserve');
            // Montant actuellement compté dans le budget, en micro-euros.
            $t->unsignedBigInteger('cout');
            $t->unsignedBigInteger('cout_micro_dollars')->default(0);
            $t->decimal('euros_par_dollar', 10, 6);
            $t->unsignedInteger('duree_ms')->nullable();
            $t->timestamps();
            $t->index(['projet_id', 'fonction']);
            $t->index(['user_id', 'created_at']);
            $t->index(['statut', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('appels_ia');
        Schema::dropIfExists('lots_ia');
        Schema::table('etapes_ia', fn (Blueprint $t) => $t->dropColumn('motif'));
        Schema::table('generations', fn (Blueprint $t) => $t->dropColumn('differe'));
        Schema::table('users', fn (Blueprint $t) => $t->dropColumn(['conditions_ia', 'conditions_ia_le']));
    }
};
