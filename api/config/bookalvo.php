<?php

// Les réglages de l'IA sont dans config/ia.php.
return [
    // Étapes d'IA offertes par compte, tous projets confondus.
    'etapes_decouverte' => (int) env('BOOKALVO_ETAPES_DECOUVERTE', 10),
    'validite_pack_mois' => 12,
    // Jeton de la mise à jour après publication (/api/entretien). Vide : l'adresse n'existe pas.
    'jeton_entretien' => env('BOOKALVO_JETON_ENTRETIEN'),
    // « adresse:nombre:référence » : crédits ouverts à ce compte par /api/entretien, une fois par référence.
    'credits_offerts' => env('BOOKALVO_CREDITS_OFFERTS'),
    // Adresses séparées par des virgules. Les plafonds de dépense d'IA s'appliquent toujours à ces comptes.
    'comptes_illimites' => env('BOOKALVO_COMPTES_ILLIMITES'),
    /*
     * Vérification d'orthographe et de grammaire par LanguageTool.
     * Sans clé : le navigateur de l'auteur interroge le service public, limité et sans garantie, prévu pour un usage léger.
     * Avec un compte Premium (utilisateur et clé) : les demandes passent par ce serveur, qui garde la clé.
     */
    'correcteur' => [
        'actif' => (bool) env('BOOKALVO_CORRECTEUR', true),
        'adresse' => env('BOOKALVO_CORRECTEUR_ADRESSE', 'https://api.languagetool.org/v2'),
        'adresse_premium' => env('BOOKALVO_CORRECTEUR_ADRESSE_PREMIUM', 'https://api.languagetoolplus.com/v2'),
        'utilisateur' => env('LANGUAGETOOL_UTILISATEUR'),
        'cle' => env('LANGUAGETOOL_CLE'),
        'caracteres_max' => (int) env('BOOKALVO_CORRECTEUR_CARACTERES', 6_000),
    ],
    // Images gardées en base, par livre. L'application les réduit en JPEG avant l'envoi.
    'images' => ['taille_max' => 900 * 1024, 'nombre_max' => 40, 'total_max' => 12 * 1024 * 1024],
];
