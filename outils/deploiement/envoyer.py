#!/usr/bin/env python3
"""Met en ligne chez OVH le site assemblé par preparer.sh, par SFTP ou FTP, sans SSH.

    python3 outils/deploiement/envoyer.py DOSSIER_DU_SITE

Lancé par GitHub Actions, avec les secrets du dépôt en variables d'environnement (voir le README).
- N'envoie que les fichiers changés depuis la dernière mise en ligne, et retire ceux qui ont disparu.
- Ne touche jamais aux fichiers créés par le serveur : journaux, sessions, caches.
- Écrit application/.env à partir des secrets, puis demande au site de mettre sa base à jour.
Python standard et lftp, sans autre dépendance.
"""
import base64, hashlib, hmac, json, os, re, shutil, subprocess, sys, tempfile, urllib.error, urllib.request
from pathlib import Path

MANIFESTE = '.manifeste-deploiement'
# Secret ou variable du dépôt -> ligne de application/.env. Les quatre premiers et SECRET_SITE sont obligatoires.
CORRESPONDANCES = {
    'DB_HOTE': 'DB_HOST', 'DB_NOM': 'DB_DATABASE', 'DB_UTILISATEUR': 'DB_USERNAME', 'DB_MOT_DE_PASSE': 'DB_PASSWORD',
    'DB_PORT': 'DB_PORT', 'SITE_URL': 'APP_URL',
    'MAIL_HOTE': 'MAIL_HOST', 'MAIL_UTILISATEUR': 'MAIL_USERNAME', 'MAIL_MOT_DE_PASSE': 'MAIL_PASSWORD', 'MAIL_EXPEDITEUR': 'MAIL_FROM_ADDRESS',
    'BOOKALVO_IA': 'BOOKALVO_IA', 'CLE_ANTHROPIC': 'ANTHROPIC_API_KEY',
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
        ouverture = []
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
            return reponse.status, reponse.read(2000).decode('utf8', 'replace')
    except urllib.error.HTTPError as e:
        return e.code, ''
    except (urllib.error.URLError, TimeoutError) as e:
        return 0, str(getattr(e, 'reason', e))


def main() -> None:
    if not env('OVH_FTP_HOTE'):
        print('Mise en ligne chez OVH non configurée : aucun secret OVH_FTP_HOTE. Rien n\'est envoyé.')
        return
    manquants = [nom for nom in OBLIGATOIRES if not env(nom)]
    if manquants:
        sys.exit('Secrets manquants dans le dépôt : ' + ', '.join(manquants))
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
        a_retirer = [nom for nom in ancien if nom not in nouveau]
        print(f'{"Première mise en ligne" if not ancien else "Mise à jour"} : {len(a_envoyer)} fichier(s) à envoyer, {len(a_retirer)} à retirer, sur {len(nouveau)}.')

        envoi = travail / 'envoi'
        for nom in a_envoyer:
            cible = envoi / nom
            cible.parent.mkdir(parents=True, exist_ok=True)
            cible.write_bytes(contenus[nom])
        (travail / MANIFESTE).write_text(json.dumps(nouveau, sort_keys=True))
        commandes = [f'mkdir -p -f {cite(dossier)}']
        if a_envoyer:
            commandes.append(f'mirror -R --transfer-all --parallel=8 --no-perms {cite(str(envoi))} {cite(dossier)}')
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
        causes = {0: f'le site ne répond pas ({texte}) : domaine ou certificat SSL pas encore actif ?',
                  404: 'le site ne reconnaît pas la demande : le dossier du domaine pointe-t-il bien vers OVH_DOSSIER ?',
                  500: 'la base refuse la mise à jour : vérifier DB_HOTE, DB_NOM, DB_UTILISATEUR, DB_MOT_DE_PASSE et la version de PHP (8.3 ou plus). Détail dans application/storage/logs, par FTP.'}
        sys.exit(f'Fichiers envoyés, mais mise à jour de la base en échec (réponse {code}) : {causes.get(code, "voir application/storage/logs, par FTP.")}')
    print('Base à jour :', texte.strip())
    code, _ = appeler(f'{url}/up')
    if code != 200:
        sys.exit(f'Le site répond {code} à {url}/up après la mise en ligne.')
    print(f'Site en ligne : {url}')


if __name__ == '__main__':
    main()
