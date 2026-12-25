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
    // Images gardées en base, par livre. L'application les réduit en JPEG avant l'envoi.
    'images' => ['taille_max' => 900 * 1024, 'nombre_max' => 40, 'total_max' => 12 * 1024 * 1024],
];
