<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Interactions entre personnages relevées par l'IA et gardées par l'auteur, par chapitre.
        Schema::table('projets', fn (Blueprint $table) => $table->json('interactions')->nullable());
    }

    public function down(): void
    {
        Schema::table('projets', fn (Blueprint $table) => $table->dropColumn('interactions'));
    }
};
