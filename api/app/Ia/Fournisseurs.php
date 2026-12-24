<?php

namespace App\Ia;

use App\Livre\Credits;
use App\Models\Projet;
use App\Models\User;
use InvalidArgumentException;

/** Choix du fournisseur. En ajouter un : écrire sa classe, l'inscrire ici, puis décrire ses profils dans config/ia.php. */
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
            $nom === 'mistral' => new FournisseurMistral(
                config('ia.fournisseurs.mistral.cle'), config('ia.fournisseurs.mistral.adresse'), config('ia.delai_secondes'),
            ),
            $nom === 'simule' && ! app()->isProduction() => new FournisseurSimule,
            default => throw new InvalidArgumentException("Fournisseur d'IA inconnu ou interdit : {$nom}"),
        };
    }

    /** Fournisseurs qu'un livre payé peut préférer à celui du site. @return list<string> */
    public static function auChoix(): array
    {
        $defaut = config('ia.fournisseur');

        return $defaut !== 'absent' && $defaut !== 'mistral' && config('ia.fournisseurs.mistral.cle') ? ['mistral'] : [];
    }

    /** Le choix est réservé aux livres payés et aux comptes qui ont un crédit à y consacrer. */
    public static function choixOuvert(Projet $projet): bool
    {
        $credits = app(Credits::class);

        $auteur = User::find($projet->user_id);

        return $credits->projetPaye($projet->id) || ($auteur && $credits->disponibles($auteur) > 0);
    }

    /** Celui du livre s'il en a choisi un qui est toujours proposé, sinon celui du site. */
    public static function pour(Projet $projet): FournisseurIa
    {
        $choix = $projet->fournisseur_ia;

        return $choix && in_array($choix, self::auChoix(), true) ? app("ia.fournisseur.{$choix}") : app(FournisseurIa::class);
    }

    /** Le fournisseur noté à la réservation : l'appel part chez celui dont le tarif a été réservé. */
    public static function creerPourAppel(string $nom, FournisseurIa $defaut): FournisseurIa
    {
        return $nom === $defaut->nom() ? $defaut : app("ia.fournisseur.{$nom}");
    }

    /**
     * Ce que l'auteur voit et peut choisir pour ce livre.
     *
     * @return array{actuel: string, choix: list<array{id: string, nom: string}>, ouvert: bool}
     */
    public static function etat(Projet $projet): array
    {
        $defaut = config('ia.fournisseur');
        $noms = self::auChoix() ? [$defaut, ...self::auChoix()] : [];

        return [
            'actuel' => self::pour($projet)->nom(),
            'choix' => array_map(fn ($nom) => ['id' => $nom, 'nom' => self::libelle($nom)], $noms),
            'ouvert' => $noms && self::choixOuvert($projet),
        ];
    }

    public static function libelle(string $nom): string
    {
        return config("ia.fournisseurs.{$nom}.nom") ?? ucfirst($nom);
    }
}
