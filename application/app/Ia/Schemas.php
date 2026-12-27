<?php

namespace App\Ia;

/** Forme imposée aux réponses. Chaque champ est obligatoire ; null signale une absence. */
class Schemas
{
    /** @return array<string, mixed> */
    public static function pour(string $fonction, bool $fiction): array
    {
        $texte = ['type' => 'string'];
        $numero = ['type' => 'integer'];
        $faits = self::liste(self::fait($fiction));

        return self::objet(match ($fonction) {
            'plan' => ['chapitres' => self::liste(self::objet(['titre' => $texte, 'objectif' => $texte]))],
            'sections' => ['sections' => self::liste(self::objet(['titre' => $texte, 'options' => self::liste(self::objet([
                'titre' => $texte, 'resume' => $texte,
                'elements' => self::liste(self::objet(['type' => self::choix('fiche', 'evenement', 'regle'), 'contenu' => $texte])),
            ]))]))],
            'faits' => ['enonces' => self::liste(self::objet([
                'paragraphe' => $numero, 'texte' => $texte, 'controlable' => ['type' => 'boolean'], 'faits' => $faits,
            ]))],
            'citations' => ['citations' => self::liste(self::objet(['extrait' => $texte, 'faits' => $faits]))],
            'bible' => ['elements' => self::liste(self::objet([
                'type' => self::choix('fiche', 'evenement', 'regle'), 'contenu' => $texte,
                'paragraphe' => $numero, 'preuve' => $texte, 'faits' => $faits,
            ]))],
            'resume' => ['resume' => $texte],
            'changement' => ['modifications' => self::liste(self::objet(['numero' => $numero, 'texte' => $texte, 'raison' => $texte]))],
            'interactions' => ['echanges' => self::liste(self::objet(['a' => $numero, 'b' => $numero, 'paragraphe' => $numero, 'resume' => $texte])),
                'relations' => self::liste(self::objet(['a' => $numero, 'b' => $numero, 'resume' => $texte]))],
            'intensite' => ['paragraphes' => self::liste(self::objet([
                'paragraphe' => $numero, 'action' => $numero, 'emotion' => $numero, 'rythme' => $numero, 'soutenu' => $numero, 'complexite' => $numero, 'description' => $numero, 'naturel' => $numero,
            ]))],
            'roue' => ['texte' => $texte, 'explication' => $texte],
            'couverture' => ['svg' => $texte, 'description' => $texte],
            'titres' => ['titres' => self::liste(self::objet(['titre' => $texte, 'sousTitre' => $texte, 'note' => $numero, 'raison' => $texte])), 'recommandation' => $texte],
            'verification' => ['avis' => self::liste(self::objet([
                'reference' => $numero, 'relation' => self::choix('soutient', 'nuance', 'contredit', 'sans_rapport'),
                'extrait' => $texte, 'explication' => $texte,
            ]))],
            'coherence' => ['ecarts' => self::liste(self::objet([
                'extraits' => self::liste(self::objet(['paragraphe' => $numero, 'extrait' => $texte])),
                'references' => self::liste($numero), 'explication' => $texte, 'certitude' => self::choix('probable', 'possible'),
            ]))],
            'correction', 'reformulation' => ['paragraphes' => self::liste(self::objet([
                'paragraphe' => $numero, 'texte' => $texte, 'explication' => $texte,
            ]))],
            'extrait', 'chapitre' => [
                'paragraphes' => self::liste(self::objet(['texte' => $texte, 'references' => self::liste($numero)])),
                'manques' => self::liste($texte),
            ],
            'revision' => [
                'synthese' => $texte,
                'remarques' => self::liste(self::objet([
                    'paragraphe' => $numero, 'extrait' => $texte,
                    'categorie' => self::choix('structure', 'clarte', 'style', 'rythme', 'preuve', 'coherence', 'superflu'),
                    'conseil' => $texte, 'proposition' => ['type' => ['string', 'null']],
                ])),
            ],
        });
    }

    /** @return array<string, mixed> Même forme que le type `Fait` du moteur, avec null pour les précisions absentes. */
    private static function fait(bool $fiction): array
    {
        $nombre = ['type' => ['number', 'null']];
        $precision = ['type' => ['string', 'null']];

        return self::objet([
            'sujet' => ['type' => 'string'], 'attribut' => ['type' => 'string'], 'valeur' => ['type' => ['number', 'string']],
        ] + ($fiction
            ? ['moment' => $nombre, 'validite' => self::objet(['de' => $nombre, 'a' => $nombre])]
            : ['unite' => $precision, 'population' => $precision, 'periode' => $precision]));
    }

    /**
     * @param  array<string, mixed>  $champs
     * @return array<string, mixed>
     */
    private static function objet(array $champs): array
    {
        return ['type' => 'object', 'properties' => $champs, 'required' => array_keys($champs), 'additionalProperties' => false];
    }

    /**
     * @param  array<string, mixed>  $element
     * @return array<string, mixed>
     */
    private static function liste(array $element): array
    {
        return ['type' => 'array', 'items' => $element];
    }

    /** @return array<string, mixed> */
    private static function choix(string ...$valeurs): array
    {
        return ['type' => 'string', 'enum' => $valeurs];
    }
}
