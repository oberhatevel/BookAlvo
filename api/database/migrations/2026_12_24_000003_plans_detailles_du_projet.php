<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Plans détaillés des chapitres : sections, options et choix de l'auteur.
        Schema::table('projets', fn (Blueprint $table) => $table->json('plans_detailles')->nullable());
    }

    public function down(): void
    {
        Schema::table('projets', fn (Blueprint $table) => $table->dropColumn('plans_detailles'));
    }
};
