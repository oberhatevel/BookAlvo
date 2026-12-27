<?php

/*
 * Tous les modèles, tarifs et plafonds de l'IA. Aucun n'est écrit ailleurs dans le code.
 * Coûts et plafonds en micro-euros (1 000 000 = 1 €). Tarifs en dollars par million de tokens.
 */

return [
    // absent | simule (développement seulement) | anthropic
    'fournisseur' => env('BOOKALVO_IA', 'absent'),

    // Tarifs relevés à la main : à comparer régulièrement à la page officielle.
    'tarifs_verifies_le' => '2026-12-23',
    'tarifs_source' => 'https://platform.claude.com/docs/en/about-claude/pricing',

    // Prudent : l'euro valait environ 1,07 $ le 21 décembre 2026, soit 0,935 € pour 1 $.
    'euros_par_dollar' => (float) env('BOOKALVO_EUROS_PAR_DOLLAR', 0.95),
    // Part du tarif normal facturée pour un traitement différé.
    'part_differe' => (float) env('BOOKALVO_PART_DIFFERE', 0.5),

    'plafonds' => [
        'projet' => (int) env('BOOKALVO_PLAFOND_PROJET', 15_000_000),
        'decouverte' => (int) env('BOOKALVO_PLAFOND_DECOUVERTE', 1_000_000),
        // Objectif de coût d'un livre, sans blocage.
        'cible' => (int) env('BOOKALVO_CIBLE_PROJET', 10_000_000),
        'alerte' => (float) env('BOOKALVO_ALERTE', 0.8),
        // Dépense totale du site par mois civil, tous comptes confondus. 0 : sans limite.
        'mois' => (int) env('BOOKALVO_PLAFOND_MOIS', 20_000_000),
    ],

    'appels_simultanes_max' => (int) env('BOOKALVO_APPELS_SIMULTANES', 6),
    'tentatives_max' => 3,
    'delai_secondes' => (int) env('BOOKALVO_IA_DELAI', 120),
    // Au-delà, une étape interrompue peut être reprise. Doit dépasser delai_secondes.
    'verrou_secondes' => (int) env('BOOKALVO_IA_DELAI', 120) + 60,

    /*
     * Estimation des tokens sans appel. La réservation compte un token pour 2 octets,
     * au-dessus de ce que donne le français ; l'estimation affichée utilise 3,2.
     * Avant un appel direct, le fournisseur compte les tokens exacts et refuse tout dépassement.
     */
    'octets_par_token' => ['reserve' => 2.0, 'probable' => 3.2],
    'compter_avant_appel' => (bool) env('BOOKALVO_COMPTER_TOKENS', true),

    'fournisseurs' => [
        'anthropic' => [
            'nom' => 'Claude (Anthropic)',
            'cle' => env('ANTHROPIC_API_KEY'),
            'adresse' => env('ANTHROPIC_BASE_URL'),
        ],
        // Proposé au choix pour les livres payés dès qu'une clé est renseignée.
        'mistral' => [
            'nom' => 'Mistral',
            'cle' => env('MISTRAL_API_KEY'),
            'adresse' => env('MISTRAL_BASE_URL', 'https://api.mistral.ai/v1'),
            // Profil utilisé à la place de celui que nomme chaque fonction.
            'profils' => ['economique' => 'mistral_economique', 'courant' => 'mistral_courant', 'avance' => 'mistral_avance'],
        ],
    ],

    /*
     * Trois profils. Les paliers s'appliquent selon la longueur totale de la demande,
     * cache compris ; le dernier n'a pas de limite.
     * entree_max refuse une demande trop longue avant tout appel.
     */
    'profils' => [
        'economique' => [
            'modele' => env('BOOKALVO_MODELE_ECONOMIQUE', 'claude-haiku-5-5'),
            'nom' => env('BOOKALVO_NOM_ECONOMIQUE', 'Claude Haiku 5.5'),
            // Égal au seuil tarifaire : au-delà, chaque token coûte cinq fois plus.
            'entree_max' => (int) env('BOOKALVO_ENTREE_MAX_ECONOMIQUE', 100_000),
            'cache_minimum' => 512,
            'paliers' => [
                ['jusqua' => 100_000, 'entree' => 0.10, 'ecriture_5m' => 0.125, 'ecriture_1h' => 0.20, 'lecture' => 0.01, 'sortie' => 0.50],
                ['jusqua' => null, 'entree' => 0.50, 'ecriture_5m' => 0.625, 'ecriture_1h' => 1.00, 'lecture' => 0.05, 'sortie' => 2.50],
            ],
        ],
        'courant' => [
            'modele' => env('BOOKALVO_MODELE_COURANT', 'claude-sonnet-5-6'),
            'nom' => env('BOOKALVO_NOM_COURANT', 'Claude Sonnet 5.6'),
            'entree_max' => (int) env('BOOKALVO_ENTREE_MAX_COURANT', 400_000),
            'cache_minimum' => 512,
            'paliers' => [
                ['jusqua' => null, 'entree' => 2.0, 'ecriture_5m' => 2.5, 'ecriture_1h' => 4.0, 'lecture' => 0.10, 'sortie' => 10.0],
            ],
        ],
        /*
         * Profils de Mistral. Tarifs relevés à la mi-2025, à vérifier sur la grille de Mistral avant toute vente :
         * les plafonds étant en euros, un tarif faux fausse la dépense réelle. Pas de cache : l'écriture et la
         * lecture sont au prix de l'entrée, et cache_minimum l'écarte.
         */
        'mistral_economique' => [
            'modele' => env('BOOKALVO_MISTRAL_ECONOMIQUE', 'mistral-small-latest'),
            'nom' => env('BOOKALVO_MISTRAL_NOM_ECONOMIQUE', 'Mistral Small'),
            'entree_max' => (int) env('BOOKALVO_MISTRAL_ENTREE_MAX', 100_000),
            'cache_minimum' => PHP_INT_MAX,
            'paliers' => [
                ['jusqua' => null, 'entree' => (float) env('BOOKALVO_MISTRAL_ECONOMIQUE_ENTREE', 0.10), 'ecriture_5m' => (float) env('BOOKALVO_MISTRAL_ECONOMIQUE_ENTREE', 0.10), 'ecriture_1h' => (float) env('BOOKALVO_MISTRAL_ECONOMIQUE_ENTREE', 0.10), 'lecture' => (float) env('BOOKALVO_MISTRAL_ECONOMIQUE_ENTREE', 0.10), 'sortie' => (float) env('BOOKALVO_MISTRAL_ECONOMIQUE_SORTIE', 0.30)],
            ],
        ],
        'mistral_courant' => [
            'modele' => env('BOOKALVO_MISTRAL_COURANT', 'mistral-medium-latest'),
            'nom' => env('BOOKALVO_MISTRAL_NOM_COURANT', 'Mistral Medium'),
            'entree_max' => (int) env('BOOKALVO_MISTRAL_ENTREE_MAX', 100_000),
            'cache_minimum' => PHP_INT_MAX,
            'paliers' => [
                ['jusqua' => null, 'entree' => (float) env('BOOKALVO_MISTRAL_COURANT_ENTREE', 0.40), 'ecriture_5m' => (float) env('BOOKALVO_MISTRAL_COURANT_ENTREE', 0.40), 'ecriture_1h' => (float) env('BOOKALVO_MISTRAL_COURANT_ENTREE', 0.40), 'lecture' => (float) env('BOOKALVO_MISTRAL_COURANT_ENTREE', 0.40), 'sortie' => (float) env('BOOKALVO_MISTRAL_COURANT_SORTIE', 2.00)],
            ],
        ],
        'mistral_avance' => [
            'modele' => env('BOOKALVO_MISTRAL_AVANCE', 'mistral-large-latest'),
            'nom' => env('BOOKALVO_MISTRAL_NOM_AVANCE', 'Mistral Large'),
            'entree_max' => (int) env('BOOKALVO_MISTRAL_ENTREE_MAX', 100_000),
            'cache_minimum' => PHP_INT_MAX,
            'paliers' => [
                ['jusqua' => null, 'entree' => (float) env('BOOKALVO_MISTRAL_AVANCE_ENTREE', 2.00), 'ecriture_5m' => (float) env('BOOKALVO_MISTRAL_AVANCE_ENTREE', 2.00), 'ecriture_1h' => (float) env('BOOKALVO_MISTRAL_AVANCE_ENTREE', 2.00), 'lecture' => (float) env('BOOKALVO_MISTRAL_AVANCE_ENTREE', 2.00), 'sortie' => (float) env('BOOKALVO_MISTRAL_AVANCE_SORTIE', 6.00)],
            ],
        ],
        'avance' => [
            'modele' => env('BOOKALVO_MODELE_AVANCE', 'claude-opus-5-6'),
            'nom' => env('BOOKALVO_NOM_AVANCE', 'Claude Opus 5.6'),
            'entree_max' => (int) env('BOOKALVO_ENTREE_MAX_AVANCE', 120_000),
            'cache_minimum' => 512,
            'paliers' => [
                ['jusqua' => null, 'entree' => 4.0, 'ecriture_5m' => 5.0, 'ecriture_1h' => 8.0, 'lecture' => 0.20, 'sortie' => 20.0],
            ],
        ],
    ],

    /*
     * nature : extraction (recopie contrôlée par le code), interpretation (avis du modèle)
     *          ou redaction (texte proposé). La validation revient toujours à l'auteur.
     * sortie_max : limite stricte envoyée au modèle, raisonnement compris.
     * sortie_probable : sert seulement à l'estimation affichée.
     * differe : traitement par lot autorisé.
     */
    'fonctions' => [
        // Extraction
        'faits' => ['profil' => 'economique', 'effort' => 'low', 'nature' => 'extraction', 'sortie_max' => 12_000, 'sortie_probable' => 2_500, 'differe' => true],
        'citations' => ['profil' => 'economique', 'effort' => 'low', 'nature' => 'extraction', 'sortie_max' => 12_000, 'sortie_probable' => 3_000, 'differe' => true],
        'bible' => ['profil' => 'economique', 'effort' => 'low', 'nature' => 'extraction', 'sortie_max' => 12_000, 'sortie_probable' => 3_000, 'differe' => true],
        'intensite' => ['profil' => 'economique', 'effort' => 'low', 'nature' => 'interpretation', 'sortie_max' => 12_000, 'sortie_probable' => 2_500, 'differe' => false],
        // Interactions entre personnages d'un chapitre : relevé et résumé de chaque relation.
        'interactions' => ['profil' => 'courant', 'effort' => 'medium', 'nature' => 'interpretation', 'sortie_max' => 6_000, 'sortie_probable' => 1_500, 'differe' => false],
        'resume' => ['profil' => 'economique', 'effort' => 'low', 'nature' => 'interpretation', 'sortie_max' => 3_000, 'sortie_probable' => 700, 'differe' => true],
        // Analyse
        'sections' => ['profil' => 'courant', 'effort' => 'medium', 'nature' => 'redaction', 'sortie_max' => 8_000, 'sortie_probable' => 2_500, 'differe' => false],
        'plan' => ['profil' => 'courant', 'effort' => 'medium', 'nature' => 'redaction', 'sortie_max' => 10_000, 'sortie_probable' => 3_500, 'differe' => false],
        'verification' => ['profil' => 'courant', 'effort' => 'medium', 'nature' => 'interpretation', 'sortie_max' => 5_000, 'sortie_probable' => 1_200, 'differe' => true],
        'coherence' => ['profil' => 'courant', 'effort' => 'medium', 'nature' => 'interpretation', 'sortie_max' => 16_000, 'sortie_probable' => 6_000, 'differe' => true],
        'correction' => ['profil' => 'courant', 'effort' => 'low', 'nature' => 'redaction', 'sortie_max' => 10_000, 'sortie_probable' => 2_500, 'differe' => true],
        // Changement reporté partout dans le livre : une étape par chapitre, puis le dossier du livre. Appliqué dès le résultat, avec un rapport.
        'changement' => ['profil' => 'courant', 'effort' => 'medium', 'nature' => 'redaction', 'sortie_max' => 16_000, 'sortie_probable' => 1_500, 'differe' => false],
        // Dix titres classés, avec une recommandation : rien ne change sans le choix de l'auteur.
        'titres' => ['profil' => 'courant', 'effort' => 'medium', 'nature' => 'redaction', 'sortie_max' => 4_000, 'sortie_probable' => 1_500, 'differe' => false],
        // Illustration de couverture, en dessin vectoriel : le titre est composé par l'application.
        'couverture' => ['profil' => 'courant', 'effort' => 'medium', 'nature' => 'redaction', 'sortie_max' => 14_000, 'sortie_probable' => 5_000, 'differe' => false],
        // Roue Alvo : réécriture d'une sélection selon deux axes continus.
        'roue' => ['profil' => 'courant', 'effort' => 'low', 'nature' => 'redaction', 'sortie_max' => 4_000, 'sortie_probable' => 600, 'differe' => false],
        'reformulation' => ['profil' => 'courant', 'effort' => 'low', 'nature' => 'redaction', 'sortie_max' => 6_000, 'sortie_probable' => 1_200, 'differe' => false],
        // Rédaction
        'extrait' => ['profil' => 'avance', 'effort' => 'medium', 'nature' => 'redaction', 'sortie_max' => 8_000, 'sortie_probable' => 3_500, 'differe' => false],
        'chapitre' => ['profil' => 'avance', 'effort' => 'medium', 'nature' => 'redaction', 'sortie_max' => 8_000, 'sortie_probable' => 3_500, 'differe' => false],
        'revision' => ['profil' => 'avance', 'effort' => 'high', 'nature' => 'interpretation', 'sortie_max' => 16_000, 'sortie_probable' => 7_000, 'differe' => true],
    ],

    /*
     * Voix de synthèse pour le fichier audio d'un chapitre, réservée aux livres payés.
     * Tarif en dollars par million de caractères, relevé à la main comme les autres.
     * Son plafond est distinct de celui du livre ; la dépense compte dans le plafond mensuel du site.
     */
    'voix' => [
        // absent | simule (développement seulement) | mistral. Vide : Mistral dès qu'une clé est renseignée.
        'fournisseur' => env('BOOKALVO_VOIX'),
        'modele' => env('BOOKALVO_VOIX_MODELE', 'voxtral-mini-tts-3-0'),
        'format' => env('BOOKALVO_VOIX_FORMAT', 'mp3'),
        'dollars_par_million' => (float) env('BOOKALVO_VOIX_TARIF', 16.0),
        'plafond_projet' => (int) env('BOOKALVO_PLAFOND_VOIX', 8_000_000),
        'caracteres_max' => (int) env('BOOKALVO_VOIX_CARACTERES', 1_200),
        'voix' => [
            ['id' => 'voice_592', 'nom' => 'Marie'],
            ['id' => 'voice_3141', 'nom' => 'Camille'],
        ],
    ],

    // Volumes transmis, en caractères.
    'volumes' => [
        // Roue Alvo : longueur maximale de la sélection, et du contexte transmis de chaque côté.
        // Nombre de fiches de personnages transmises à la rédaction.
        'personnages' => (int) env('BOOKALVO_PERSONNAGES', 40),
        'roue_selection' => (int) env('BOOKALVO_ROUE_SELECTION', 6_000),
        'roue_contexte' => (int) env('BOOKALVO_ROUE_CONTEXTE', 1_500),
        'partie_source' => 40_000,
        'groupe_passages' => 6_000,
        'sources_du_plan' => 120_000,
        'style' => 6_000,
    ],

    /*
     * Texte présenté à l'auteur avant sa première utilisation. Changer la version redemande son accord.
     * N'annoncer aucun hébergement européen sans garantie contractuelle vérifiée.
     */
    'conditions' => [
        'version' => '2026-12-26',
        'points' => [
            "Les textes nécessaires à la demande (paragraphes, extraits, sources, plan, intention) sont envoyés à notre fournisseur d'IA, Anthropic. Rien n'est envoyé sans une action de votre part.",
            "Le traitement peut avoir lieu hors de l'Union européenne, notamment aux États-Unis. Nous ne garantissons pas un traitement en Europe.",
            "Pour un livre payé, vous pouvez choisir Mistral AI, société française, à la place d'Anthropic : les mêmes textes lui sont alors envoyés. Nous ne garantissons pas non plus un traitement limité à l'Union européenne.",
            "Anthropic indique supprimer les textes reçus et produits sous 30 jours, sauf obligation légale ou contrôle d'un abus, et ne pas entraîner ses modèles avec, sauf accord explicite.",
            "Le fichier audio d'un chapitre produit par la voix de Mistral envoie le texte de ce chapitre à Mistral AI. La lecture à voix haute et le fichier audio calculés sur votre appareil n'envoient rien.",
            "BookAlvo n'inscrit aucun texte de votre livre dans ses journaux techniques. Les propositions de l'IA sont conservées avec votre livre et supprimées avec lui.",
            "N'envoyez pas de données personnelles sensibles ni de documents que vous n'avez pas le droit d'utiliser.",
            "L'IA peut se tromper. Ses propositions n'ont aucun effet sur votre livre avant votre validation.",
        ],
    ],
];
