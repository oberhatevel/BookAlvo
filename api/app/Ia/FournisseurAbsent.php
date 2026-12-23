<?php

namespace App\Ia;

use LogicException;

class FournisseurAbsent implements FournisseurIa
{
    public function nom(): string
    {
        return 'absent';
    }

    public function disponible(): bool
    {
        return false;
    }

    public function repondre(Requete $requete): never
    {
        $this->absent();
    }

    public function envoyerLot(array $requetes): never
    {
        $this->absent();
    }

    public function releverLot(string $lot): never
    {
        $this->absent();
    }

    public function annulerLot(string $lot): never
    {
        $this->absent();
    }

    public function oublierLot(string $lot): never
    {
        $this->absent();
    }

    private function absent(): never
    {
        throw new LogicException("Aucun fournisseur d'IA n'est configuré.");
    }
}
