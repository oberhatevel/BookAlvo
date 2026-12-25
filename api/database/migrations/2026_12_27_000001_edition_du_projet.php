<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Ce que l'auteur déclare pour publier : nom, ISBN, imprimeur, dépôt légal, prix, quatrième de couverture.
        Schema::table('projets', fn (Blueprint $table) => $table->json('edition')->nullable());
    }

    public function down(): void
    {
        Schema::table('projets', fn (Blueprint $table) => $table->dropColumn('edition'));
    }
};
