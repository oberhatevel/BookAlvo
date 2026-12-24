<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Mesures d'intensité affinées par l'IA, par chapitre et par paragraphe.
        Schema::table('projets', fn (Blueprint $table) => $table->json('intensites')->nullable());
    }

    public function down(): void
    {
        Schema::table('projets', fn (Blueprint $table) => $table->dropColumn('intensites'));
    }
};
