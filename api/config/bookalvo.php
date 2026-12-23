<?php

// Les réglages de l'IA sont dans config/ia.php.
return [
    // Étapes d'IA offertes par compte, tous projets confondus.
    'etapes_decouverte' => (int) env('BOOKALVO_ETAPES_DECOUVERTE', 10),
    'validite_pack_mois' => 12,
];
