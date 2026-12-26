<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Projet extends Model
{
    use HasUuids;

    protected $table = 'projets';

    // Les champs sont toujours choisis explicitement par les contrôleurs.
    protected $guarded = [];

    protected $casts = [
        'brief' => 'array',
        'bloc_notes' => 'array',
        'personnages' => 'array',
        'plans_detailles' => 'array',
        'intensites' => 'array',
        'dictionnaire' => 'array',
        'interactions' => 'array',
        'couverture' => 'array',
        'edition' => 'array',
        'revision' => 'integer',
        'cout_ia' => 'integer',
        'plan_valide_le' => 'datetime',
        'archive_le' => 'datetime',
    ];

    /** @return HasMany<Generation, $this> */
    public function generations(): HasMany
    {
        return $this->hasMany(Generation::class);
    }

    /** @return array<string, mixed> */
    public function resume(): array
    {
        return [
            'id' => $this->id,
            'type' => $this->type,
            'titre' => $this->titre,
            'brief' => $this->brief,
            'revision' => $this->revision ?? 0,
            'blocNotes' => $this->bloc_notes ?? [],
            'personnages' => $this->personnages ?? [],
            'plansDetailles' => (object) ($this->plans_detailles ?? []),
            'intensites' => (object) ($this->intensites ?? []),
            'dictionnaire' => array_values($this->dictionnaire ?? []),
            'interactions' => (object) ($this->interactions ?? []),
            'couverture' => $this->couverture,
            'edition' => $this->edition,
            'planValideLe' => $this->plan_valide_le?->toIso8601String(),
            'archiveLe' => $this->archive_le?->toIso8601String(),
            'modifieLe' => $this->updated_at?->toIso8601String(),
        ];
    }
}
