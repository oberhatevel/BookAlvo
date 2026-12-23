<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class AppelIa extends Model
{
    use HasUuids;

    protected $table = 'appels_ia';

    protected $guarded = [];

    protected $attributes = ['differe' => false, 'tentative' => 1];

    protected $casts = ['differe' => 'boolean', 'cout' => 'integer', 'cout_reserve' => 'integer'];
}
