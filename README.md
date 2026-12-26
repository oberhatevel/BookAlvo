# BookAlvo

> **Spécification v0.3 · 23 décembre 2026**
> Web app de création de livres documentaires et de romans, construite sur un moteur de cohérence commun.
> Développement solo, 30 h par semaine.

## État du code

| Élément | État |
|---|---|
| Moteur commun : versions, énoncés, liens, verdicts, invalidation, décisions | Codé en JavaScript, types contrôlés par `tsc`, testé |
| Citations exactes (R1), sources, remplacement et retrait | Codé et testé |
| Règles de fiction : âge, moment du récit, périodes de validité | Codé et testé |
| Assistance IA : 12 fonctions, trois modèles réglables, budget, suivi des coûts, différé | Codée et testée **en simulation seulement** |
| API Laravel : comptes, livres, versions, générations par étapes, crédits | Codé et testé sur MySQL 8.0 |
| Connexion à l'API Anthropic | Codée ; aucun appel réel effectué, qualité des réponses inconnue |
| Comparatif des trois modèles | Prêt, à lancer après accord sur le budget |
| Charte graphique (`charte/`) | Appliquée à tous les écrans, en clair uniquement |
| Application (`/app/`) : plan, éditeur, sources, bible, vérification, historique, compte | Codée en JavaScript sans framework ni compilation (`appli/`) et testée dans Chromium |
| Site public (`/`) : accueil commun aux deux cibles (livres professionnels, romans), dix outils gratuits, générés par Python | Codé et testé dans Chromium ; mentions légales en attente de `site/config.json` |
| Import PDF, Word et texte ; export Word avec notes de bas de page | Codé |
| Export EPUB, couverture, traduction | À faire |
| Paiement Stripe | À faire : crédits ouverts à la main en attendant |

Le développement nécessite Node.js 22.18 ou plus récent. L'hébergement n'en a pas besoin.

```bash
npm install
```

```bash
npm run verifier
```

La seconde commande contrôle les types et lance les tests du moteur.

### API

Nécessite PHP 8.3 ou plus récent, Composer et MySQL 8.0, avec deux bases vides : `bookalvo` et `bookalvo_test`.

```bash
cd api && composer install && cp .env.example .env && php artisan key:generate
```

Renseignez ensuite `DB_PASSWORD` dans `api/.env`, et mettez `BOOKALVO_IA=simule`.

```bash
php artisan migrate
```

```bash
DB_PASSWORD=votre-mot-de-passe php artisan test
```

```bash
PHP_CLI_SERVER_WORKERS=8 php artisan serve --no-reload
```

### Application

```bash
npm install && npm run appli
```

`appli/` contient l'application en JavaScript, sans framework ni compilation. `appli/assembler.py` la copie dans `api/public/app`, avec le moteur (`src/`) et la charte : Laravel la sert à l'adresse <http://127.0.0.1:8000/app/>. Relancer `npm run appli` après chaque modification. Les fichiers vont dans un dossier au nom de leur version (`app/v/<version>/`) : une mise en ligne n'écrase aucun fichier en service, la page d'entrée `app/index.html` part en dernier, et la version précédente reste en place une mise en ligne de plus.

**Orthographe et grammaire.** Le bouton « Orthographe » de l'écran d'écriture fait vérifier le chapitre par LanguageTool (`config/bookalvo.php`, clé `correcteur`). Sans compte, le navigateur de l'auteur interroge le service public, limité à une vingtaine de demandes par minute et sans garantie : à remplacer par un compte Premium (`LANGUAGETOOL_UTILISATEUR`, `LANGUAGETOOL_CLE`) avant l'ouverture commerciale ; les demandes passent alors par le serveur, qui garde la clé. Rien n'est envoyé avant l'accord de l'auteur, et chaque correction se décide une à une. Sur option, désactivée par défaut et cochée dans la fenêtre du correcteur, les fautes sont soulignées pendant l'écriture : après une pause de la frappe, seuls les paragraphes modifiés repartent, au plus une demande toutes les quatre secondes ; un clic sur un mot souligné propose ses corrections.

**Voix embarquées.** `outils/voix.sh` récupère dans `api/public/voix` (environ 200 Mo, hors Git) les voix calculées dans le navigateur : Piper pour la lecture à voix haute quand la voix Google du navigateur manque, Kokoro pour le fichier audio d'un chapitre. Aucun texte n'est envoyé. La phonétisation repose sur espeak-ng (GPL-3.0) : sa licence et ses sources sont indiquées dans `/voix/LICENCES.txt`, servi avec les fichiers. Sans ces fichiers, l'application se rabat sur les voix de l'appareil.

**Voix en ligne.** Pour un livre payé, le fichier audio d'un chapitre peut aussi être produit par la voix de Mistral (`config/ia.php`, clé `voix`) : rapide, facturée au caractère, avec un budget audio propre au livre (8 € par défaut) et comptée dans le plafond mensuel du site. Le texte du chapitre est alors envoyé à Mistral, ce que les conditions de traitement annoncent. Chaque passage est un appel court, réservé puis soldé dans `appels_ia` (fonction `voix`) ; une production interrompue reprend sans refaire les passages obtenus. Le fichier sort en MP3 (encodé dans le navigateur par lamejs, LGPL-3.0, au fil de la production) ou en WAV, pour un chapitre ou pour le livre entier, MP3 seulement dans ce cas.

Les bibliothèques (Tiptap, docx, Mammoth, PDF.js) sont des fichiers prêts à servir dans `appli/bibliotheques/`. `npm run bibliotheques` les reconstruit, seulement pour changer de version.

Les parcours dans un vrai navigateur nécessitent Playwright et `BOOKALVO_IA=simule` :

```bash
npm run test:appli
npm run test:interface
npm run test:performance
```

L'application a d'abord été écrite en React, puis réécrite sans framework pour suivre le même modèle que le site public. La version React a été retirée le 23 décembre 2026 ; elle reste dans l'historique Git.

Mesures du 23 décembre 2026 sur un roman de 60 000 mots (20 chapitres), dans Chromium, sur la machine de développement :

| Mesure | Ancienne version React | Version actuelle |
|---|---|---|
| Poids transféré, livre ouvert | 1 160 Ko | 993 Ko |
| Réouverture du livre sur un chapitre | 130 à 170 ms | 160 à 220 ms |
| Import et enregistrement du roman | 3,8 s | 4,2 s |
| Changement de chapitre | 85 à 90 ms | 55 à 75 ms |
| Touche la plus lente pendant la frappe | 24 ms | 24 ms |
| Tâches de plus de 50 ms pendant la frappe | 0 | 0 |

### Brouillon gardé sur l'appareil

Tant que le serveur n'a pas tout reçu, les modifications en attente sont aussi écrites sur l'appareil (`appli/livre/brouillon.js`) : dans IndexedDB, et en doublon dans `localStorage` pour l'écriture immédiate à la fermeture de la page. À la réouverture du livre, elles sont reprises puis envoyées, et le brouillon est effacé dès que le serveur a tout. Si le livre a changé ailleurs entre-temps, l'auteur choisit de les reprendre ou de les abandonner. Un seul onglet à la fois tient le brouillon d'un livre (Web Locks). Limites : ouvrir un livre demande toujours une connexion, et le brouillon reste lisible sur l'appareil, déconnexion comprise, jusqu'à son envoi.

### Photos de la page d'accueil

Les originaux sont dans `site/photos/originaux/`. `python3 site/photos.py` (Pillow) en tire les variantes WebP de `site/statique/photos/` et `site/photos/photos.json` ; à relancer seulement quand une photo change. Dans une page, `{{photo:NOM|sizes|alt|classe}}` produit l'image avec `srcset`, dimensions et chargement différé. Une photo absente est signalée à la génération et n'est pas affichée.


### Parcours moteur, API et MySQL

Depuis la racine du projet :

```bash
npm run test:api
```

Ouvrir des crédits après un paiement vérifié (adresse, nombre, montant HT en centimes, référence unique) :

```bash
php artisan bookalvo:credits client@exemple.fr 10 99000 facture-001
```

### Assistance IA

Trois réglages de `BOOKALVO_IA` dans `api/.env` : `absent` (par défaut), `simule` (textes fictifs, aucun appel payant, refusé en production) et `anthropic`, qui exige `ANTHROPIC_API_KEY`. La clé reste sur le serveur.

Coûts réels des 30 derniers jours, par utilisateur, projet, chapitre, fonction ou modèle :

```bash
php artisan bookalvo:consommation --par=modele --jours=30
```

Comparatif des modèles, en simulation :

```bash
php artisan bookalvo:banc-essai
```

La même commande avec `--reel --budget=5` lance de **vrais appels payants**. Elle demande la clé si `.env` n'en contient pas (saisie masquée, non enregistrée), puis une confirmation, et refuse de partir si le coût maximal dépasse le budget. Avec `--sans-base`, ni MySQL ni `.env` ne sont nécessaires. Les 17 cas sont fictifs (`api/resources/banc-essai/cas.json`). Estimation du 23 décembre 2026 : environ 1,42 €, 4,52 € au maximum.

**Sommaire :** [1. Vision](#1-vision) · [2. Cible et périmètre](#2-cible-et-périmètre) · [3. Moteur de cohérence](#3-moteur-de-cohérence) · [4. Modèle de données](#4-modèle-de-données) · [5. Fonctionnalités](#5-fonctionnalités) · [6. Architecture](#6-architecture) · [7. Feuille de route](#7-feuille-de-route) · [8. Tests et recette](#8-tests-et-recette) · [9. Offres](#9-offres) · [10. Conformité](#10-conformité-et-confidentialité) · [11. Indicateurs](#11-indicateurs) · [12. Risques et hypothèses](#12-risques-et-hypothèses)

## Changements depuis la v0.2

- Le périmètre fonctionnel est conservé, fiction comprise, mais livré en quatre étapes.
- La traçabilité documentaire et la continuité narrative partagent un seul moteur.
- Les citations sont vérifiées par le code, plus seulement par l'IA.
- Les tests mesurent aussi les erreurs que l'outil n'a pas signalées.
- L'accès à un projet payé a une durée définie.
- Chaque étape a un budget d'heures, des dates et une condition de sortie.

---

## 1. Vision

### Promesse

**Écrire un livre entier qui reste cohérent, même quand l'auteur le modifie.**

- **Documentaire :** de vos documents à un livre sourcé, prêt à relire et à publier.
- **Fiction :** de votre synopsis à un roman cohérent, qui garde en mémoire personnages, intrigue et univers.

### Différenciation à démontrer

| Alternative | Ce qu'elle fait déjà | Ce que BookAlvo doit faire mieux |
|---|---|---|
| ChatGPT, Claude, Gemini | Rédiger et reformuler | Suivre un livre entier, avec des preuves conservées |
| NotebookLM | Répondre à partir de documents, avec citations | Produire un livre éditable dont les preuves survivent aux modifications |
| Sudowrite, Novelcrafter | Assister la fiction avec une bible narrative | Signaler ce qui est à revoir quand la bible ou le texte change |
| Générateurs de livres | Produire vite un livre bon marché | Rendre chaque affirmation vérifiable |

Cette différence est une hypothèse. Elle est testée dès la semaine 3.

### Principes

1. L'auteur décide. L'IA propose, l'auteur accepte ou refuse.
2. Rien n'est inventé en silence : ni source, ni page, ni citation, ni élément du récit.
3. Une incertitude est affichée, jamais masquée.
4. Aucun texte sauvegardé n'est perdu.
5. « Étayé » signifie « soutenu par le corpus », pas « vrai dans le monde ».

## 2. Cible et périmètre

### Cibles

| Priorité | Profil | Usage |
|---|---|---|
| 1 | Consultants, experts, formateurs disposant de documents | Guide, manuel, livre d'expertise |
| 2 | Agences de contenu et cabinets de conseil | Livres clients, achats répétés |
| 3 | Romanciers et auteurs indépendants | Roman, novella |

La vente vise les priorités 1 et 2 jusqu'à la livraison du mode fiction.

### Ouvrages pris en charge

| | Documentaire | Fiction |
|---|---|---|
| Longueur visée (à valider) | 5 000 à 20 000 mots | 15 000 à 60 000 mots |
| Point de départ | Documents et brief | Idée, synopsis ou manuscrit existant |
| Sources obligatoires | Oui, pour le parcours sourcé | Non |

Interface et ouvrages en français. Un auteur par projet, plusieurs projets par compte.

### Hors périmètre

OCR, transcription audio, recherche web automatique, collaboration en temps réel, cartes et généalogies, sagas interconnectées, illustrations générées, mise en page complexe, traduction, livre audio, impression, distribution, API, marque blanche, application mobile native.

---

## 3. Moteur de cohérence

C'est le cœur du produit. Les deux modes posent la même question : **ce passage est-il compatible avec une référence établie ?**

| Notion | Documentaire | Fiction |
|---|---|---|
| Référence | Extrait exact d'une source | Fiche, événement, règle de l'univers |
| Énoncé contrôlé | Affirmation factuelle | Fait du récit |
| Contexte | Population, date, unité, périmètre | Moment du récit, point de vue |
| Décision finale | Auteur | Auteur |

### Verdicts

| Verdict commun | Affichage documentaire | Affichage fiction |
|---|---|---|
| `compatible` | Étayé | Cohérent |
| `incertain` | Partiel ou ambigu | À confirmer |
| `sans_reference` | Non étayé | Nouvel élément |
| `contradictoire` | Contredit par une source | Contradiction potentielle |
| `non_applicable` | Opinion, transition, exemple | Description sans enjeu |

Un marqueur séparé, `a_reexaminer`, s'ajoute à tout verdict devenu périmé.

### Fonctionnement

1. **Repérer** les énoncés contrôlables dans chaque passage.
2. **Chercher** les références candidates du projet.
3. **Vérifier par le code** que chaque extrait cité existe dans la source.
4. **Comparer** : le code compare les faits structurés (valeur, population, moment). L'IA extrait ces faits et, plus tard, évalue les cas que le code ne sait pas comparer.
5. **Afficher** le verdict, la référence et l'explication.
6. **Enregistrer** la décision de l'auteur.
7. **Invalider** les verdicts concernés dès qu'un texte ou une référence change.

### Règles non négociables

- **R1. Citation exacte.** Un extrait introuvable dans la source est rejeté, quel que soit l'avis de l'IA. La comparaison tolère seulement les espaces, césures, ligatures et variantes d'apostrophes ou de guillemets.
- **R2. Localisation honnête.** Si la page est inconnue, l'interface l'indique.
- **R3. Invalidation.** Un verdict est lié à une version précise du passage et de la référence. Si l'une change, il passe à réexaminer.
- **R4. Pas de résolution silencieuse.** Une contradiction montre les deux éléments en cause.
- **R5. Pas d'ajout automatique.** Une proposition de l'IA n'entre dans la bible qu'après accord de l'auteur.
- **R6. Écart volontaire.** L'auteur peut accepter un écart avec un motif : narrateur non fiable, ellipse, évolution, choix éditorial.
- **R7. Contenu importé = données.** Une instruction présente dans un document n'est jamais exécutée.

### Deux cas de référence

**Documentaire.** La source indique « 62 % des 100 répondants ». Le texte affirme « 62 % des entreprises françaises ».
Attendu : `incertain` ou `sans_reference`, car la population a changé.

**Fiction.** La fiche indique que Léa a 32 ans en 2020. Une scène de 2020 lui donne 28 ans.
Attendu : `contradictoire`. La même phrase dans un flashback situé en 2016 doit être `compatible`.

**Le modèle de données est validé quand ces deux cas passent avec le même code de base.**

---

## 4. Modèle de données

Un énoncé et une référence portent des **faits** : sujet, attribut, valeur et contexte. C'est ce format commun qui permet de traiter « 62 % des répondants » et « Léa a 32 ans » avec le même moteur.

### Objets centraux

| Objet | Rôle | Champs essentiels |
|---|---|---|
| `Projet` | Un livre | `type` (documentaire, fiction), brief, état, propriétaire |
| `Passage` | Paragraphe à identifiant stable | `chapitre_id`, position, texte, version, moment du récit |
| `Reference` | Élément faisant autorité | type, contenu, version, statut, localisation, période de validité |
| `Enonce` | Affirmation ou fait à contrôler | `passage_id`, version du passage, début, fin, texte |
| `Lien` | Relation entre énoncé et référence | `enonce_id`, `reference_id`, relation, origine (IA, auteur) |
| `Verdict` | Résultat du contrôle | `enonce_id`, valeur, versions utilisées, périmé, décision et motif de l'auteur |

L'objet `Enonce` est nécessaire : une affirmation non étayée n'a aucun lien, mais doit rester visible.

### Objets de support

| Objet | Rôle |
|---|---|
| `Source` | Fichier importé, texte extrait, statut, métadonnées, publique ou interne |
| `Chapitre` | Titre, objectif, ordre, état, résumé |
| `VersionPassage`, `VersionReference` | Historique non modifiable |
| `Proposition` | Texte ou élément de bible suggéré par l'IA, en attente de décision |
| `Tache` | Génération, analyse ou export : état, progression, erreur, coût |
| `Export` | Fichier lié à une version précise du livre |
| `Credit` | Disponible, réservé, utilisé ou rétabli |

### Identité des passages

- Modifier un paragraphe conserve son identifiant et crée une version.
- Le diviser : la première partie garde l'identifiant, la seconde en reçoit un nouveau.
- En fusionner deux : le premier identifiant est conservé, l'autre est archivé.
- Le déplacer conserve son identifiant et ses liens.
- Après une division ou une fusion, les énoncés concernés sont à réexaminer.

### États

| Objet | Cycle |
|---|---|
| Projet | Brouillon → plan validé → rédaction → révision → prêt → exporté ; archivé possible |
| Source | Import → exploitable, partielle ou non exploitable → remplacée ou retirée |
| Chapitre | À rédiger → brouillon → en révision → validé |
| Élément de bible | Proposé → confirmé → modifié ou retiré |
| Export | En préparation → réussi, avec avertissements ou échec |
| Crédit | Disponible → réservé → utilisé, ou rétabli après incident |

---

## 5. Fonctionnalités

Les étapes **E1 à E4** renvoient à la [feuille de route](#7-feuille-de-route).

### F01. Compte et projets (E2, version locale en E1)

- Inscription, connexion, récupération d'accès.
- Créer, renommer, archiver et supprimer un projet.
- Choisir le mode à la création. Il est modifiable jusqu'à la première rédaction.
- Afficher la progression, les crédits et la prochaine action.

**Accepté si :** un compte n'accède jamais aux données d'un autre ; la suppression annonce ses conséquences.

### F02. Brief (E1 documentaire, E3 fiction)

- **Documentaire :** sujet, lecteur, objectif, angle, ton, longueur, limites.
- **Fiction :** genre, synopsis, point de vue, temps du récit, ambiance, éléments à éviter, longueur.
- Glossaire facultatif.

**Accepté si :** une information manquante provoque une question, pas une invention ; un changement tardif signale les chapitres concernés.

### F03. Sources (E1, compléments en E2)

- Import DOCX, PDF avec texte, TXT, Markdown et texte collé.
- Statut, aperçu, métadonnées connues, localisation des extraits.
- Marquage public ou interne.
- Remplacement et retrait d'une source.
- Confirmation des droits d'utilisation.

**Accepté si :** un PDF image est déclaré non exploitable ; retirer une source rend ses preuves à réexaminer ; une source interne n'apparaît jamais dans le livre sans accord.

### F04. Plan (E1 documentaire, E3 fiction)

- Proposer des chapitres avec objectif, longueur et références candidates.
- Signaler les lacunes documentaires ou les points narratifs à décider.
- Réordonner, ajouter, fusionner, supprimer, régénérer un chapitre.
- Valider explicitement le plan.

**Accepté si :** modifier le plan ne supprime aucun texte déjà écrit.

### F04 bis. Écran « Écrire » : aides à l'auteur (en place)

- **Plan du chapitre** affiché au-dessus du texte : objectif, résumé, avancement.
- **Menu d'actions**, par clic droit dans le texte ou par le bouton « Actions » (clavier, tactile). Ctrl ou Maj + clic droit garde le menu du navigateur et ses suggestions d'orthographe.
- **Mises en forme** : gras, italique, barré, surligné en jaune. L'export Word les conserve.
- **Notes de l'auteur** sur un passage : visibles dans l'éditeur seulement, jamais exportées ni envoyées à l'IA.
- **IA sur un paragraphe** : le développer, ou le résumer en une phrase. La proposition n'est appliquée qu'après accord, et l'ancienne version reste dans l'historique.
- **Roue Alvo**, dans le menu d'actions (pictogramme : rond noir, point vert) : réécrit la sélection selon deux axes continus, de -100 à +100. Horizontal : plus simple à gauche, plus soutenu à droite. Vertical : plus d'action en bas, plus d'émotion en haut. La distance au centre règle l'ampleur. Le point se glisse dans le disque ou se règle par deux curseurs. Un champ ajoute un mot ou une idée. Deux interrupteurs, actifs par défaut, transmettent à l'IA ce qui précède et ce qui suit, pour le raccord ; seule la sélection est réécrite. Demande `roue` dans `api/config/ia.php`.
- **Personnages**, en tête de la bible d'un roman : une fiche par personnage, à compléter au fil de l'écriture (prénom, nom, âge, lieu d'habitation, description physique, qualités, défauts, goûts, type de l'ennéagramme, notes de travail). Chaque fiche indique son avancement. Le type de l'ennéagramme affiche ce vers quoi le personnage dérive sous stress et ce qu'il révèle quand il va bien. Les fiches sont transmises à l'IA quand elle rédige ou propose un plan détaillé, sans les notes de travail. Elles ne servent pas aux contrôles de cohérence : ceux-ci reposent sur les « faits établis » de la bible.
- **Bloc-notes** du livre : passages copiés ou déplacés hors du texte, titrés librement, réinsérables au curseur. Jamais exportés ni envoyés à l'IA.

- **Plan détaillé du chapitre**, dans « Rédiger » : l'IA propose 3 à 7 sections, avec 2 ou 3 options chacune (demande `sections`, réglée dans `api/config/ia.php`). L'auteur choisit une option par section, puis rédige section par section.
  - Dans un roman, le choix ajoute ses éléments à la bible, confirmés puisque l'auteur les a choisis. Ces fiches n'ont pas de fait contrôlable tant que l'auteur ne les complète pas.
  - Changer de choix retire les fiches de l'ancien, sauf celles que l'auteur a retouchées ; ce qui s'appuyait sur une fiche retirée passe « à réexaminer ».
  - Dans un ouvrage documentaire, aucune fiche n'est créée : les références ne viennent que des sources.
  - Le texte accepté pour une section lui est rattaché et se range dans l'ordre des sections. Chaque section a une couleur, la même en fond du texte, dans la colonne « Chapitres » à gauche et dans « Rédiger » à droite. Un paragraphe sans rattachement suit la couleur de celui qui le précède.
  - Une section rédigée se replie et n'offre plus de bouton « Rédiger ». On peut insérer ou supprimer une section, et rattacher à la main un paragraphe à une section par le menu d'actions.
  - Mode concentration : le texte seul, plus large et plus gros, sans menu du livre, titre, barre de mise en forme ni couleur de section. Échap ou le bouton pour en sortir.
  - Mode sombre au choix de l'auteur (bouton dans la barre), gardé sur l'appareil. Le clair reste le mode d'origine de la charte.
  - Fenêtre flottante « Intensité » : bouton dans l'écran d'écriture ou Alt+I, y compris en concentration ; déplaçable, redimensionnable, fermée par la croix ou Échap. Sa place est gardée sur l'appareil.
  - Exports : Word, texte, EPUB 3 et PDF. L'EPUB est fabriqué dans le navigateur sans bibliothèque (`appli/livre/epub.js`) et validé avec EPUBCheck 5.1 ; le PDF est le livre mis en page (A5, poche ou A4) que l'auteur enregistre par l'impression du navigateur. Couverture, au choix : composée avec le titre et le nom d'auteur, image importée, ou illustration générée par l'IA ; la dernière choisie est gardée avec le livre. Cette dernière est un dessin vectoriel sans texte (demande `couverture`), contrôlé côté serveur et côté navigateur (`App\Ia\Illustration`), gardé avec le livre ; le titre est composé par-dessus.

Publication : l'auteur déclare dans « Exporter » son nom, ses ISBN, le dépôt légal, l'imprimeur, le prix, le texte de quatrième et le nombre de pages (colonne `edition` du livre). Ces déclarations donnent la page de mentions légales de l'EPUB et du PDF, et la couverture à plat pour l'imprimeur : quatrième, dos (pages × épaisseur du papier) et première, fonds perdus de 3 mm, code-barres EAN-13 de l'ISBN (`appli/livre/isbn.js`). BookAlvo ne vérifie ni l'ISBN auprès de l'AFNIL ni les obligations légales de l'auteur.

Images : gardées en base (table `images`, JPEG réduit dans le navigateur à 850 Ko au plus ; 40 images et 12 Mo par livre, réglables dans `config/bookalvo.php`). Une illustration se place dans le texte par « Actions > Insérer une illustration ici… » : c'est un paragraphe de style `image`, dont le texte est la légende ; elle est reprise dans les exports EPUB, PDF et Word. Une illustration retirée du texte est effacée de la base au plus tôt un jour après.
  - Roue Alvo : « Neutre » au centre et un style nommé sur chaque diagonale (Lyrique, Intime, Percutant, Épique). Clic droit sur une sélection : menu d'actions ; sans sélection : menu du navigateur, avec ses corrections d'orthographe. En concentration, une croix en haut à droite permet de sortir.
  - Bloc-notes : une note peut être liée à une section, à un paragraphe ou à une sélection, et citer un élément de la bible par « @nom » (personnage ou fiche). Les notes sont regroupées par section du chapitre ouvert ; les notes sans lien restent des notes libres.
  - Panneau « Intensité », éteint par défaut : action, émotion, rythme, style soutenu (registre et richesse du vocabulaire), complexité et description, paragraphe par paragraphe, en courbes lissées sur le chapitre ou en moyennes par section. L'estimation est calculée dans le navigateur, sans IA (`appli/livre/intensite.js`). Sous les graphiques, une petite roue Alvo situe le point médian du chapitre (registre, et émotion contre action) ; les diagonales portent les styles de la roue, un bouton de lecture, avec pause et arrêt, anime le point d'un paragraphe à l'autre en surlignant dans le texte le paragraphe en cours, la taille du halo suit l'écart type des paragraphes, et une remarque qualifie la régularité du style. Une jauge « Naturel du style », estimée sans IA sur des indices de surface puis évaluée par l'IA à la demande, donne la part du texte qui paraît écrite d'une voix naturelle plutôt qu'artificielle : une impression de lecture, pas une détection. Seule la note de l'IA est jointe, comme les conseils, aux demandes de rédaction des sections du chapitre. Sous les graphiques, des conseils de lecture sont tirés des mesures (passage dense, description qui dure, rythme uniforme, fin qui retombe), cinq au plus, avec un lien vers le passage. Ces conseils sont joints à chaque demande de rédaction d'une section du chapitre, pour que l'IA corrige la tendance au lieu de la prolonger. L'IA affine à la demande (type `intensite`) ; ses notes sont gardées dans le projet et ne valent que tant que le paragraphe n'a pas changé.

### F05. Rédaction assistée (E1 un chapitre, E2 livre complet, E3 fiction)

- Écrire à la main ou générer un chapitre.
- Reformuler, développer, raccourcir ou créer une transition sur une sélection.
- Reprendre une génération interrompue.
- Utiliser le brief, le plan, les références et les résumés validés.
- Présenter chaque réécriture comme une proposition.

**Accepté si :** une erreur de génération ne détruit rien ; une réécriture ne touche pas aux autres passages.

### F06. Traçabilité documentaire (E1, interface complète en E2, contradictions entre sources en E4)

- Afficher le verdict de chaque affirmation repérée.
- Ouvrir la preuve dans son contexte.
- Associer, remplacer, retirer ou valider une preuve.
- Signaler manuellement une affirmation oubliée par l'outil.
- Lister les affirmations à traiter.
- Montrer les sources qui se contredisent, sans calculer de moyenne.

**Accepté si :** les règles R1 à R4 sont respectées ; changer un chiffre annule la validation précédente.

### F07. Bible narrative et continuité (E3)

- Synopsis, personnages, lieux, règles et relations essentielles.
- Chronologie simple, distincte de l'ordre des chapitres.
- Résumé modifiable de chaque chapitre et intrigues ouvertes.
- Propositions d'ajout à la bible depuis le texte.
- Alertes sur noms, âges, lieux, événements, relations, règles, point de vue et temps du récit.

**Accepté si :** les flashbacks cohérents ne déclenchent pas d'alerte ; refuser une proposition ne modifie pas la bible ; un roman peut commencer sans document.

### F08. Éditeur (E2)

- Chapitres, sections, titres, gras, italique, listes, citations, notes.
- Panneau latéral : preuves ou bible, selon le mode.
- Sauvegarde automatique avec état visible.
- Annulation, recherche, compteur de mots.
- Restauration d'une version précédente.

**Accepté si :** fermer puis rouvrir retrouve le dernier état sauvegardé ; copier, couper et déplacer un paragraphe respectent les règles d'identité.

### F09. Contrôle éditorial (E4, liste simple dès E2)

- Vue unique des alertes, chapitres manquants et éléments à réexaminer.
- Répétitions, terminologie, dates et chiffres incohérents.
- Validation finale par l'auteur.

**Accepté si :** aucune alerte ne disparaît sans décision ; les compteurs ne sont jamais présentés comme un taux de vérité.

### F10. Exports (E1 Word, E2 EPUB, E3 roman, E4 compléments)

- Word structuré : titres, notes, table des matières.
- EPUB : contrôle de structure en ligne ; EPUBCheck sur les gabarits et livres de test (voir section 6).
- Gabarits documentaire et roman, couverture simple.
- Bibliographie, relevé des preuves et bible exportables séparément.

**Accepté si :** les EPUB de test passent EPUBCheck sans erreur bloquante et s'ouvrent dans deux lecteurs ; aucun contenu interne n'est inclus par défaut ; le brouillon Word reste toujours disponible.

### F11. Paiement et crédits (E2 simple, E4 automatisé)

- **E2 :** lien de paiement et activation manuelle.
- **E4 :** achat, solde, historique, justificatif et expiration automatisés.
- Crédit réservé au premier chapitre payant, après validation du plan.

**Accepté si :** un paiement réussi crée un seul droit ; une panne ne consomme aucun crédit ; un export ne consomme rien.

### F12. Confidentialité et assistance (E2)

- Explication claire du traitement des documents avant l'import.
- Export complet et suppression du compte ou d'un projet.
- Historique distinguant texte manuel, proposition IA et validation.
- Aucun accès du support au manuscrit sans autorisation.

**Accepté si :** un incident de paiement se traite sans ouvrir le livre.

---

## 6. Architecture

Contrainte retenue : **un hébergement web mutualisé OVH, avec PHP et MySQL**. Pas de serveur Node.js, pas de processus permanent, pas de Java.

Le moteur s'exécute donc **dans le navigateur**. Le site public est fait de pages statiques : il ne sollicite ni PHP ni MySQL. Le serveur PHP protège les accès, les données, les crédits et la clé d'IA.

```text
bookalvo.com/                  Site public : pages générées par Python
bookalvo.com/outils-gratuits/  Outils en JavaScript, sans compilation
bookalvo.com/app/              Application
bookalvo.com/api/              Serveur

Navigateur (fichiers statiques)
  Écrans en JavaScript sans framework + éditeur Tiptap
  Moteur BookAlvo
  Lecture DOCX et PDF, création Word et EPUB
        | HTTPS, JSON
        v
Hébergement mutualisé OVH
  API Laravel (PHP) ------> Fournisseur d'IA
        |          \------> Stripe
        |-- MySQL : livres, versions, verdicts, étapes, crédits
        `-- Tâche planifiée horaire : nettoyage et relances
```

### Répartition

| Besoin | Où | Choix |
|---|---|---|
| Site public et outils gratuits | Navigateur | HTML généré par Python, JavaScript sans compilation |
| Écrans et éditeur | Navigateur | JavaScript sans framework ni compilation, Tiptap |
| Cohérence, citations, verdicts | Navigateur | Moteur existant |
| Extraction DOCX et PDF | Navigateur | Mammoth, PDF.js |
| Export Word et EPUB | Navigateur | Bibliothèques JavaScript |
| Compte, droits, sauvegarde | Serveur | Laravel |
| Appels à l'IA et plafond de coût | Serveur | Laravel, clé jamais envoyée au navigateur |
| Paiement et crédits | Serveur | Stripe et notifications signées |

### Tables MySQL

| Domaine | Tables |
|---|---|
| Compte | `users`, `sessions`, `credits`, `paiements` |
| Livre | `projets`, `chapitres`, `passages`, `versions_passages` |
| Cohérence | `sources`, `references_livre`, `versions_references`, `enonces`, `verdicts`, `verdict_references`, `liens` |
| Travail | `generations`, `etapes_ia`, `appels_ia`, `operations` |

- InnoDB, clés étrangères, `utf8mb4`.
- Les faits structurés sont stockés en JSON.
- Chaque table de contenu porte `projet_id`. Des clés étrangères composées interdisent tout lien entre deux livres.
- Chaque livre a un numéro de révision. S'il ne correspond pas à celui en base, l'enregistrement est refusé (409) et l'auteur choisit.
- Un enregistrement est complet ou nul, et peut être renvoyé sans risque grâce à son `operationId`.

### Tâches longues

Un chapitre est généré par étapes courtes, une section à la fois :

1. Le serveur enregistre la liste des étapes et réserve le crédit.
2. Le navigateur demande l'exécution de l'étape suivante.
3. Le serveur appelle l'IA et enregistre le résultat **avant** de répondre.
4. Si l'onglet est fermé, la génération reprend à la première étape inachevée.

Chaque étape a un identifiant unique et un verrou avec délai, pour éviter une double exécution. Objectif : moins de 60 secondes par étape. La génération n'avance pas quand l'onglet est fermé.

### Règles de sécurité

- L'appartenance du projet est vérifiée à chaque requête.
- Un verdict calculé dans le navigateur reste une aide à l'auteur : il n'ouvre aucun droit et ne modifie aucun crédit.
- Les fichiers d'origine ne sont pas envoyés au serveur : seul leur texte extrait est enregistré, et il est effacé quand la source est retirée.
- Aucun contenu de livre dans les journaux techniques.

### Limites acceptées

- **EPUBCheck** nécessite Java. Il est lancé sur le poste de développement, sur les gabarits et les livres de test. En ligne, seuls des contrôles de structure sont effectués.
- **Tâches planifiées :** une exécution par heure au maximum, 60 minutes chacune.
- **Base et temps d'exécution :** à vérifier sur l'offre choisie avant l'achat.

### Mise en ligne sur OVH

À chaque envoi sur `main`, `.github/workflows/deploiement.yml` lance les tests, génère le site public, assemble l'application, installe les dépendances et publie le résultat dans la branche `deploiement`. **Ne jamais modifier `deploiement` à la main.**

Dans cette branche, `application/` contient Laravel. Le `.htaccess` de la racine renvoie toute adresse vers `application/public` : le reste n'est pas accessible.

Deux façons de porter cette branche sur le serveur. **En choisir une seule.**

#### A. Par GitHub Actions, avec les secrets du dépôt (recommandé)

Si les secrets ci-dessous existent, la même automatisation envoie le site par SFTP (`outils/deploiement/envoyer.py`) :

- seuls les fichiers changés partent ; ceux qui ont disparu sont retirés ; journaux, sessions et caches du serveur ne sont jamais touchés ;
- `application/.env` est écrit à partir des secrets ;
- le site met ensuite sa base à jour lui-même (`POST /api/entretien`, protégé par un jeton) : ni phpMyAdmin ni SSH.

Dans GitHub, **Settings > Secrets and variables > Actions** :

| Secret | Valeur |
|---|---|
| `OVH_FTP_HOTE` | Serveur FTP indiqué par OVH, onglet « FTP-SSH » |
| `OVH_FTP_UTILISATEUR` | Identifiant FTP |
| `OVH_FTP_MOT_DE_PASSE` | Mot de passe FTP |
| `DB_HOTE` | Serveur de la base, onglet « Bases de données » |
| `DB_NOM` | Nom de la base |
| `DB_UTILISATEUR` | Utilisateur de la base |
| `DB_MOT_DE_PASSE` | Mot de passe de la base |
| `SECRET_SITE` | 40 caractères au hasard ou plus, à garder aussi dans un gestionnaire de mots de passe. La clé de chiffrement du site et le jeton d'entretien en sont tirés : le changer déconnecte tous les comptes |

Facultatifs : les secrets `MAIL_HOTE`, `MAIL_UTILISATEUR`, `MAIL_MOT_DE_PASSE`, `MAIL_EXPEDITEUR` (e-mails de mot de passe oublié) et `CLE_ANTHROPIC` ; les variables `OVH_DOSSIER` (dossier du domaine, `www` par défaut), `OVH_PROTOCOLE` (`sftp` par défaut, `ftp` pour FTP chiffré), `DB_PORT` (`3306` par défaut ; `DB_HOTE` accepte aussi la forme `hote:port`), `SITE_URL` (`https://bookalvo.com` par défaut) et `BOOKALVO_IA` (`absent` par défaut).

**Mistral au choix :** créer le secret `CLE_MISTRAL`. Claude reste le fournisseur du site ; l'auteur d'un livre payé, ou qui dispose d'un crédit, peut alors choisir Mistral dans « Assistance IA ». Chaque appel est compté au tarif de son fournisseur (`config/ia.php`, profils `mistral_*`) et le plafond du livre reste en euros : un fournisseur moins cher permet donc plus de demandes. Les tarifs de Mistral inscrits datent de la mi-2025 et sont à vérifier. Avec Mistral, pas de cache ni de traitement différé. Aucun appel réel à Mistral n'a encore été fait.

**Crédits offerts :** faute de paiement en ligne et de SSH, le secret `CREDITS_OFFERTS`, de la forme `adresse:nombre:référence`, ouvre ces crédits au compte à la mise en ligne suivante. Une référence ne compte qu'une fois ; en changer en ouvre de nouveaux.

**Compte de test illimité :** le secret `COMPTES_ILLIMITES` contient une ou plusieurs adresses, séparées par des virgules. Tous les livres de ces comptes valent des livres payés, sans crédit ni date de fin. Les plafonds de dépense d'IA, par livre et par mois, s'appliquent toujours.

**Activer l'assistance IA en ligne :** créer le secret `CLE_ANTHROPIC` et la variable `BOOKALVO_IA` avec la valeur `anthropic`, puis relancer le déploiement. Deux plafonds s'appliquent, en micro-euros (1 000 000 = 1 €), réglables par les variables `PLAFOND_IA_MOIS` (tout le site par mois civil, 10 € par défaut en ligne) et `PLAFOND_IA_DECOUVERTE` (un livre de l'offre Découverte, 0,50 € par défaut en ligne). Le plafond mensuel compte les coûts réservés des appels en cours ; plusieurs appels strictement simultanés peuvent le dépasser d'au plus leur coût maximal. Fixer aussi une limite de dépense sur la clé dans la console Anthropic : elle protège même si ce code a un défaut.

Côté OVH : PHP 8.3 ou plus récent, une base MySQL 8.0, le certificat SSL actif pour le domaine. Pour relancer une mise en ligne sans changer le code (après avoir modifié un secret, par exemple) : onglet **Actions > Déploiement > Run workflow**.

Le journal de l'automatisation est public : il n'affiche ni hôte, ni identifiant, ni message brut du serveur. Le détail d'une erreur reste dans `application/storage/logs`, à lire par FTP.

#### B. Par l'association Git d'OVH

1. Choisir PHP 8.3 ou plus récent, créer une base MySQL 8.0 et activer le certificat SSL.
2. Importer `installation/base.sql` avec phpMyAdmin, une seule fois, dans la base vide.
3. Associer Git au dossier du site, vide : ce dépôt, branche `deploiement`. Ajouter l'URL de webhook dans GitHub.
4. Copier `installation/env.exemple` sous le nom `application/.env` par FTP, puis le compléter. En garder une copie hors du serveur.
5. Planifier `application/cron.php` toutes les heures, si l'offre le permet : il met la base à jour et fait le nettoyage.

Sans tâche planifiée, une nouvelle migration doit être importée à la main avant de publier.

### Quand changer d'hébergement

Passer à un VPS si l'un de ces cas se présente : générations qui doivent continuer onglet fermé, étapes souvent interrompues, base proche de sa limite, ou EPUBCheck exigé en ligne. Le moteur, l'interface et l'essentiel de l'API sont conservés.

### Modules

```text
src/             # Moteur en JavaScript typé (JSDoc), déjà codé
  moteur/        # Énoncés, liens, verdicts, invalidation
  documentaire/  # Sources, citations exactes
  fiction/       # Bible, moment du récit
tests/
appli/           # Application : écrans, éditeur, imports, export Word
site/            # Site public et outils gratuits, générés par Python
charte/          # Logos, couleurs et règles d'interface
api/             # Laravel et MySQL, assistance IA ; Stripe à ajouter
```

`moteur/` ne dépend ni des deux modes, ni de l'interface, ni de la base.

### Appels à l'IA

Modèles, tarifs, taux de change, plafonds et limites se règlent dans `api/config/ia.php`.

| Profil | Modèle par défaut | Fonctions |
|---|---|---|
| Économique | Claude Haiku 5.5 | Affirmations, citations, bible, résumés |
| Courant | Claude Sonnet 5.6 | Plan, vérification des sources, contradictions, correction, reformulation |
| Avancé | Claude Opus 5.6 | Rédaction, révision éditoriale |

- **Avant l'appel :** coût probable et maximal affichés, puis réservation du maximum. Si le budget restant ne suffit pas, l'appel ne part pas.
- **Après l'appel :** coût réel enregistré, réflexion facturée, cache et réessais compris. Un appel dont l'issue est inconnue compte pour son maximum.
- **Plafonds :** cible de 10 € et blocage à 15 € par projet, alerte à 80 %. Offre découverte : 1 €.
- **Seuil de Haiku :** l'entrée est découpée pour rester sous 100 000 tokens, au-delà desquels le tarif est cinq fois plus élevé.
- **Différé :** Batch API, à moitié prix, relevée à l'ouverture de l'écran ou par la tâche horaire.
- **Trois natures distinctes :** extraction, interprétation, rédaction. Aucune ne vaut validation : l'auteur confirme.
- **Citations :** un extrait introuvable dans la source, ou une référence inconnue, est écarté par le code.
- **Changer de fournisseur :** écrire une classe qui implémente `App\Ia\FournisseurIa`, puis la déclarer dans `Fournisseurs`.
- Un refus du modèle est signalé à l'auteur. Aucun autre modèle ne prend le relais automatiquement, car son coût n'aurait pas été annoncé.

## 7. Feuille de route

### Capacité

| Élément | Valeur |
|---|---|
| Temps total | 30 h par semaine |
| Développement | 24 h |
| Vente et entretiens | 6 h |
| Estimation de base | 640 h |
| Marge pour imprévus | 25 % |
| **Développement prévu** | **800 h** |

### Calendrier, avec un départ le 4 janvier 2027

| Étape | Base | Avec marge | Semaines | Dates |
|---|---:|---:|---|---|
| **E1. Moteur** | 120 h | 150 h | 1 à 7 | 4 janvier au 21 février |
| **E2. Livre documentaire, vendable** | 170 h | 213 h | 8 à 16 | 22 février au 25 avril |
| **E3. Fiction** | 170 h | 213 h | 17 à 25 | 26 avril au 27 juin |
| **E4. Version complète** | 180 h | 225 h | 26 à 35 | 28 juin au 5 septembre |

Ce calendrier ne prévoit aucune semaine de congé.

### E1. Moteur

| Travail | Heures |
|---|---:|
| Modèle de données et versions | 25 |
| Import et extraction | 22 |
| Brief et plan | 18 |
| Rédaction d'un chapitre | 15 |
| Énoncés, citations exactes, verdicts, invalidation | 30 |
| Export Word | 10 |
| **Total** | **120** |

- **Semaine 1 :** faire passer les deux cas de référence, sans interface.
- **Semaine 2 :** prototype d'environ 40 h, de l'import au chapitre sourcé.
- **Semaine 3 :** test avec 5 experts, face à ChatGPT et NotebookLM.

**Sortie :** 3 experts sur 5 préfèrent le chapitre de BookAlvo. Sinon, corriger la promesse ou la cible avant E2.

### E2. Livre documentaire

| Travail | Heures |
|---|---:|
| Compte et tableau de bord | 20 |
| Éditeur | 40 |
| Panneau de preuves et décisions | 25 |
| Rédaction du livre complet | 20 |
| Export EPUB | 25 |
| Paiement simple | 10 |
| Confidentialité, suppression, marquage IA | 15 |
| Tests de bout en bout | 15 |
| **Total** | **170** |

**Sortie :** ventes ouvertes, 5 précommandes ou achats, et 3 pilotes sur 5 terminent leur livre.

### E3. Fiction

| Travail | Heures |
|---|---:|
| Bible narrative | 35 |
| Continuité et temporalité | 45 |
| Chronologie simple | 15 |
| Résumés de chapitres | 15 |
| Brief, plan et rédaction | 20 |
| Export roman | 10 |
| Import d'un manuscrit | 10 |
| Recette | 20 |
| **Total** | **170** |

**Sortie :** 5 romanciers testent un texte réel et 3 jugent les alertes assez utiles pour continuer.

### E4. Version complète

| Travail | Heures |
|---|---:|
| Contradictions entre sources | 35 |
| Contrôle éditorial | 35 |
| Crédits, packs et facturation | 30 |
| Bibliographie et relevés | 20 |
| Gabarits et couverture | 15 |
| Accessibilité | 15 |
| Performance, sécurité et finitions | 30 |
| **Total** | **180** |

**Sortie :** recette complète réussie dans les deux modes.

### Règles de pilotage

1. Les 6 h de vente ne servent jamais à rattraper le code.
2. Un dépassement de plus de 25 % sur une étape impose de couper une fonction, pas de décaler en silence.
3. Un bug de perte de texte ou d'accès aux données passe avant tout.
4. Sans aucun achat quatre semaines après l'ouverture des ventes, revoir la cible, le prix et la promesse. Le projet peut continuer, mais ne compte plus comme source de revenus prévue.

---

## 8. Tests et recette

### Jeu de tests permanent

À relancer à chaque changement de modèle, de consigne ou d'extraction.

| Jeu | Contenu | Prêt pour |
|---|---|---|
| Documentaire | 100 affirmations annotées à la main, issues d'au moins 2 corpus | Fin E1 |
| Fiction | 30 incohérences et 15 écarts légitimes | Début E3 |
| Import | DOCX, PDF texte, PDF image, TXT, fichier endommagé | E1 |
| Édition | Division, fusion, déplacement, collage, annulation | E2 |

### Seuils visés

| Mesure | Cible |
|---|---|
| Extraits cités réellement présents dans la source | 100 %, garanti par R1 |
| Preuves pertinentes parmi les énoncés « étayés » | au moins 90 % |
| Affirmations factuelles non repérées | au plus 10 % |
| Incohérences narratives détectées | au moins 80 % |
| Écarts légitimes signalés à tort | au plus 20 % |

Ces seuils sont des objectifs de recette, pas des garanties. Afficher la taille de l'échantillon avec chaque résultat.

### Recette documentaire

- [ ] Importer cinq types de fichiers et rejeter clairement le PDF image.
- [ ] Obtenir un plan qui signale un chapitre mal documenté.
- [ ] Générer deux chapitres et ouvrir chaque preuve.
- [ ] Détecter le changement de population du cas « 62 % ».
- [ ] Modifier un chiffre et voir la preuve passer à réexaminer.
- [ ] Remplacer une source et retrouver tous les passages concernés.
- [ ] Refuser une réécriture et récupérer le texte précédent.
- [ ] Fermer, rouvrir et ne rien perdre.
- [ ] Exporter en Word et en EPUB sans contenu interne.
- [ ] Vérifier qu'un seul crédit a été utilisé.
- [ ] Supprimer le projet et ses fichiers.
- [ ] E4 : afficher deux sources contradictoires sans les fusionner.

### Recette fiction

- [ ] Créer un roman sans document.
- [ ] Saisir un personnage, un lieu, une règle et un événement.
- [ ] Importer un manuscrit existant.
- [ ] Écrire un chapitre et générer le suivant à partir de la bible.
- [ ] Détecter l'âge contradictoire de Léa et accepter son flashback.
- [ ] Accepter un écart volontaire avec son motif.
- [ ] Refuser puis accepter une proposition d'ajout à la bible.
- [ ] Modifier une fiche et voir les passages liés à réexaminer.
- [ ] Traiter un manuscrit de la longueur maximale annoncée.
- [ ] Exporter le roman sans bible ni alertes.

### Avant toute vente

- [ ] Aucun défaut connu sur l'accès, la sauvegarde, le paiement ou l'export.
- [ ] Restauration d'une sauvegarde de la base testée.
- [ ] Coût réel mesuré sur au moins trois livres complets.
- [ ] Limites, remboursement et confidentialité publiés.

---

## 9. Offres

Prix à tester, non validés.

| Offre | Prix HT | Contenu |
|---|---:|---|
| Découverte | 0 € | Brief, plan et extrait de chapitre |
| Projet | 149 € | Un livre, dans les limites annoncées |
| Pack professionnel | 990 € | 10 projets à démarrer sous 12 mois |
| Fiction | À définir en E3 | Projet, crédits ou abonnement |

- Accès au projet pendant **24 mois** après l'achat, puis export complet proposé avant fermeture.
- Volume d'IA inclus toujours affiché, jamais « illimité ».
- Tout supplément demande un accord préalable.
- Précommandes remboursées si l'étape E2 n'est pas livrée.

**Objectif de coût :** au plus 15 € de coûts techniques par projet documentaire. À mesurer en E1 puis en E2.

## 10. Conformité et confidentialité

À faire vérifier par un professionnel avant l'ouverture commerciale.

- [ ] **RGPD :** base légale, sous-traitants, durées de conservation, suppression, contrat de sous-traitance pour les clients professionnels.
- [ ] **Fournisseurs d'IA :** les conditions affichées à l'auteur (30 jours de conservation, pas d'entraînement sans accord) viennent des pages publiques d'Anthropic. À confirmer par contrat. Aucune résidence européenne des données n'est promise.
- [ ] **AI Act :** obligations possibles de BookAlvo en tant que fournisseur, dont le marquage des textes générés. Ne pas renvoyer toute la responsabilité à l'auteur.
- [ ] **Droits d'auteur :** droits sur les documents importés et longueur des citations.
- [ ] **Vente :** CGV, TVA, rétractation, remboursement.
- [ ] **Accessibilité :** service et EPUB, avec vérification des exemptions éventuelles.
- [ ] **Amazon KDP :** informer l'auteur qu'il doit déclarer les contenus générés par IA.

## 11. Indicateurs

| Indicateur | Mode | Définition |
|---|---|---|
| Activation | Documentaire | Une source exploitable et un plan validé |
| Activation | Fiction | Une bible minimale et un plan validé |
| Première valeur | Les deux | Première preuve ou alerte jugée utile |
| Achèvement | Les deux | Projets payés exportés / projets payés |
| Conversion | Les deux | Achats / utilisateurs ayant terminé la découverte |
| Réachat | Pack | Clients ayant racheté après un premier pack |
| Coût technique | Les deux | IA et conversion par projet terminé |
| Support | Les deux | Minutes par projet payé |
| **Revenu horaire** | **Global** | **Contribution nette / heures totales** |

Suivre aussi chaque semaine : heures de code, heures de vente, entretiens menés et ventes.

## 12. Risques et hypothèses

| Risque | Premier signal | Réponse |
|---|---|---|
| Différence jugée trop faible face à NotebookLM | Test de la semaine 3 | Recentrer sur le livre complet et la révision |
| Affirmations oubliées par l'outil | Plus de 10 % au test | Revoir le repérage, ajouter le signalement manuel |
| Trop d'alertes en fiction | Alertes ignorées en masse | Réduire aux noms, âges, lieux et événements |
| Coût IA trop élevé | Plus de 15 € par projet | Limiter l'analyse aux changements, changer de modèle |
| Retard | Dépassement de 25 % | Couper dans l'étape en cours |
| Code sans ventes | Moins de 6 h de vente par semaine | Suspendre les nouvelles fonctions |

**Hypothèses à valider :** prix, longueurs, coûts par livre, fréquence de réachat, intérêt des romanciers et estimations de développement.

---

## Première semaine

- [x] Créer les six objets centraux et leurs versions.
- [x] Écrire les tests des deux cas de référence.
- [x] Coder la vérification exacte des citations.
- [x] Faire passer les deux cas avec le même moteur.
- [ ] Réunir deux corpus réels et autorisés.
- [ ] Fixer cinq rendez-vous d'experts pour la semaine 3.
