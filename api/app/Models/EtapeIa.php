<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class EtapeIa extends Model
{
    protected $table = 'etapes_ia';

    protected $guarded = [];

    protected $casts = [
        'entree' => 'array',
        'resultat' => 'array',
        'tentatives' => 'integer',
        'cout' => 'integer',
        'verrou_expire_le' => 'datetime',
    ];
}
