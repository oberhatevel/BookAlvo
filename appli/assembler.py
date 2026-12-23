#!/usr/bin/env python3
"""Assemble l'application sans compilation : les fichiers sont copiés tels quels, avec une empreinte de version.

    python3 appli/assembler.py                       écrit dans api/public/app2 (adresse /app2/)
    python3 appli/assembler.py --sortie D --base /x/ écrit ailleurs, pour une autre adresse

Le dossier de sortie reproduit le dépôt (appli/, src/, charte/) : les imports relatifs restent valables.
"""
import argparse, hashlib, re, shutil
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
    # Feuille de style partagée avec l'application précédente, le temps de la réécriture.
    choisis['styles.css'] = RACINE / 'web' / 'src' / 'styles.css'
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
        octets = f.read_bytes()
        if nom.endswith('.js') and not nom.startswith('appli/bibliotheques/'):
            # Un module importé change d'adresse avec la version : le navigateur peut tout garder en cache.
            octets = re.sub(rb'((?:from|import)\s*\(?\s*")(\.{1,2}/[^"?]+\.js)(")', rb'\1\2?v=' + v.encode() + rb'\3', octets)
        cible = sortie / nom
        cible.parent.mkdir(parents=True, exist_ok=True)
        cible.write_bytes(octets)
    page = (RACINE / 'appli' / 'index.html').read_text(encoding='utf8').replace('{{base}}', base).replace('{{v}}', v)
    (sortie / 'index.html').write_text(page, encoding='utf8')
    print(f'Application assemblée : {len(sources) + 1} fichiers, version {v}, adresse {base}')


if __name__ == '__main__':
    arguments = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    arguments.add_argument('--sortie', type=Path, default=RACINE / 'api' / 'public' / 'app2')
    arguments.add_argument('--base', default='/app2/')
    options = arguments.parse_args()
    assembler(options.sortie.resolve(), options.base)
