#!/usr/bin/env python3
"""Prépare les photos du site : des variantes WebP aux largeurs réellement affichées, jamais agrandies.

    python3 site/photos.py

Lit site/photos/originaux/*.png, écrit site/statique/photos/NOM-LARGEUR.webp et site/photos/photos.json,
que le générateur du site utilise. Nécessite Pillow ; à relancer seulement quand une photo change.
"""
import json
from pathlib import Path
from PIL import Image

SITE = Path(__file__).resolve().parent
LARGEURS = (480, 800, 1200, 1600, 1920)

manifeste = {}
sortie = SITE / 'statique' / 'photos'
for ancien in sortie.glob('*.webp'):
    ancien.unlink()
for original in sorted((SITE / 'photos' / 'originaux').glob('*.png')):
    image = Image.open(original).convert('RGB')
    largeurs = sorted({min(l, image.width) for l in LARGEURS if l < image.width * 1.25})
    for largeur in largeurs:
        hauteur = round(image.height * largeur / image.width)
        image.resize((largeur, hauteur), Image.LANCZOS).save(sortie / f'{original.stem}-{largeur}.webp', 'WEBP', quality=78, method=6)
    manifeste[original.stem] = {'largeur': image.width, 'hauteur': image.height, 'variantes': largeurs}
    print(original.stem, largeurs)
(SITE / 'photos' / 'photos.json').write_text(json.dumps(manifeste, indent=1) + '\n')
