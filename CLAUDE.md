# BookAlvo

- **Règles métier et parcours :** `README.md`.
- **Présentation :** toute tâche d'interface suit la charte, `charte/CLAUDE.md`. Les variables `--ba-*` de `charte/bookalvo.css` font référence ; aucune couleur brute dans `web/src/styles.css`.
- **Assistance IA :** modèles, tarifs, plafonds et limites se règlent dans `api/config/ia.php`, jamais dans le code. Aucun appel payant sans l'accord explicite du propriétaire du projet.

Vérifications : `npm run verifier` (moteur), `php artisan test` dans `api/`, `npm run build` dans `web/`, puis `npm run test:interface`.
