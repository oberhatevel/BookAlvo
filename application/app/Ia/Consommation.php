<?php

namespace App\Ia;

/** Tokens facturés pour un appel. Le raisonnement est déjà compris dans la sortie. */
readonly class Consommation
{
    public function __construct(
        public int $entree = 0,
        public int $cacheEcrit5m = 0,
        public int $cacheEcrit1h = 0,
        public int $cacheLu = 0,
        public int $sortie = 0,
        public int $raisonnement = 0,
    ) {}

    /** Longueur totale de la demande : c'est elle qui détermine le palier tarifaire. */
    public function demande(): int
    {
        return $this->entree + $this->cacheEcrit5m + $this->cacheEcrit1h + $this->cacheLu;
    }
}
