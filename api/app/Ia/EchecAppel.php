<?php

namespace App\Ia;

use RuntimeException;

/** Appel sans réponse exploitable. Le motif ne contient jamais de texte du livre. */
class EchecAppel extends RuntimeException
{
    /** Réessayer ne changerait rien, ou coûterait sans doute pour rien. */
    private const DEFINITIFS = ['refus', 'sortie_tronquee', 'demande_trop_longue', 'demande_invalide', 'acces_refuse', 'solde_insuffisant'];

    /** @param bool $facturationInconnue Vrai si le fournisseur a pu traiter la demande sans que sa réponse nous parvienne. */
    public function __construct(public readonly string $motif, public readonly bool $facturationInconnue = false)
    {
        parent::__construct($motif);
    }

    public static function definitif(?string $motif): bool
    {
        return in_array($motif, self::DEFINITIFS, true);
    }
}
