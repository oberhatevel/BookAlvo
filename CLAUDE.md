# BookAlvo

- **Règles métier et parcours :** `README.md`.
- **Présentation :** toute tâche d'interface suit la charte, `charte/CLAUDE.md`. Les variables `--ba-*` de `charte/bookalvo.css` font référence ; aucune couleur brute dans `web/src/styles.css` ni dans `site/statique/site.css`.
- **Site public :** pages dans `site/pages`, générées par `python3 site/generer.py` (Python standard, sans dépendance). Les outils gratuits sont en JavaScript sans compilation ; leurs calculs vivent dans `site/statique/outils/calculs.js`, testés par `tests/site.test.ts`. Ne jamais inventer l'identité de l'éditeur : elle se renseigne dans `site/config.json`.
- **Réécriture en cours :** `appli/` remplace peu à peu `web/` (React), écran par écran, en JavaScript avec types JSDoc contrôlés par `tsc`. Garder les mêmes libellés et classes CSS que l'écran React correspondant ; ne supprimer `web/` qu'une fois `tests/interface.e2e.cjs` réussi sur la nouvelle application.
- **Adresses :** `/` site public, `/app/` application, `/api/` serveur.
- **Assistance IA :** modèles, tarifs, plafonds et limites se règlent dans `api/config/ia.php`, jamais dans le code. Aucun appel payant sans l'accord explicite du propriétaire du projet.

Vérifications : `npm run verifier` (moteur et outils), `npm run site`, `php artisan test` dans `api/`, `npm run build` dans `web/`, puis `npm run test:interface` et `npm run test:site`.
