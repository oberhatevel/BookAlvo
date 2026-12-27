<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Citation placée en tête d'un chapitre (épigraphe), avec son auteur ou sa source.
        Schema::table('chapitres', function (Blueprint $table) {
            $table->text('citation')->nullable();
            $table->string('citation_auteur', 300)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('chapitres', fn (Blueprint $table) => $table->dropColumn(['citation', 'citation_auteur']));
    }
};
