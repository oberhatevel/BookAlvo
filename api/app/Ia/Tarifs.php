<?php

namespace App\Ia;

use InvalidArgumentException;

/** Calcule les coûts à partir de config/ia.php. Un dollar par million de tokens vaut un micro-dollar par token. */
class Tarifs
{
    /** @return array{modele: string, nom: string, entree_max: int, cache_minimum: int, paliers: list<array<string, float|int|null>>} */
    public function profil(string $nom): array
    {
        return config("ia.profils.{$nom}") ?? throw new InvalidArgumentException("Profil d'IA inconnu : {$nom}");
    }

    /** Le profil équivalent chez un autre fournisseur que celui du site. */
    public function profilPour(string $profil, string $fournisseur): string
    {
        return config("ia.fournisseurs.{$fournisseur}.profils.{$profil}") ?? $profil;
    }

    public function microDollars(string $profil, Consommation $c, bool $differe = false): int
    {
        $p = $this->palier($profil, $c->demande());
        $total = $c->entree * $p['entree'] + $c->cacheEcrit5m * $p['ecriture_5m'] + $c->cacheEcrit1h * $p['ecriture_1h']
            + $c->cacheLu * $p['lecture'] + $c->sortie * $p['sortie'];

        return self::superieur($total * ($differe ? config('ia.part_differe') : 1));
    }

    /** Coût en micro-euros, arrondi au supérieur. */
    public function cout(string $profil, Consommation $c, bool $differe = false): int
    {
        return $this->enEuros($this->microDollars($profil, $c, $differe));
    }

    public function enEuros(int $microDollars): int
    {
        return self::superieur($microDollars * config('ia.euros_par_dollar'));
    }

    /** Coût le plus élevé possible : demande à sa longueur maximale, sortie poussée à sa limite. */
    public function coutMaximal(Requete $r, bool $differe = false): int
    {
        $entree = $r->entreeMaximale();
        $c = $r->cache
            ? new Consommation(cacheEcrit5m: $entree, sortie: $r->sortieMax)
            : new Consommation(entree: $entree, sortie: $r->sortieMax);

        return $this->cout($r->profil, $c, $differe);
    }

    public function coutProbable(Requete $r, bool $differe = false): int
    {
        return $this->cout($r->profil, new Consommation(entree: $r->entreeProbable(), sortie: $r->sortieProbable), $differe);
    }

    /** @return array<string, float|int|null> */
    private function palier(string $profil, int $tokens): array
    {
        foreach ($this->profil($profil)['paliers'] as $palier) {
            if ($palier['jusqua'] === null || $tokens <= $palier['jusqua']) {
                return $palier;
            }
        }
        throw new InvalidArgumentException("Le dernier palier de « {$profil} » doit être sans limite.");
    }

    private static function superieur(float $valeur): int
    {
        // Évite qu'une imprécision comme 3,0000000001 donne 4.
        return (int) ceil(round($valeur, 6));
    }
}
