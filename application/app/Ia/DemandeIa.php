<?php

namespace App\Ia;

readonly class DemandeIa
{
    /**
     * @param  array<string, mixed>  $contexte  Construit par le serveur à partir du livre enregistré.
     * @param  bool  $repetee  D'autres étapes suivront avec le même début : le cache devient utile.
     * @param  list<string>  $avertissements  Affichés avec l'estimation.
     */
    public function __construct(
        public string $type,
        public array $contexte,
        public bool $repetee = false,
        public ?string $chapitreId = null,
        public array $avertissements = [],
    ) {}
}
