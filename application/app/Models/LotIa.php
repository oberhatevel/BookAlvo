<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class LotIa extends Model
{
    use HasUuids;

    protected $table = 'lots_ia';

    protected $guarded = [];

    protected $casts = ['verifie_le' => 'datetime'];

    /** @return HasMany<AppelIa, $this> */
    public function appels(): HasMany
    {
        return $this->hasMany(AppelIa::class, 'lot_id');
    }
}
