<?php

namespace App\Ia;

/**
 * Une illustration vectorielle proposée par l'IA n'est gardée que si elle ne peut rien faire d'autre que dessiner :
 * ni script, ni texte, ni image ou feuille de style venue d'ailleurs.
 */
final class Illustration
{
    public const TAILLE_MAX = 40_000;

    public static function sure(string $svg): bool
    {
        $svg = trim($svg);

        return strlen($svg) <= self::TAILLE_MAX
            && preg_match('~^<svg\b[^>]*\bxmlns="http://www\.w3\.org/2000/svg"[^>]*>.*</svg>$~s', $svg) === 1
            && preg_match('~<\s*/?\s*(script|foreignObject|image|use|text|tspan|a|style|iframe|animate\w*|set|link|feImage)\b~i', $svg) !== 1
            && preg_match('~\bon\w+\s*=|href\s*=|<!|<\?|&#|javascript:~i', $svg) !== 1
            && preg_match('~url\(\s*["\']?\s*(?!#)~i', $svg) !== 1;
    }
}
