<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Images importées par l'auteur : couverture et illustrations placées dans le texte. Elles sont réduites avant l'envoi.
        Schema::create('images', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignUuid('projet_id')->constrained('projets')->cascadeOnDelete();
            $t->string('role', 20);
            $t->unsignedSmallInteger('largeur');
            $t->unsignedSmallInteger('hauteur');
            $t->unsignedInteger('taille');
            $t->binary('donnees');
            $t->timestamp('cree_le')->useCurrent();
            $t->index(['projet_id', 'role']);
        });
        if (DB::getDriverName() === 'mysql') {
            DB::statement('ALTER TABLE images MODIFY donnees MEDIUMBLOB NOT NULL');
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('images');
    }
};
