<?php

namespace App\Ia;

/**
 * Seul point de contact avec un modèle d'IA. Changer de fournisseur revient à écrire une autre classe.
 * Le budget est réservé avant ces appels et soldé après, en dehors du fournisseur.
 */
interface FournisseurIa
{
    public function nom(): string;

    public function disponible(): bool;

    /** @throws EchecAppel */
    public function repondre(Requete $requete): ReponseIa;

    /**
     * Envoie des demandes à traiter plus tard, à tarif réduit.
     *
     * @param  array<string, Requete>  $requetes  Par identifiant d'appel.
     * @return string Identifiant du lot chez le fournisseur.
     *
     * @throws EchecAppel
     */
    public function envoyerLot(array $requetes): string;

    /**
     * @return array<string, ReponseIa|EchecAppel>|null Par identifiant d'appel, ou null si le lot n'est pas terminé.
     *
     * @throws EchecAppel
     */
    public function releverLot(string $lot): ?array;

    public function annulerLot(string $lot): void;

    /** Efface les résultats chez le fournisseur, une fois enregistrés ici. */
    public function oublierLot(string $lot): void;
}
