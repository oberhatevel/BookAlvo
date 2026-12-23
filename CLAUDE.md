# BookAlvo

- **Règles métier et parcours :** `README.md`.
- **Présentation :** toute tâche d'interface suit la charte, `charte/CLAUDE.md`. Les variables `--ba-*` de `charte/bookalvo.css` font référence ; aucune couleur brute dans `appli/styles.css` ni dans `site/statique/site.css`.
- **Site public :** pages dans `site/pages`, générées par `python3 site/generer.py` (Python standard, sans dépendance). Les outils gratuits sont en JavaScript sans compilation ; leurs calculs vivent dans `site/statique/outils/calculs.js`, testés par `tests/site.test.ts`. Ne jamais inventer l'identité de l'éditeur : elle se renseigne dans `site/config.json`.
- **Application :** `appli/`, en JavaScript sans framework ni compilation, avec types JSDoc contrôlés par `tsc`. `npm run appli` l'assemble dans `api/public/app`. Les écrans se construisent avec `h`, `zone` et `ouvrirDialogue` de `appli/noyau/dom.js` ; pas de bibliothèque d'interface.
- **Adresses :** `/` site public, `/app/` application, `/api/` serveur.
- **Assistance IA :** modèles, tarifs, plafonds et limites se règlent dans `api/config/ia.php`, jamais dans le code. Aucun appel payant sans l'accord explicite du propriétaire du projet.

Vérifications : `npm run verifier` (moteur et outils), `npm run site`, `php artisan test` dans `api/`, `npm run appli`, puis `npm run test:interface` et `npm run test:site`.
