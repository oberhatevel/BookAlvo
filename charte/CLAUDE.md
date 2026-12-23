# BookAlvo · Charte graphique et consignes pour Claude

BookAlvo accompagne l’auteur du premier plan au livre terminé. L’interface donne la priorité au manuscrit, puis aux éléments qui permettent de le vérifier.

## Appliquer cette charte

Lis le README fonctionnel v0.2 s’il est fourni. Il régit les parcours et les règles métier. Cette charte régit leur présentation. Respecte les conventions du projet. Si un CLAUDE.md existe déjà, conserve-le et ajoute une référence vers cette charte. Ne remplace aucun fichier de configuration sans examiner son contenu.

Pour une tâche d’interface, identifie l’écran, son action principale et ses états. Réutilise les composants existants. Importe bookalvo.css une seule fois et pose la classe ba sur le conteneur racine. Les variables --ba-* font référence. tokens.json fournit les mêmes valeurs sans préfixe. Si seul ce document est fourni, reconstruis les variables ci-dessous. L’aperçu HTML illustre la composition. Ne reprends pas son code de démonstration ni son contenu fictif en production.

## Identité

Écrire **BookAlvo** dans le texte courant. Utiliser le mot-symbole en minuscules uniquement dans le logo. Signature française « De l’idée au livre. » et internationale « From idea to book. ». Réserver la signature aux supports de présentation.

Le symbole associe un livre ouvert et une page qui se tourne. Utiliser logo.svg sur fond blanc ou papier, inverse.svg sur encre et icone.svg pour l’onglet ou une navigation compacte. Largeur minimale du bloc complet 124 px. Sous ce seuil, utiliser l’icône seule à partir de 24 px dans l’interface. Garder un espace libre égal au quart de la hauteur. Préserver les proportions et les tracés. Ne pas ajouter de dégradé, ombre ou effet de relief. Donner le nom accessible BookAlvo au lien d’accueil une seule fois.

## Palette

Chaque clé s’emploie avec le préfixe --ba-. Réserver les couleurs brutes à la déclaration des variables et aux fichiers de marque.

| Clé | Valeur | Usage |
|---|---|---|
| ink | #151F31 | Texte et bandeau de marque |
| paper | #FAF9F5 | Fond de l’atelier |
| surface | #FFFFFF | Page, panneaux et champs |
| muted | #526073 | Métadonnées sur blanc ou papier |
| mint | #92EAC5 | Signature et détail sur encre uniquement |
| action | #006851 | Action principale avec texte blanc et liens soulignés |
| hover / pressed | #005140 / #003D31 | Survol et pression du bouton principal |
| soft | #E1F5EC | Sélection avec texte action |
| line / edge | #DADFD9 / #768277 | Séparateur décoratif / contour des contrôles sur blanc |
| warn / amber | #854B07 / #FFF0CF | Vérification demandée |
| danger / rose | #A42D39 / #FDEBED | Erreur ou absence de preuve |
| info / sky | #345694 / #EAF0FF | Réexamen et information |

Sur une page blanche, garder les paragraphes couleur encre. Souligner le seul passage actif avec un fond ambre et un filet pointillé. Associer chaque état à un libellé et à une icône. Ne jamais utiliser la menthe pour du texte sur blanc. Le bleu nuit sert à l’identité, la v1 conserve un atelier clair.

## Typographie et rythme

| Élément | Famille | Taille / interligne | Graisse |
|---|---|---|---|
| Titre marketing | Georgia, Liberation Serif, serif | 56/62 px, 36/41 mobile | 400 |
| Titre de chapitre | Même sérif | 32 à 48 px, interligne 1,12 | 400 |
| Manuscrit | Même sérif | 20/34 px, 18/31 mobile | 400 |
| Titre de panneau | system-ui, sans-serif | 18/26 px | 600 |
| Interface et boutons | system-ui, sans-serif | 16/24 px | 400 ou 600 |
| Repères et états | system-ui, sans-serif | 14/21 px | 500 ou 600 |

Exprimer les tailles de texte en rem. Limiter le manuscrit à 65ch, aligné au début de la ligne, sans justification forcée. Espacer les paragraphes de 1em. Respecter les italiques, guillemets, tirets de dialogue et espaces insécables de l’auteur. Ne pas appliquer la typographie de l’interface au fichier exporté.

Utiliser des espacements de 4, 8, 12, 16, 24, 32, 48 ou 64 px. Rayons de 4 px pour les états, 8 px pour les champs et 12 px pour les panneaux. Séparer par un filet de 1 px. Réserver les ombres aux éléments flottants. Icônes de trait 20 px, épaisseur 1,75 px. Préférer un extrait du produit à une illustration générique de l’IA.

## Composition des écrans

| Écran | Hiérarchie et action |
|---|---|
| Accueil | Titre « Votre prochain livre commence ici. ». Promesse commune, puis deux parcours : livres professionnels (accent `--ba-info` sur `--ba-sky`) et romans (accent `--ba-warn` sur `--ba-amber`). Montrer un passage et sa preuve pour chacun. Action « Créer mon livre ». |
| Connexion | Formulaire centré de 420 px maximum. Libellés persistants, récupération d’accès visible. |
| Projets | Titre, mode écrit en clair, dernière modification et étape. « Reprendre » sur le projet récent. « Créer un livre » en tête. |
| Brief | Choix explicite du mode, puis champs utiles à celui-ci. « Préparer le plan ». |
| Sources | Liste et aperçu côte à côte. Nom, état d’import, repère et métadonnées. « Ajouter une source ». |
| Bible narrative | Synopsis, fiches, lieux et chronologie simple. Séparer propositions et éléments confirmés. |
| Plan | Chapitres ordonnés et objectifs. Déplacement par boutons accessible au clavier. « Valider le plan ». |
| Éditeur | Plan, page, contexte. Barre sobre avec titre du projet, sauvegarde et « Relire ». |
| Contrôle | Liste filtrable, passage sélectionné et justification. « Voir le passage » conserve la position du lecteur. |
| Export | Version, aperçu, format, avertissements et résultat des contrôles. Bouton nommé selon le format. |
| Compte | Solde, historique, assistance. Isoler la suppression et demander confirmation. |

À partir de 1200 px, réserver 240 px au plan et 320 px au contexte. Centrer la page dans l’espace restant. De 760 à 1199 px, ouvrir le plan à la demande. Sous 760 px, afficher une colonne, marges de 16 px. Ouvrir plan et contexte dans des panneaux refermables. Restaurer la sélection, la position et le focus à la fermeture. Le mode concentration masque les deux panneaux. Ne jamais cacher une alerte sans laisser un accès à son détail.

## Deux modes, une seule identité

| Ton CSS | Documentaire | Fiction |
|---|---|---|
| ok | Étayé | Cohérent |
| warn | Partiel / ambigu | À confirmer ou contradiction potentielle |
| error | Non étayé | Réservé à une panne ou une saisie invalide |
| info | À réexaminer | À réexaminer |
| neutral | Non factuel / exemple | Écart accepté |

Documentaire — Présenter l’extrait exact, le nom de la source et le repère connu. Distinguer « Étayé » et « Validé par l’auteur ». Une modification invalide le contrôle concerné. Si la population d’une enquête change dans le texte, montrer la différence et proposer « Préciser le passage ».

Fiction — Afficher côte à côte le passage et la fiche concernée. Prévoir « Corriger », « Mettre à jour la fiche » et « Accepter cet écart ». Aucune citation obligatoire. Une proposition de personnage attend la confirmation de l’auteur. Exclure les annotations internes du roman exporté.

## Composants et rédaction

- Utiliser ba-copy pour la prose, ba-title pour le titre et ba-meta pour les repères. Employer ba-btn primary pour l’action principale, ba-btn pour les autres et ba-input pour les champs. Exemple de statut avec le sélecteur data-tone du kit.
  ~~~html
  <span class="ba-status" data-tone="info">↻ À réexaminer</span>
  ~~~
- Une seule action principale par zone de décision. Les boutons commencent par un verbe. Pour une suppression, nommer l’objet et expliquer la conséquence. Conserver un bouton d’annulation.
- État vide « Ajoutez un document pour retrouver les passages qui soutiennent votre texte. » Action « Ajouter un document ». En fiction, permettre d’écrire immédiatement.
- Sauvegarde « Enregistrement… », puis « Enregistré à 14 h 32 » après confirmation. En cas d’échec, conserver le texte et afficher « Enregistrement impossible. Réessayer ». Ne pas couvrir le paragraphe en cours.
- Assistance « Proposition de reformulation » avec aperçu, « Appliquer » et « Ignorer ». Préserver l’original jusqu’au choix de l’auteur. Signaler toute consommation de crédit avant confirmation.
- Export « EPUB créé avec avertissements » renvoie au détail. Réserver les déclarations de conformité aux contrôles réellement passés.
- Vouvoyer en français. Prévoir des libellés traduits 35 % plus longs. Utiliser les formats locaux pour dates et nombres. Les boutons peuvent revenir à la ligne.

## Recette avant livraison

1. Vérifier 320, 390, 768, 1024 et 1440 px, puis zoom à 200 %. Aucun défilement horizontal du manuscrit.
2. Tester clavier seul, focus visible de 3 px, fermeture par Échap, retour au déclencheur et noms accessibles. Cibles interactives de 44 px minimum dans les deux axes. Annoncer la sauvegarde dans une zone de statut discrète.
3. Viser 4,5:1 pour les textes et 3:1 pour les contours utiles. Désactiver les transitions non essentielles si la réduction des animations est demandée. Sinon, limiter les transitions à 150 ms.
4. Tester les deux modes avec titre long, référence manquante, modification après validation, sauvegarde en échec et export avec avertissements.
5. Rendre compte des fichiers modifiés, des vérifications effectuées et des limites restantes. Ne pas déclarer un test réussi sans l’avoir exécuté.
