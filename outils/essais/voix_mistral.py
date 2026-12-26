"""Essai payant, lancé à la main : deux passages lus par la voix de Mistral, pour juger sa qualité et sa vitesse.

Coût : environ 300 caractères, soit moins d'un centime. La clé reste dans les secrets ; rien d'autre que des durées
et des noms de voix n'est écrit dans le journal, qui est public.
"""
import base64, json, os, sys, time, urllib.error, urllib.request

CLE = os.environ.get('CLE_MISTRAL', '')
SORTIE = sys.argv[1]
MODELE = os.environ.get('MODELE_VOIX') or 'voxtral-mini-tts-latest'
TEXTES = {
    'court': "La porte claqua. Léa bondit hors du lit, attrapa sa veste et courut vers l'escalier.",
    'long': "Le hall baignait dans une lumière grise. Sur les murs, le papier peint jauni gardait la trace pâle des cadres disparus, "
            "et une odeur de cire froide flottait encore entre les meubles couverts de draps.",
}


def appeler(chemin: str, corps: dict | None = None, version: str = 'v1') -> tuple[int, dict]:
    requete = urllib.request.Request(f'https://api.mistral.ai/{version}/{chemin}', method='POST' if corps else 'GET',
                                     data=json.dumps(corps).encode() if corps else None,
                                     headers={'Authorization': f'Bearer {CLE}', 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(requete, timeout=120) as reponse:
            return reponse.status, json.loads(reponse.read())
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read())
        except ValueError:
            return e.code, {}


if not CLE:
    sys.exit('Le secret CLE_MISTRAL est absent.')
os.makedirs(SORTIE, exist_ok=True)
# La liste des voix a changé d'adresse : la nouvelle d'abord, l'ancienne ensuite.
code, voix = appeler('audio/voices?type=preset&page_size=100', version='v2')
if code != 200:
    code, voix = appeler('audio/voices?type=preset')
liste = voix.get('items') or voix.get('data') or voix.get('voices') or voix.get('results') or (voix if isinstance(voix, list) else [])
decrites = [{c: v.get(c) for c in ('id', 'slug', 'name', 'languages', 'language', 'gender', 'locale') if v.get(c)} for v in liste if isinstance(v, dict)]
print(f'Voix proposées (réponse {code}) : {len(decrites)}')
for v in decrites:
    print(' ', json.dumps(v, ensure_ascii=False))
# Les voix « voice_… » demandent le modèle de troisième génération ; les voix « fr_… » l'ancien.
RECENT = os.environ.get('MODELE_RECENT') or 'voxtral-mini-tts-3-0'
ESSAIS = [('fr_marie_neutral', MODELE), ('voice_592', RECENT), ('voice_3141', RECENT), ('voice_3161', RECENT), ('voice_3159', RECENT)]
noms = {v.get('slug'): v.get('name') for v in decrites}
bilan = []
for voix_id, modele in ESSAIS:
    for nom, texte in TEXTES.items():
        debut = time.monotonic()
        code, r = appeler('audio/speech', {'model': modele, 'input': texte, 'voice_id': voix_id, 'response_format': 'wav'})
        duree = round(time.monotonic() - debut, 2)
        if code != 200 or 'audio_data' not in r:
            print(f'{voix_id} / {nom} : réponse {code}, {str(r.get("message") or r.get("detail") or r.get("type") or "")[:200]}')
            continue
        son = base64.b64decode(r['audio_data'])
        open(os.path.join(SORTIE, f'voix-mistral-{voix_id}-{nom}.wav'), 'wb').write(son)
        bilan.append({'voix': voix_id, 'prenom': noms.get(voix_id), 'modele': modele, 'passage': nom, 'caracteres': len(texte), 'secondes_de_calcul': duree, 'octets': len(son)})
        print(json.dumps(bilan[-1], ensure_ascii=False))
json.dump({'essais': bilan}, open(os.path.join(SORTIE, 'bilan.json'), 'w'), ensure_ascii=False, indent=1)
if not bilan:
    sys.exit('Aucun son produit.')
