<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Vide : le fournisseur par défaut du site.
        Schema::table('projets', fn (Blueprint $table) => $table->string('fournisseur_ia', 20)->nullable());
    }

    public function down(): void
    {
        Schema::table('projets', fn (Blueprint $table) => $table->dropColumn('fournisseur_ia'));
    }
};
