<?php

namespace App\Ia;

/** Demande prête à envoyer, sans rien de propre à un fournisseur. */
readonly class Requete
{
    /**
     * @param  string  $stable  Début identique d'une étape à l'autre, réutilisable en cache.
     * @param  array<string, mixed>  $schema
     */
    public function __construct(
        public string $fonction,
        public string $profil,
        public string $modele,
        public string $effort,
        public int $sortieMax,
        public int $sortieProbable,
        public string $consigne,
        public string $stable,
        public string $variable,
        public array $schema,
        public bool $cache,
        public string $version,
    ) {}

    public function octets(): int
    {
        return strlen($this->consigne) + strlen($this->stable) + strlen($this->variable) + strlen(json_encode($this->schema));
    }

    public function entreeMaximale(): int
    {
        return (int) ceil($this->octets() / config('ia.octets_par_token.reserve')) + 500;
    }

    public function entreeProbable(): int
    {
        return (int) ceil($this->octets() / config('ia.octets_par_token.probable')) + 200;
    }
}
