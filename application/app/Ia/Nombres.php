<?php

namespace App\Ia;

/** Repère les chiffres apparus sans origine connue dans un texte proposé par l'IA. */
class Nombres
{
    /** @return list<string> Nombres écrits en chiffres dans `$texte` et absents de `$origine`. */
    public static function ajoutes(string $texte, string $origine): array
    {
        $connus = array_flip(array_map(self::cle(...), self::extraire($origine)));

        return array_values(array_unique(array_filter(self::extraire($texte), fn ($n) => ! isset($connus[self::cle($n)]))));
    }

    /** @return list<string> */
    private static function extraire(string $texte): array
    {
        preg_match_all('/\d+(?:[ \x{A0}\x{202F}]\d{3})*(?:[.,]\d+)?/u', $texte, $trouves);

        return $trouves[0];
    }

    private static function cle(string $nombre): string
    {
        $n = str_replace(',', '.', preg_replace('/\s|\x{A0}|\x{202F}/u', '', $nombre));

        return str_contains($n, '.') ? rtrim(rtrim($n, '0'), '.') : $n;
    }
}
