#!/usr/bin/env python3
"""Assemble l'application sans compilation : les fichiers sont copiés tels quels, dans un dossier au nom de leur version.

Une mise en ligne n'écrase donc jamais un fichier en service : la page d'entrée, envoyée en dernier, bascule d'un coup
vers la nouvelle version. Sans cela, un navigateur pouvait recevoir un mélange d'anciens et de nouveaux modules.

    python3 appli/assembler.py                       écrit dans api/public/app (adresse /app/)
    python3 appli/assembler.py --sortie D --base /x/ écrit ailleurs, pour une autre adresse

Le dossier v/<version>/ reproduit le dépôt (appli/, src/, charte/) : les imports relatifs restent valables.
"""
import argparse, hashlib, json, shutil
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent


def fichiers() -> dict[str, Path]:
    choisis = {}
    for dossier, motifs in (('appli', ('*.js', '*.css', '*.svg', '*.woff2')), ('src', ('*.js',))):
        for motif in motifs:
            for f in sorted((RACINE / dossier).rglob(motif)):
                choisis[f.relative_to(RACINE).as_posix()] = f
    for nom in ('bookalvo.css', 'logo.svg', 'inverse.svg', 'icone.svg'):
        choisis[f'charte/{nom}'] = RACINE / 'charte' / nom
    return choisis


def assembler(sortie: Path, base: str) -> None:
    sources = fichiers()
    empreinte = hashlib.sha256()
    for nom, f in sorted(sources.items()):
        empreinte.update(nom.encode() + b'\0' + f.read_bytes())
    v = empreinte.hexdigest()[:10]

    if sortie.exists():
        if not (sortie / '.appli-assemblee').exists() and any(sortie.iterdir()):
            raise SystemExit(f'Refus de vider {sortie}, qui ne vient pas de ce script.')
        shutil.rmtree(sortie)
    sortie.mkdir(parents=True)
    (sortie / '.appli-assemblee').write_text(v + '\n')
    for nom, f in sources.items():
        cible = sortie / 'v' / v / nom
        cible.parent.mkdir(parents=True, exist_ok=True)
        cible.write_bytes(f.read_bytes())
    page = (RACINE / 'appli' / 'index.html').read_text(encoding='utf8').replace('{{base}}', base).replace('{{v}}', v)
    (sortie / 'index.html').write_text(page, encoding='utf8')

    # Hors connexion et installation : icônes à adresse fixe, manifeste, et service worker qui garde cette version.
    icones = sorted((RACINE / 'appli' / 'icones').glob('*.png'))
    (sortie / 'icones').mkdir()
    for f in icones:
        (sortie / 'icones' / f.name).write_bytes(f.read_bytes())
    icone = lambda nom, taille, usage: {'src': f'icones/{nom}.png', 'sizes': f'{taille}x{taille}', 'type': 'image/png', 'purpose': usage}
    (sortie / 'manifest.webmanifest').write_text(json.dumps({
        'name': 'BookAlvo', 'short_name': 'BookAlvo', 'description': 'Écrire un livre, de l\'idée au manuscrit.', 'lang': 'fr',
        'id': base, 'start_url': base, 'scope': base, 'display': 'standalone', 'background_color': '#FAF9F5', 'theme_color': '#151F31',
        'icons': [icone('icone-192', 192, 'any'), icone('icone-512', 512, 'any'), icone('icone-masquable-512', 512, 'maskable')],
    }, ensure_ascii=False, indent=1) + '\n', encoding='utf8')
    gardes = [f'v/{v}/{nom}' for nom in sorted(sources)] + [f'icones/{f.name}' for f in icones]
    service = (RACINE / 'appli' / 'sw.gabarit').read_text(encoding='utf8')
    (sortie / 'sw.js').write_text(service.replace('{{base}}', base).replace('{{v}}', v).replace('{{fichiers}}', json.dumps(gardes)), encoding='utf8')
    print(f'Application assemblée : {len(sources) + 1} fichiers, version {v}, adresse {base}')


if __name__ == '__main__':
    arguments = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    arguments.add_argument('--sortie', type=Path, default=RACINE / 'api' / 'public' / 'app')
    arguments.add_argument('--base', default='/app/')
    options = arguments.parse_args()
    assembler(options.sortie.resolve(), options.base)
