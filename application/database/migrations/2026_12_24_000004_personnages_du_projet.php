<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Fiches de personnages du roman, complétées au fil de l'écriture.
        Schema::table('projets', fn (Blueprint $table) => $table->json('personnages')->nullable());
    }

    public function down(): void
    {
        Schema::table('projets', fn (Blueprint $table) => $table->dropColumn('personnages'));
    }
};
