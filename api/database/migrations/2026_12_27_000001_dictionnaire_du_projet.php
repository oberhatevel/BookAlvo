<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Mots que l'auteur a déclarés corrects pour ce livre : noms propres, mots inventés.
        Schema::table('projets', fn (Blueprint $table) => $table->json('dictionnaire')->nullable());
    }

    public function down(): void
    {
        Schema::table('projets', fn (Blueprint $table) => $table->dropColumn('dictionnaire'));
    }
};
