<?php

namespace App\Ia;

/** Réponse facturée, exploitable ou non. */
readonly class ReponseIa
{
    /**
     * @param  array<string, mixed>|null  $contenu  Null si la réponse est inutilisable.
     * @param  string|null  $motif  Raison de l'échec, sans texte du livre.
     */
    public function __construct(
        public ?array $contenu,
        public Consommation $consommation,
        public string $modele,
        public ?string $motif = null,
    ) {}
}
