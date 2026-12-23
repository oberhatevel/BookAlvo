<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Generation extends Model
{
    use HasUuids;

    protected $table = 'generations';

    protected $guarded = [];

    protected $casts = ['differe' => 'boolean'];

    /** @return BelongsTo<Projet, $this> */
    public function projet(): BelongsTo
    {
        return $this->belongsTo(Projet::class);
    }

    /** @return HasMany<EtapeIa, $this> */
    public function etapes(): HasMany
    {
        return $this->hasMany(EtapeIa::class)->orderBy('position');
    }

    /** @return array<string, mixed> */
    public function resume(): array
    {
        return [
            'id' => $this->id,
            'type' => $this->type,
            'statut' => $this->statut,
            'differe' => $this->differe,
            'nature' => config("ia.fonctions.{$this->type}.nature"),
            'creeLe' => $this->created_at->toIso8601String(),
            'etapes' => $this->etapes()->get()->map(fn (EtapeIa $e) => [
                'position' => $e->position,
                'statut' => $e->statut,
                'entree' => $e->entree,
                'resultat' => $e->resultat,
                'tentatives' => $e->tentatives,
                'motif' => $e->motif,
                'cout' => $e->cout,
            ])->all(),
        ];
    }
}
