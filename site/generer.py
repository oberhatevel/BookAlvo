#!/usr/bin/env python3
"""Génère le site public de BookAlvo : des pages statiques, sans dépendance.

    python3 site/generer.py                  écrit dans api/public
    python3 site/generer.py --sortie DOSSIER écrit ailleurs (mise en ligne)

Entrées : site/pages (une page par fichier, en-tête « clé: valeur » entre deux lignes ---),
site/gabarit.html, site/statique, charte/ et le vérificateur de citations du moteur (src/).
La génération échoue si une page est incomplète ou si un lien interne ne mène nulle part.
"""
import argparse, hashlib, html, json, re, shutil, sys
from html.parser import HTMLParser
from pathlib import Path

SITE = Path(__file__).resolve().parent
RACINE = SITE.parent
MANIFESTE = '.site-genere.json'
# Jamais écrits ni effacés par ce script : le serveur PHP et l'application compilée.
RESERVES = ('index.php', '.htaccess', 'favicon.ico', 'app', 'api')
# Adresses servies par l'application ou par Laravel, hors du site statique.
EXTERNES_AU_SITE = ('/app/',)


def lire_page(fichier: Path) -> dict:
    texte = fichier.read_text(encoding='utf8')
    m = re.match(r'---\n(.*?)\n---\n(.*)', texte, re.S)
    if not m:
        sys.exit(f'{fichier} : en-tête manquant.')
    page = {'contenu': m.group(2).strip(), 'fichier': fichier}
    for ligne in m.group(1).splitlines():
        if ligne.strip():
            cle, _, valeur = ligne.partition(':')
            page[cle.strip()] = valeur.strip()
    relatif = fichier.relative_to(SITE / 'pages').with_suffix('')
    if relatif.name == '404':
        page['adresse'], page['sortie'] = '/404.html', '404.html'
    else:
        dossier = '' if str(relatif) == 'index' else str(relatif.parent if relatif.name == 'index' else relatif).replace('\\', '/') + '/'
        page['adresse'], page['sortie'] = '/' + dossier, dossier + 'index.html'
    for cle in ('titre', 'description'):
        if not page.get(cle):
            sys.exit(f'{fichier} : « {cle} » manquant.')
    return page


def aplatir(donnees: dict, prefixe='') -> dict:
    plat = {}
    for cle, valeur in donnees.items():
        if isinstance(valeur, dict):
            plat.update(aplatir(valeur, f'{prefixe}{cle}.'))
        else:
            plat[prefixe + cle] = html.escape(str(valeur))
    return plat


def remplir(texte: str, valeurs: dict, origine) -> str:
    def valeur(m):
        if m.group(1) not in valeurs:
            sys.exit(f'{origine} : variable inconnue {{{{{m.group(1)}}}}}.')
        return valeurs[m.group(1)]
    return re.sub(r'\{\{\s*([\w.]+)\s*\}\}', valeur, texte)


def photos(texte: str, origine) -> str:
    """Remplace {{photo:NOM|sizes|alt|classe}} par une image aux variantes préparées par site/photos.py."""
    manifeste = json.loads((SITE / 'photos' / 'photos.json').read_text(encoding='utf8'))

    def image(m):
        nom, sizes, alt, classe = (m.group(1).split('|') + ['', '', ''])[:4]
        photo = manifeste.get(nom)
        variantes = [l for l in (photo or {}).get('variantes', []) if (SITE / 'statique' / 'photos' / f'{nom}-{l}.webp').is_file()]
        if not variantes:
            # Pas d'image cassée : la page reste lisible sans la photo.
            print(f'Photo manquante : {nom} ({origine.name}).', file=sys.stderr)
            return ''
        srcset = ', '.join(f'/site/photos/{nom}-{l}.webp {l}w' for l in variantes)
        defaut = min(variantes, key=lambda l: abs(l - 800))
        return (f'<img class="{("photo " + classe).strip()}" src="/site/photos/{nom}-{defaut}.webp" srcset="{srcset}" sizes="{html.escape(sizes)}" '
                f'width="{photo["largeur"]}" height="{photo["hauteur"]}" alt="{html.escape(alt)}" loading="lazy" decoding="async">')
    return re.sub(r'\{\{photo:([^}]+)\}\}', image, texte)


def carte(page: dict) -> str:
    return (f'<li class="carte"><h3><a href="{page["adresse"]}">{html.escape(page["nom"])}</a></h3>'
            f'<p>{html.escape(page["resume"])}</p></li>')


class Controle(HTMLParser):
    """Relève les liens, les ancres et les titres d'une page produite."""
    def __init__(self):
        super().__init__()
        self.liens, self.ancres, self.h1, self.images_sans_alt = [], set(), 0, 0

    def handle_starttag(self, balise, attributs):
        a = dict(attributs)
        if 'id' in a: self.ancres.add(a['id'])
        if balise == 'h1': self.h1 += 1
        if balise == 'img' and 'alt' not in a: self.images_sans_alt += 1
        for cle in ('href', 'src'):
            if a.get(cle): self.liens.append(a[cle])
        self.liens += [variante.split()[0] for variante in a.get('srcset', '').split(',') if variante.strip()]


def generer(sortie: Path) -> None:
    config = json.loads((SITE / 'config.json').read_text(encoding='utf8'))
    gabarit = (SITE / 'gabarit.html').read_text(encoding='utf8')
    legal = bool(config['editeur']['nom'].strip() and config['contact'].strip())

    # --- Fichiers statiques, dont l'adresse porte l'empreinte de l'ensemble ---
    statiques = {f'site/{f.relative_to(SITE / "statique").as_posix()}': f for f in sorted((SITE / 'statique').rglob('*')) if f.is_file()}
    for nom in ('bookalvo.css', 'logo.svg', 'inverse.svg', 'icone.svg'):
        statiques[f'site/{nom}'] = RACINE / 'charte' / nom
    statiques['site/moteur/citation.js'] = RACINE / 'src' / 'documentaire' / 'citation.js'
    # Calculs partagés avec l'application : une seule source, copiée à côté des outils.
    for nom in ('intensite.js', 'isbn.js', 'enneagramme.js'):
        statiques[f'site/moteur/{nom}'] = RACINE / 'appli' / 'livre' / nom
    empreinte = hashlib.sha256()
    for nom, fichier in sorted(statiques.items()):
        empreinte.update(nom.encode() + b'\0' + fichier.read_bytes())
    v = empreinte.hexdigest()[:10]

    fichiers: dict[str, bytes] = {}
    for nom, fichier in statiques.items():
        octets = fichier.read_bytes()
        if nom.endswith('.js'):
            # Le moteur est copié à côté des outils : son adresse change entre les sources et le site.
            octets = octets.replace(b'"../../../src/documentaire/citation.js"', b'"../moteur/citation.js"')
            octets = octets.replace(b'"../../../appli/livre/', b'"../moteur/')
            # Les modules importés suivent la même empreinte que la page qui les charge.
            octets = re.sub(rb'(from\s+")(\.{1,2}/[^"?]+\.js)(")', rb'\1\2?v=' + v.encode() + rb'\3', octets)
        fichiers[nom] = octets

    # --- Pages ---
    pages = [lire_page(f) for f in sorted((SITE / 'pages').rglob('*.html'))]
    pages = [p for p in pages if legal or p.get('condition') != 'editeur']
    outils = sorted((p for p in pages if p.get('type') == 'outil'), key=lambda p: int(p.get('ordre', 99)))
    valeurs = aplatir(config) | {'v': v}
    valeurs['outils'] = '<ul class="cartes">' + ''.join(carte(p) for p in outils) + '</ul>'
    valeurs['outils_accueil'] = '<ul class="cartes">' + ''.join(carte(p) for p in outils[:3]) + '</ul>'
    valeurs['liens_legaux'] = ('<li><a href="/mentions-legales/">Mentions légales</a></li>'
                               '<li><a href="/confidentialite/">Confidentialité</a></li>') if legal else ''

    for page in pages:
        contenu = remplir(photos(page['contenu'], page['fichier']), valeurs, page['fichier'])
        if page.get('type') == 'outil':
            autres = ''.join(carte(p) for p in outils if p is not page)
            contenu = (f'<div class="largeur section">\n<nav class="fil" aria-label="Fil d\'Ariane"><a href="/outils-gratuits/">Outils gratuits</a>'
                       f' <span aria-hidden="true">›</span> <span>{html.escape(page["nom"])}</span></nav>\n{contenu}\n</div>\n'
                       f'<section class="largeur section" aria-labelledby="autres-outils"><h2 id="autres-outils">Autres outils gratuits</h2>'
                       f'<ul class="cartes">{autres}</ul></section>\n' + valeurs_appel())
        titre = page['titre'] if page['adresse'] == '/' else f'{page["titre"]} | BookAlvo'
        donnees = ''
        if page['adresse'] == '/':
            donnees = {'@context': 'https://schema.org', '@type': 'WebSite', 'name': 'BookAlvo', 'url': config['url'] + '/', 'inLanguage': 'fr'}
        elif page.get('type') == 'outil':
            donnees = {'@context': 'https://schema.org', '@type': 'WebApplication', 'name': page['nom'], 'url': config['url'] + page['adresse'],
                       'description': page['description'], 'applicationCategory': 'UtilitiesApplication', 'operatingSystem': 'Tout navigateur récent',
                       'inLanguage': 'fr', 'offers': {'@type': 'Offer', 'price': '0', 'priceCurrency': 'EUR'}}
        scripts = ''.join(f'<script type="module" src="/site/{s.strip()}?v={v}"></script>\n' for s in page.get('script', '').split(',') if s.strip())
        indexable = page.get('indexer', 'oui') == 'oui'
        document = remplir(gabarit, valeurs | {
            'titre': html.escape(titre), 'description': html.escape(page['description']),
            'canonique': config['url'] + page['adresse'],
            'robots': '' if indexable else '<meta name="robots" content="noindex">\n',
            'scripts': scripts,
            'donnees': f'<script type="application/ld+json">{json.dumps(donnees, ensure_ascii=False).replace("</", "<\\/")}</script>\n' if donnees else '',
            'contenu': contenu,
        }, 'gabarit.html')
        # Lien de navigation de la rubrique courante.
        rubrique = '/' + page['adresse'].strip('/').split('/')[0] + '/'
        document = document.replace(f'<a href="{rubrique}">', f'<a href="{rubrique}" aria-current="page">', 1) if rubrique != '//' else document
        page['indexable'] = indexable
        fichiers[page['sortie']] = document.encode('utf8')

    indexables = [p for p in pages if p['indexable'] and p['adresse'] != '/404.html']
    fichiers['sitemap.xml'] = ('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
                               + ''.join(f'  <url><loc>{config["url"]}{p["adresse"]}</loc></url>\n' for p in indexables) + '</urlset>\n').encode()
    fichiers['robots.txt'] = (f'# Site public ouvert aux moteurs de recherche ; l\'application et l\'API ne sont pas à indexer.\n'
                              f'User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /app/\n\nSitemap: {config["url"]}/sitemap.xml\n').encode()

    controler(pages, fichiers)
    ecrire(sortie, fichiers)
    print(f'Site généré : {len(pages)} pages, {len(fichiers)} fichiers, version {v}.')
    if not legal:
        print('À compléter : « contact » et « editeur » dans site/config.json. Sans eux, les mentions légales et la page '
              'de confidentialité ne sont pas publiées.', file=sys.stderr)


def valeurs_appel() -> str:
    return ('<section class="appel"><div class="largeur"><h2>Un livre entier, et chaque affirmation reliée à sa source</h2>'
            '<p>BookAlvo réunit le plan, l\'écriture, vos sources et les contrôles dans un même atelier.</p>'
            '<p class="actions"><a class="ba-btn primary" href="/app/">Créer mon livre</a></p></div></section>')


def controler(pages: list, fichiers: dict) -> None:
    erreurs = []
    for cle in ('titre', 'description', 'adresse'):
        vus = {}
        for p in pages:
            if p[cle] in vus: erreurs.append(f'{p["fichier"].name} et {vus[p[cle]]} : même {cle}.')
            vus[p[cle]] = p['fichier'].name
    analyses = {}
    for p in pages:
        c = Controle(); c.feed(fichiers[p['sortie']].decode('utf8')); analyses[p['adresse']] = c
        nom = p['fichier'].relative_to(SITE / 'pages')
        if c.h1 != 1: erreurs.append(f'{nom} : {c.h1} titres h1 (un seul attendu).')
        if c.images_sans_alt: erreurs.append(f'{nom} : image sans attribut alt.')
        if p['indexable'] and p['adresse'] != '/404.html':
            if len(p['titre']) > 65: erreurs.append(f'{nom} : titre de {len(p["titre"])} caractères (65 au plus).')
            if not 70 <= len(p['description']) <= 160: erreurs.append(f'{nom} : description de {len(p["description"])} caractères (70 à 160).')
    for adresse, c in analyses.items():
        for lien in c.liens:
            if lien.startswith(('https://', 'mailto:')) or lien.startswith(EXTERNES_AU_SITE):
                continue
            if lien.startswith('#'):
                if lien[1:] not in c.ancres: erreurs.append(f'{adresse} : ancre {lien} absente.')
                continue
            if not lien.startswith('/'):
                erreurs.append(f'{adresse} : lien relatif « {lien} » (écrire l\'adresse depuis la racine).')
                continue
            chemin, _, ancre = lien.partition('#')
            chemin = chemin.split('?')[0]
            cible = chemin.lstrip('/') + ('index.html' if chemin.endswith('/') else '')
            if cible not in fichiers: erreurs.append(f'{adresse} : lien cassé vers {lien}.')
            elif ancre and ancre not in analyses.get(chemin, Controle()).ancres: erreurs.append(f'{adresse} : ancre absente dans {lien}.')
    if erreurs:
        sys.exit('Site non généré :\n- ' + '\n- '.join(erreurs))


def ecrire(sortie: Path, fichiers: dict) -> None:
    for nom in fichiers:
        if nom.split('/')[0] in RESERVES: sys.exit(f'Refus d\'écrire {nom} : nom réservé au serveur.')
    sortie.mkdir(parents=True, exist_ok=True)
    manifeste = sortie / MANIFESTE
    anciens = json.loads(manifeste.read_text()) if manifeste.exists() else []
    for nom in fichiers:
        if (sortie / nom).exists() and nom not in anciens and (sortie / nom).read_bytes() != fichiers[nom]:
            sys.exit(f'Refus d\'écraser {sortie / nom}, qui ne vient pas de ce script.')
    for nom in set(anciens) - set(fichiers):
        if nom.split('/')[0] not in RESERVES: (sortie / nom).unlink(missing_ok=True)
    for nom, octets in fichiers.items():
        cible = sortie / nom
        cible.parent.mkdir(parents=True, exist_ok=True)
        if not cible.exists() or cible.read_bytes() != octets: cible.write_bytes(octets)
    for dossier in sorted({(sortie / n).parent for n in anciens}, key=lambda d: -len(d.parts)):
        if dossier != sortie and dossier.is_dir() and not any(dossier.iterdir()): dossier.rmdir()
    manifeste.write_text(json.dumps(sorted(fichiers), indent=0) + '\n')


if __name__ == '__main__':
    arguments = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    arguments.add_argument('--sortie', type=Path, default=RACINE / 'api' / 'public')
    generer(arguments.parse_args().sortie.resolve())
