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
];
