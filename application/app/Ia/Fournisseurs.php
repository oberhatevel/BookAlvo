<?php

namespace App\Ia;

use InvalidArgumentException;

/** Choix du fournisseur. En ajouter un : écrire sa classe, l'inscrire ici, puis adapter les profils. */
class Fournisseurs
{
    public static function creer(string $nom): FournisseurIa
    {
        return match (true) {
            $nom === 'absent' => new FournisseurAbsent,
            $nom === 'anthropic' => new FournisseurAnthropic(
                config('ia.fournisseurs.anthropic.cle'), config('ia.fournisseurs.anthropic.adresse'),
                config('ia.delai_secondes'), config('ia.compter_avant_appel'),
            ),
            $nom === 'simule' && ! app()->isProduction() => new FournisseurSimule,
            default => throw new InvalidArgumentException("Fournisseur d'IA inconnu ou interdit : {$nom}"),
        };
    }
}
