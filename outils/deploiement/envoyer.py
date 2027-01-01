#!/usr/bin/env python3
"""Met en ligne chez OVH le site assemblé par preparer.sh, par SFTP ou FTP, sans SSH.

    python3 outils/deploiement/envoyer.py DOSSIER_DU_SITE

Lancé par GitHub Actions, avec les secrets du dépôt en variables d'environnement (voir le README).
- N'envoie que les fichiers changés depuis la dernière mise en ligne, et retire ceux qui ont disparu.
- Ne touche jamais aux fichiers créés par le serveur : journaux, sessions, caches.
- Écrit application/.env à partir des secrets, puis demande au site de mettre sa base à jour.
Python standard et lftp, sans autre dépendance.
"""
import base64, hashlib, hmac, json, os, re, shutil, subprocess, sys, tempfile, time, urllib.error, urllib.request
from pathlib import Path

MANIFESTE = '.manifeste-deploiement'
ENTREE = 'application/public/app/index.html'
# Le service worker part après la page d'entrée : il ne s'installe que si elle désigne déjà sa version.
SERVICE = 'application/public/app/sw.js'
VERSIONS = '/public/app/v/'
SURSIS = 'retire-a-la-prochaine-mise-en-ligne'
# Secret ou variable du dépôt -> ligne de application/.env. Les quatre premiers et SECRET_SITE sont obligatoires.
CORRESPONDANCES = {
    'DB_HOTE': 'DB_HOST', 'DB_NOM': 'DB_DATABASE', 'DB_UTILISATEUR': 'DB_USERNAME', 'DB_MOT_DE_PASSE': 'DB_PASSWORD',
    'DB_PORT': 'DB_PORT', 'SITE_URL': 'APP_URL',
    'MAIL_HOTE': 'MAIL_HOST', 'MAIL_UTILISATEUR': 'MAIL_USERNAME', 'MAIL_MOT_DE_PASSE': 'MAIL_PASSWORD', 'MAIL_EXPEDITEUR': 'MAIL_FROM_ADDRESS',
    'BOOKALVO_IA': 'BOOKALVO_IA', 'CLE_ANTHROPIC': 'ANTHROPIC_API_KEY', 'CLE_MISTRAL': 'MISTRAL_API_KEY',
    'CREDITS_OFFERTS': 'BOOKALVO_CREDITS_OFFERTS', 'COMPTES_ILLIMITES': 'BOOKALVO_COMPTES_ILLIMITES',
    'PLAFOND_IA_MOIS': 'BOOKALVO_PLAFOND_MOIS', 'PLAFOND_IA_DECOUVERTE': 'BOOKALVO_PLAFOND_DECOUVERTE',
}
OBLIGATOIRES = ('OVH_FTP_HOTE', 'OVH_FTP_UTILISATEUR', 'OVH_FTP_MOT_DE_PASSE', 'DB_HOTE', 'DB_NOM', 'DB_UTILISATEUR', 'DB_MOT_DE_PASSE', 'SECRET_SITE')


def env(nom: str, defaut: str = '') -> str:
    return os.environ.get(nom, '').strip() or defaut


def derive(usage: str) -> bytes:
    """Une clé par usage, tirée du seul secret du site : rien d'autre à créer ni à garder."""
    return hmac.new(env('SECRET_SITE').encode(), usage.encode(), hashlib.sha256).digest()


def valeur_env(valeur: str) -> str:
    """Écrit une valeur telle que Laravel la relira à l'identique."""
    if re.fullmatch(r'[\w.:/@+=-]*', valeur):
        return valeur
    if "'" not in valeur and '\n' not in valeur:
        return f"'{valeur}'"
    return '"' + valeur.replace('\\', '\\\\').replace('"', '\\"').replace('$', '\\$').replace('\n', '\\n') + '"'


def fichier_env(modele: str) -> str:
    valeurs = {cle: env(nom) for nom, cle in CORRESPONDANCES.items() if env(nom)}
    # Tolère une adresse collée telle quelle : « https://hote:port/ » devient l'hôte et son port.
    hote = re.sub(r'^\w+://|/.*$', '', valeurs['DB_HOST'])
    if re.search(r':\d+$', hote):
        hote, valeurs['DB_PORT'] = hote.rsplit(':', 1)
    valeurs['DB_HOST'] = hote
    valeurs['APP_KEY'] = 'base64:' + base64.b64encode(derive('cle-application')).decode()
    valeurs['BOOKALVO_JETON_ENTRETIEN'] = derive('entretien').hex()
    lignes = []
    for ligne in modele.splitlines():
        cle = ligne.split('=', 1)[0] if re.match(r'[A-Z_]+=', ligne) else None
        lignes.append(f'{cle}={valeur_env(valeurs.pop(cle))}' if cle in valeurs else ligne)
    lignes += [f'{cle}={valeur_env(v)}' for cle, v in valeurs.items()]
    return '\n'.join(l for l in lignes if not l.startswith('# À copier')) + '\n'


def lftp(commandes: list[str], echec_permis: bool = False) -> bool:
    protocole = env('OVH_PROTOCOLE', 'sftp')
    if protocole == 'file':  # essai local, sans serveur
        ouverture = ['open file://localhost/']
    else:
        ouverture = [f'open --env-password -u "{env("OVH_FTP_UTILISATEUR")}" {protocole}://{env("OVH_FTP_HOTE")}']
    script = '\n'.join([
        'set cmd:fail-exit yes', 'set net:max-retries 3', 'set net:timeout 30', 'set net:reconnect-interval-base 5',
        'set sftp:auto-confirm yes', 'set ftp:ssl-force yes', 'set ftp:ssl-protect-data yes', 'set xfer:clobber yes',
        *ouverture, *commandes]) + '\n'
    resultat = subprocess.run(['lftp', '-f', '/dev/stdin'], input=script, text=True, capture_output=True,
                              env=os.environ | {'LFTP_PASSWORD': env('OVH_FTP_MOT_DE_PASSE')})
    if resultat.returncode and not echec_permis:
        # Le journal de GitHub est public : pas de sortie brute, qui peut nommer l'hôte ou le compte.
        erreur = (resultat.stderr.strip().splitlines() or ['erreur inconnue'])[-1]
        for secret in (env('OVH_FTP_HOTE'), env('OVH_FTP_UTILISATEUR'), env('OVH_FTP_MOT_DE_PASSE')):
            erreur = erreur.replace(secret, '***') if secret else erreur
        sys.exit(f'Envoi interrompu : {erreur}\nVérifier OVH_FTP_HOTE, OVH_FTP_UTILISATEUR, OVH_FTP_MOT_DE_PASSE et la variable OVH_PROTOCOLE (sftp ou ftp).')
    return resultat.returncode == 0


def cite(chemin: str) -> str:
    return '"' + chemin.replace('\\', '\\\\').replace('"', '\\"') + '"'


def appeler(adresse: str, jeton: str | None = None) -> tuple[int, str]:
    requete = urllib.request.Request(adresse, method='POST' if jeton else 'GET', data=b'' if jeton else None,
                                     headers={'X-Jeton-Entretien': jeton} if jeton else {})
    try:
        with urllib.request.urlopen(requete, timeout=120) as reponse:
            return reponse.status, reponse.read(6000).decode('utf8', 'replace')
    except urllib.error.HTTPError as e:
        return e.code, e.read(2000).decode('utf8', 'replace')
    except (urllib.error.URLError, TimeoutError) as e:
        return 0, str(getattr(e, 'reason', e))


def propre(texte: str) -> str:
    """Un extrait de réponse, sans balises ni valeur confidentielle : le journal est public."""
    texte = re.sub(r'\s+', ' ', re.sub(r'<(script|style)\b.*?</\1>|<[^>]+>', ' ', texte, flags=re.S | re.I)).strip()
    for nom in (*OBLIGATOIRES, 'MAIL_UTILISATEUR', 'MAIL_MOT_DE_PASSE', 'CLE_ANTHROPIC', 'CLE_MISTRAL', 'CREDITS_OFFERTS', 'COMPTES_ILLIMITES'):
        if len(env(nom)) > 3:
            texte = texte.replace(env(nom), '***')
    return texte[:300]


ERREURS_BASE = {
    '1044': "l'utilisateur n'a pas accès à cette base : vérifier DB_NOM et DB_UTILISATEUR",
    '1045': 'identifiant ou mot de passe refusé : vérifier DB_UTILISATEUR et DB_MOT_DE_PASSE',
    '1049': "cette base n'existe pas : vérifier DB_NOM",
    '1142': "l'utilisateur de la base n'a pas le droit de créer des tables",
    '2002': 'le serveur de la base est injoignable : vérifier DB_HOTE (adresse du serveur indiquée dans l\'onglet « Bases de données », ni « localhost » ni l\'adresse de phpMyAdmin) et, pour une base Web Cloud Databases, son port',
    '2005': 'le serveur de la base est introuvable : vérifier DB_HOTE',
}


def diagnostic(url: str, code: int, texte: str) -> str:
    if code == 0:
        return f'Le site ne répond pas ({texte}) : domaine ou certificat SSL pas encore actif ?'
    lignes = []
    statique, _ = appeler(f'{url}/site/site.css')
    sante, corps_sante = appeler(f'{url}/up')
    lignes.append(f'- fichier statique : {statique} ; démarrage de Laravel (/up) : {sante}')
    if statique != 200:
        lignes.append('  Le serveur ne sert pas le dossier envoyé : le domaine pointe-t-il vers OVH_DOSSIER ? Un 500 ici désigne un .htaccess refusé.')
    m = re.match(r'echec (base (\d+)|\S+)( journal)?', texte)
    if m:
        lignes.append(f'- réponse du site : {m.group(0)}')
        if m.group(2):
            lignes.append('  ' + ERREURS_BASE.get(m.group(2), f'erreur MySQL {m.group(2)} pendant la création des tables'))
        if m.group(3):
            lignes.append("  application/storage/logs n'est pas accessible en écriture.")
    else:
        lignes.append(f'- réponse du site : {propre(texte) or "(vide)"}')
        if sante != 200:
            lignes.append(f'- réponse de /up : {propre(corps_sante) or "(vide)"}')
            lignes.append('  Laravel ne démarre pas : version de PHP (8.3 ou plus), ou dossier application/storage non accessible en écriture.')
    lignes.append('Détail complet dans application/storage/logs, par FTP.')
    return '\n'.join(lignes)


def main() -> None:
    if not env('OVH_FTP_HOTE'):
        print('Mise en ligne chez OVH non configurée : aucun secret OVH_FTP_HOTE. Rien n\'est envoyé.')
        return
    manquants = [nom for nom in OBLIGATOIRES if not env(nom)]
    if manquants:
        sys.exit('Secrets manquants dans le dépôt : ' + ', '.join(manquants))
    if env('BOOKALVO_IA', 'absent') not in ('absent', 'anthropic'):
        sys.exit('BOOKALVO_IA doit valoir « absent » ou « anthropic ».')
    if env('BOOKALVO_IA') == 'anthropic' and not env('CLE_ANTHROPIC'):
        sys.exit("BOOKALVO_IA vaut « anthropic » mais le secret CLE_ANTHROPIC est absent : l'IA resterait en panne.")
    for nom in ('PLAFOND_IA_MOIS', 'PLAFOND_IA_DECOUVERTE'):
        if env(nom) and not env(nom).isdigit():
            sys.exit(f'{nom} doit être un nombre entier de micro-euros (1 000 000 = 1 €).')
    if env('CREDITS_OFFERTS') and not re.fullmatch(r'[^:\s]+@[^:\s]+:\d{1,2}:[\w-]+', env('CREDITS_OFFERTS')):
        sys.exit('CREDITS_OFFERTS doit avoir la forme adresse:nombre:référence, par exemple auteur@exemple.fr:3:lot1.')
    print(f"Assistance IA : {env('BOOKALVO_IA', 'absent')}" + (', Mistral au choix pour les livres payés.' if env('CLE_MISTRAL') and env('BOOKALVO_IA') == 'anthropic' else '.'))
    if len(env('SECRET_SITE')) < 32:
        sys.exit('SECRET_SITE doit compter au moins 32 caractères.')
    jeton = derive('entretien').hex()
    print(f'::add-mask::{jeton}')

    site = Path(sys.argv[1]).resolve()
    dossier = env('OVH_DOSSIER', 'www').strip('/') if env('OVH_PROTOCOLE', 'sftp') != 'file' else env('OVH_DOSSIER')
    contenus = {f.relative_to(site).as_posix(): f.read_bytes() for f in sorted(site.rglob('*'))
                if f.is_file() and '.git' not in f.relative_to(site).parts}
    if 'application/public/index.php' not in contenus:
        sys.exit(f'{site} ne contient pas le site assemblé.')
    contenus['application/.env'] = fichier_env((site / 'installation' / 'env.exemple').read_text(encoding='utf8')).encode()
    nouveau = {nom: hashlib.sha256(octets).hexdigest() for nom, octets in contenus.items()}

    with tempfile.TemporaryDirectory() as travail:
        travail = Path(travail)
        ancien = {}
        lftp(['cls -1 .'])  # un accès refusé s'arrête ici, avec un message clair
        if lftp([f'get {cite(f"{dossier}/{MANIFESTE}")} -o {cite(str(travail / "ancien.json"))}'], echec_permis=True):
            try:
                ancien = json.loads((travail / 'ancien.json').read_text())
            except (OSError, ValueError):
                ancien = {}
        a_envoyer = [nom for nom, empreinte in nouveau.items() if ancien.get(nom) != empreinte]
        # Les fichiers de la version précédente de l'application restent une mise en ligne de plus :
        # une page déjà ouverte peut encore en charger un (export Word, import PDF).
        sursis = {nom: SURSIS for nom, empreinte in ancien.items() if nom not in nouveau and VERSIONS in nom and empreinte != SURSIS}
        a_retirer = [nom for nom in ancien if nom not in nouveau and nom not in sursis]
        print(f'{"Première mise en ligne" if not ancien else "Mise à jour"} : {len(a_envoyer)} fichier(s) à envoyer, {len(a_retirer)} à retirer, sur {len(nouveau)}.')

        envoi = travail / 'envoi'
        for nom in a_envoyer:
            cible = envoi / nom
            cible.parent.mkdir(parents=True, exist_ok=True)
            cible.write_bytes(contenus[nom])
        (travail / MANIFESTE).write_text(json.dumps(nouveau | sursis, sort_keys=True))
        commandes = [f'mkdir -p -f {cite(dossier)}']
        # La page d'entrée de l'application part après tous les autres fichiers : elle seule désigne la version en service.
        entree = envoi / ENTREE
        bascule = entree.exists()
        if bascule:
            entree.rename(travail / 'entree.html')
        service = envoi / SERVICE
        suit = service.exists()
        if suit:
            service.rename(travail / 'sw.js')
        if [n for n in a_envoyer if n not in (ENTREE, SERVICE)]:
            commandes.append(f'mirror -R --transfer-all --parallel=8 --no-perms {cite(str(envoi))} {cite(dossier)}')
        if bascule:
            commandes.append(f'put {cite(str(travail / "entree.html"))} -o {cite(f"{dossier}/{ENTREE}")}')
        if suit:
            commandes.append(f'put {cite(str(travail / "sw.js"))} -o {cite(f"{dossier}/{SERVICE}")}')
        commandes += [f'rm -f {" ".join(cite(f"{dossier}/{nom}") for nom in a_retirer[i:i + 50])}' for i in range(0, len(a_retirer), 50)]
        # Le manifeste part en dernier : une mise en ligne interrompue est reprise à la suivante.
        commandes.append(f'put {cite(str(travail / MANIFESTE))} -o {cite(f"{dossier}/{MANIFESTE}")}')
        lftp(commandes)
        shutil.rmtree(envoi, ignore_errors=True)
    print('Fichiers en place.')

    url = env('SITE_URL', 'https://bookalvo.com').rstrip('/')
    if env('OVH_PROTOCOLE', 'sftp') == 'file' and not env('SITE_URL'):
        return
    code, texte = appeler(f'{url}/api/entretien', jeton)
    if code != 200:
        sys.exit(f'Fichiers envoyés, mais mise à jour de la base en échec (réponse {code}).\n' + diagnostic(url, code, texte))
    print('Base à jour :', texte.strip())
    code, _ = appeler(f'{url}/up')
    if code != 200:
        sys.exit(f'Le site répond {code} à {url}/up après la mise en ligne.')
    # La page d'entrée en ligne doit être celle qui vient d'être assemblée. Chez l'hébergeur, son remplacement a déjà
    # été sans effet alors que l'envoi se terminait sans erreur : on le constate, et on la renvoie une fois.
    attendue = re.search(r'v/([0-9a-f]+)/', contenus[ENTREE].decode('utf8', 'replace'))

    def servie() -> str | None:
        _, page = appeler(f'{url}/app/')
        trouvee = re.search(r'v/([0-9a-f]+)/', page)
        return trouvee.group(1) if trouvee else None

    vue = servie()
    print(f"Page d'entrée : version assemblée {attendue.group(1) if attendue else 'inconnue'}, version servie {vue or 'illisible'}.")
    if attendue and vue != attendue.group(1):
        print("La page d'entrée en ligne désigne encore une ancienne version : elle est renvoyée.")
        with tempfile.TemporaryDirectory() as reprise:
            copie = Path(reprise) / 'entree.html'
            copie.write_bytes(contenus[ENTREE])
            cible = cite(f'{dossier}/{ENTREE}')
            lftp([f'rm -f {cible}', f'put {cite(str(copie))} -o {cible}'])
        for _ in range(6):
            time.sleep(5)
            vue = servie()
            if vue == attendue.group(1):
                break
        print(f"Après le second envoi : version servie {vue or 'illisible'}.")
        if vue != attendue.group(1):
            sys.exit("La page d'entrée de l'application n'a pas pu être remplacée : le site sert encore l'ancienne version.")
    # L'application : sa page d'entrée doit désigner un module qui existe bien sur le serveur.
    code, entree = appeler(f'{url}/app/')
    module = re.search(r'src="(v/[0-9a-f]+/appli/app\.js)"', entree)
    if code != 200 or not module:
        sys.exit(f"La page d'entrée de l'application est en défaut (réponse {code}).")
    code, corps = appeler(f'{url}/app/{module.group(1)}')
    if code != 200 or 'import' not in corps:
        sys.exit(f"Le module principal de l'application est introuvable (réponse {code}).")
    print("Application en service : page d'entrée et module principal vérifiés.")
    print(f'Site en ligne : {url}')


if __name__ == '__main__':
    main()
