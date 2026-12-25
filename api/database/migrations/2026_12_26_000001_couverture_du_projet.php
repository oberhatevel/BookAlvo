<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Illustration de couverture proposée par l'IA et retenue par l'auteur : un dessin vectoriel, sans texte.
        Schema::table('projets', fn (Blueprint $table) => $table->json('couverture')->nullable());
    }

    public function down(): void
    {
        Schema::table('projets', fn (Blueprint $table) => $table->dropColumn('couverture'));
    }
};
