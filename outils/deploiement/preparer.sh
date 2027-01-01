#!/usr/bin/env bash
# Assemble le site prêt pour OVH dans le dossier indiqué, vide ou non.
# Utilise les fichiers suivis par Git, l'application déjà assemblée, le site public généré ici
# et, si DB_* est défini, une base vide.
set -euo pipefail
sortie=$(realpath -m "$1")
cd "$(dirname "$0")/../.."
[ -f api/public/app/index.html ] || { echo "Assembler d'abord l'application : npm run appli" >&2; exit 1; }

travail=$(mktemp -d)
trap 'rm -rf "$travail"' EXIT
mkdir "$travail/application" "$travail/installation"
git ls-files -z api | grep -zvE '^api/(tests/|phpunit\.xml|\.env|\.editorconfig|\.git(attributes|ignore)$|database/(factories|seeders)/)' \
  | tar --null -T - -c | tar -x -C "$travail/application" --strip-components=1
cp -r api/public/app "$travail/application/public/app"
rm -f "$travail/application/public/app/.appli-assemblee"
python3 site/generer.py --sortie "$travail/application/public"
rm "$travail/application/public/.site-genere.json"
composer install --working-dir="$travail/application" --no-dev --no-scripts --optimize-autoloader --no-interaction --quiet
# Un dossier .git imbriqué ferait échouer la publication.
find "$travail/application/vendor" -name .git -prune -exec rm -rf {} +

cp outils/deploiement/htaccess-racine "$travail/.htaccess"
cp outils/deploiement/htaccess-application "$travail/application/.htaccess"
printf '\n# Annule l'\''interdiction posée sur « application ».\nRequire all granted\n' >> "$travail/application/public/.htaccess"
cp outils/deploiement/gitignore "$travail/.gitignore"
cp outils/deploiement/env.exemple "$travail/installation/env.exemple"

if [ -n "${DB_DATABASE:-}" ]; then
  (cd "$travail/application" && APP_ENV=production DB_CONNECTION=mysql php artisan migrate --force --quiet)
  options=(-h "${DB_HOST:-127.0.0.1}" -P "${DB_PORT:-3306}" -u "$DB_USERNAME" --no-tablespaces --skip-comments --skip-add-drop-table --set-gtid-purged=OFF)
  { echo "-- Tables de BookAlvo. À importer une seule fois, dans une base vide."
    MYSQL_PWD="$DB_PASSWORD" mysqldump "${options[@]}" --no-data "$DB_DATABASE" | sed -E 's/ AUTO_INCREMENT=[0-9]+//'
    MYSQL_PWD="$DB_PASSWORD" mysqldump "${options[@]}" --no-create-info "$DB_DATABASE" migrations
  } > "$travail/installation/base.sql"
  rm -f "$travail"/application/bootstrap/cache/*.php "$travail"/application/storage/logs/*.log
fi

mkdir -p "$sortie"
# Comparaison par contenu : la page d'entrée de l'application garde la même taille d'une version à l'autre, et une copie
# faite dans la même seconde que l'extraction de la branche la laissait à l'ancienne version.
rsync -a --checksum --delete --exclude=/.git "$travail/" "$sortie/"
echo "Site assemblé : $(find "$sortie" -type f -not -path '*/.git/*' | wc -l) fichiers, $(du -sm --exclude=.git "$sortie" | cut -f1) Mo."
