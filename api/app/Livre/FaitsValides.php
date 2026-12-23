<?php

namespace App\Livre;

use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

/** Forme des faits structurés, identique au type `Fait` du moteur TypeScript. */
class FaitsValides implements ValidationRule
{
    private const TEXTES = ['sujet', 'attribut', 'unite', 'population', 'periode'];

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if (! self::accepte($value)) {
            $fail('Les faits structurés sont invalides.');
        }
    }

    public static function accepte(mixed $faits): bool
    {
        if (! is_array($faits) || ! array_is_list($faits) || count($faits) > 50) {
            return false;
        }

        return array_all($faits, self::faitValide(...));
    }

    private static function faitValide(mixed $fait): bool
    {
        if (! is_array($fait) || array_diff_key($fait, array_flip([...self::TEXTES, 'valeur', 'moment', 'validite']))) {
            return false;
        }
        foreach (self::TEXTES as $champ) {
            $requis = $champ === 'sujet' || $champ === 'attribut';
            if (! array_key_exists($champ, $fait)) {
                if ($requis) {
                    return false;
                }
            } elseif (! is_string($fait[$champ]) || mb_strlen($fait[$champ]) > 500 || ($requis && trim($fait[$champ]) === '')) {
                return false;
            }
        }
        $valeur = $fait['valeur'] ?? null;
        if (! self::nombre($valeur) && ! (is_string($valeur) && mb_strlen($valeur) <= 2000)) {
            return false;
        }
        if (array_key_exists('moment', $fait) && ! self::nombre($fait['moment'])) {
            return false;
        }
        $validite = $fait['validite'] ?? [];

        return is_array($validite)
            && ! array_diff_key($validite, ['de' => 0, 'a' => 0])
            && array_all($validite, self::nombre(...));
    }

    private static function nombre(mixed $valeur): bool
    {
        return is_int($valeur) || is_float($valeur);
    }
}
