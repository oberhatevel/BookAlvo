<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Passages mis de côté par l'auteur : hors du livre, jamais envoyés à l'IA.
        Schema::table('projets', fn (Blueprint $table) => $table->json('bloc_notes')->nullable());
    }

    public function down(): void
    {
        Schema::table('projets', fn (Blueprint $table) => $table->dropColumn('bloc_notes'));
    }
};
