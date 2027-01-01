// Le livre ouvert : moteur, chapitres et sources, enregistrés automatiquement.
/** @import { Enonce, Source } from "../../src/index.js" */
/** @import { Bloc, Brouillon, Chapitre, EtatServeur, Lot, ResumeProjet, Sauvegarde, SourceLivre, TypeObjet } from "../types.d.ts" */
import { ModeDocumentaire, ModeFiction, Moteur } from "../../src/index.js";
import { api, ErreurApi } from "../api.js";
import { canonique } from "../editeur/reconcilier.js";
import { garder, lire, oublier, reserver } from "./brouillon.js";
import { cleLivre, garderCopie, lireCopie } from "./copies.js";
import { PARTIES, rangDePartie } from "./parties.js";
/** @import { Role } from "./parties.js" */

/** @typedef {Record<TypeObjet, Map<string, string>>} Photo */

const TYPES = /** @type {const} */ (["chapitres", "sources", "references", "passages", "enonces", "verdicts"]);

/** Limites d'un envoi : sous celles de l'API et de l'hébergement mutualisé. @type {Record<TypeObjet, number>} */
const OBJETS_MAX = { chapitres: 200, sources: 50, references: 900, passages: 900, enonces: 900, verdicts: 900 };
const CARACTERES_MAX = 1_500_000;
const DELAI = 3000;
/** Délai avant de garder les dernières frappes sur l'appareil. */
const DELAI_BROUILLON = 500;
/** Champs du livre qui peuvent attendre le réseau : le serveur les garde tels qu'ils sont envoyés. */
const CHAMPS_LOCAUX = new Set(["titre", "brief", "blocNotes", "personnages", "plansDetailles", "intensites", "interactions", "dictionnaire", "edition"]);

export class Livre {
  /** @type {Moteur} */
  moteur;
  documentaire = new ModeDocumentaire();
  /** @type {ResumeProjet} */
  projet;
  /** @type {Chapitre[]} */
  chapitres;
  /** @type {SourceLivre[]} */
  sources;
  /** @type {Sauvegarde} */
  sauvegarde = { etat: "enregistre" };
  /** Augmente à chaque changement : sert à rafraîchir les écrans. */
  version = 0;
  /** Augmente quand le texte change en dehors de l'éditeur. */
  versionTexte = 0;
  /** Augmente quand le livre lui-même change, pas quand seul l'état de l'enregistrement change. */
  contenu = 0;
  /** Augmente quand une demande d'IA vient de se terminer ou de partir. */
  versionIa = 0;
  /** Fourni par l'éditeur : transmet au moteur les dernières frappes. @type {() => void} */
  vider = () => {};
  /**
   * Remplace une partie d'un paragraphe dans l'éditeur ouvert, en gardant la mise en forme autour. Faux si le texte a changé.
   * @type {((passageId: string, debut: number, fin: number, avant: string, texte: string) => boolean) | undefined}
   */
  remplacer;
  /** Modifications retrouvées sur l'appareil à l'ouverture. @type {{ date: number, nombre: number } | undefined} */
  retrouve;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  #minuteurBrouillon;
  /** Rend le brouillon aux autres onglets. @type {(() => void) | undefined} */
  #liberer;
  /** Ouvert sans réseau, depuis la copie gardée sur l'appareil à cette date. @type {number | undefined} */
  depuisCopie;
  /** Champs du livre modifiés sans réseau, à envoyer. @type {NonNullable<Brouillon["projet"]> | undefined} */
  #champs;
  /** Le livre tel que le serveur le connaît, sans les champs en attente. @type {ResumeProjet} */
  #projetServeur;

  /** @type {Photo} */
  #photo;
  /** @type {number} */
  #revision;
  /** @type {Lot | undefined} */
  #lot;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  #minuteur;
  /** @type {Promise<void> | undefined} */
  #envoi;
  /** @type {Set<() => void>} */
  #abonnes = new Set();

  /** @type {Map<string, Promise<void>>} */
  static #fermetures = new Map();

  /** @param {string} id @returns {Promise<Livre>} */
  /**
   * @param {string} id
   * @param {(b: Brouillon) => Promise<boolean>} [reprendre] Appelé si le livre a changé ailleurs depuis le brouillon : vrai pour le reprendre quand même.
   * @returns {Promise<Livre>}
   */
  static async ouvrir(id, reprendre) {
    // Rouvrir aussitôt un livre quitté : on attend la fin de son enregistrement.
    await Livre.#fermetures.get(id);
    /** @type {EtatServeur} */
    let etat;
    /** @type {number | undefined} */
    let depuisCopie;
    try {
      etat = await api("GET", `projets/${id}`);
      void garderCopie(cleLivre(id), JSON.stringify(etat));
    } catch (e) {
      // Sans réseau : la copie gardée sur l'appareil, si ce livre y a déjà été chargé.
      if (!(e instanceof ErreurApi) || e.statut !== 0) throw e;
      /** @type {{ valeur: EtatServeur, date: number } | undefined} */
      const copie = await lireCopie(cleLivre(id));
      if (!copie) throw new ErreurApi(0, "Vous êtes hors connexion et ce livre n'a pas encore été chargé sur cet appareil. Il s'ouvrira au retour du réseau.");
      etat = copie.valeur;
      depuisCopie = copie.date;
    }
    // Un autre onglet ouvert sur ce livre garde la main sur son brouillon.
    const liberer = await reserver(id);
    const brouillon = liberer && (await lire(id));
    const nombre = brouillon ? [...Object.values(brouillon.objets), ...Object.values(brouillon.supprimes)].reduce((n, l) => n + l.length, 0) + Object.keys(brouillon.projet?.valeurs ?? {}).length : 0;
    const avec = (/** @type {Livre} */ livre) => {
      livre.#liberer = liberer;
      livre.depuisCopie = depuisCopie;
      return livre;
    };
    if (!brouillon || !nombre) return avec(new Livre(etat));
    const ajour = brouillon.revision === etat.projet.revision;
    if (!ajour && !(await reprendre?.(brouillon))) {
      await oublier(id);
      return avec(new Livre(etat));
    }
    // La photo reste celle du serveur : tout le brouillon part au prochain envoi.
    const photo = new Livre(structuredClone(etat)).#photo;
    const livre = new Livre(fusionner(etat, brouillon, ajour), photo);
    if (brouillon.projet && Object.keys(brouillon.projet.valeurs).length) {
      livre.#champs = brouillon.projet;
      livre.projet = /** @type {ResumeProjet} */ ({ ...livre.projet, ...structuredClone(brouillon.projet.valeurs) });
    }
    livre.retrouve = { date: brouillon.date, nombre };
    livre.change();
    return avec(livre);
  }

  /** @param {EtatServeur} etat @param {Photo} [photo] */
  constructor(etat, photo) {
    this.moteur = new Moteur({ documentaire: this.documentaire, fiction: new ModeFiction() });
    this.projet = etat.projet;
    this.#projetServeur = etat.projet;
    this.chapitres = etat.chapitres;
    this.sources = etat.sources;
    this.#revision = etat.projet.revision;
    for (const s of etat.sources) if (s.statut !== "retiree") this.documentaire.chargerSource(versMoteur(s));
    this.moteur.charger(etat.projet, etat);
    this.#photo = photo ?? this.#photographier();
  }

  get id() {
    return this.projet.id;
  }

  get fiction() {
    return this.projet.type === "fiction";
  }

  /** @param {() => void} f @returns {() => void} la fonction qui désabonne */
  abonner = (f) => {
    this.#abonnes.add(f);
    return () => void this.#abonnes.delete(f);
  };

  #prevenir() {
    this.version++;
    for (const f of [...this.#abonnes]) f();
  }

  /** À appeler après toute modification. */
  change() {
    this.contenu++;
    if (["enregistre", "refuse"].includes(this.sauvegarde.etat)) this.sauvegarde = { etat: "en_attente" };
    if (this.sauvegarde.etat === "en_attente") this.#planifier(DELAI);
    clearTimeout(this.#minuteurBrouillon);
    this.#minuteurBrouillon = setTimeout(() => this.garderBrouillon(), DELAI_BROUILLON);
    this.#prevenir();
  }

  /** Garde sur l'appareil ce que le serveur n'a pas encore reçu. À appeler aussi quand la page se cache ou se ferme. */
  garderBrouillon() {
    clearTimeout(this.#minuteurBrouillon);
    // Sans la main sur le brouillon, cet onglet écraserait celui de l'onglet qui l'a.
    if (!this.#liberer || !this.enAttente || this.sauvegarde.etat === "conflit") return;
    this.vider();
    const contenu = this.#contenu();
    /** @type {Brouillon} */
    const brouillon = { projetId: this.id, revision: this.#revision, date: Date.now(), objets: {}, supprimes: {}, ...(this.#champs && { projet: this.#champs }) };
    for (const type of TYPES) {
      const presents = new Set(contenu[type].map((o) => o.id));
      const changes = contenu[type].filter((o) => this.#photo[type].get(o.id) !== JSON.stringify(o));
      const disparus = [...this.#photo[type].keys()].filter((id) => !presents.has(id));
      if (changes.length) brouillon.objets[type] = changes;
      if (disparus.length) brouillon.supprimes[type] = disparus;
    }
    void garder(brouillon);
  }

  // --- Chapitres -----------------------------------------------------------

  /** @param {string} titre @param {string | null} [objectif] @returns {Chapitre} */
  ajouterChapitre(titre, objectif = null) {
    /** @type {Chapitre} */
    const chapitre = { id: crypto.randomUUID(), position: this.chapitres.length, titre, objectif, resume: null, etat: "a_rediger" };
    this.chapitres = [...this.chapitres, chapitre];
    this.change();
    return chapitre;
  }

  /** Ajoute une préface, un avant-propos, un prologue ou une conclusion, à sa place d'usage. @param {Role} role @returns {Chapitre} */
  ajouterPartie(role) {
    /** @type {Chapitre} */
    const partie = { id: crypto.randomUUID(), position: 0, titre: PARTIES[role].nom, objectif: null, resume: null, etat: "a_rediger", role };
    const ordre = [...this.chapitres];
    ordre.splice(rangDePartie(ordre, role), 0, partie);
    this.chapitres = ordre.map((c, position) => (c.position === position ? c : { ...c, position }));
    this.change();
    return partie;
  }

  /** @param {string} id @param {Partial<Omit<Chapitre, "id" | "position">>} champs */
  modifierChapitre(id, champs) {
    this.chapitres = this.chapitres.map((c) => (c.id === id ? { ...c, ...champs } : c));
    this.change();
  }

  /** @param {string} id @param {-1 | 1} sens */
  deplacerChapitre(id, sens) {
    const ordre = [...this.chapitres];
    const i = ordre.findIndex((c) => c.id === id);
    const [autre, courant] = [ordre[i + sens], ordre[i]];
    if (!autre || !courant) return;
    [ordre[i], ordre[i + sens]] = [autre, courant];
    this.chapitres = ordre.map((c, position) => ({ ...c, position }));
    this.change();
  }

  /** @param {string} id */
  chapitreVide(id) {
    return !this.moteur.etat(this.id).passages.some((p) => p.chapitreId === id);
  }

  /** @param {string} id */
  supprimerChapitre(id) {
    this.vider();
    const passages = this.moteur.etat(this.id).passages.filter((p) => p.chapitreId === id);
    if (passages.length) {
      // Le texte n'est pas détruit : ses paragraphes sont retirés, puis confiés au chapitre voisin, d'où ils se restaurent.
      const hote = this.chapitreHote(id);
      if (!hote) throw new Error("C'est le seul chapitre du livre : ajoutez-en un autre d'abord, pour que son texte reste récupérable.");
      for (const p of passages) if (!p.archive) this.moteur.archiverPassage(p.id);
      this.moteur.transfererArchives(this.id, id, hote.id);
      this.texteModifie();
    }
    this.chapitres = this.chapitres.filter((c) => c.id !== id).map((c, position) => ({ ...c, position }));
    this.change();
  }

  /** Le chapitre qui recueille les paragraphes d'un chapitre supprimé : le précédent, sinon le suivant. @param {string} id */
  chapitreHote(id) {
    const rang = this.chapitres.findIndex((c) => c.id === id);
    return this.chapitres[rang - 1] ?? this.chapitres[rang + 1];
  }

  /**
   * @param {string} chapitreId @param {Bloc[]} blocs @param {number} [position] rang du premier paragraphe ajouté ; à la fin sinon
   * @returns {string[]} les identifiants des paragraphes ajoutés
   */
  ajouterBlocs(chapitreId, blocs, position) {
    this.vider();
    /** @type {string[]} */
    const ids = [];
    for (const { texte, forme } of blocs) {
      const passage = this.moteur.ajouterPassage(this.id, chapitreId, texte);
      if (forme) this.moteur.mettreEnForme(passage.id, forme);
      if (position !== undefined) this.moteur.deplacerPassage(passage.id, chapitreId, position + ids.length);
      ids.push(passage.id);
    }
    if (this.chapitres.find((c) => c.id === chapitreId)?.etat === "a_rediger") this.modifierChapitre(chapitreId, { etat: "brouillon" });
    this.texteModifie();
    return ids;
  }

  /** Remplace le texte d'un paragraphe. L'ancienne version reste dans l'historique. @param {string} passageId @param {string} texte */
  reecrire(passageId, texte) {
    const style = this.moteur.passage(passageId).forme?.style;
    this.moteur.modifierPassage(passageId, { texte });
    // Le gras et l'italique portaient sur des positions de l'ancien texte.
    this.moteur.mettreEnForme(passageId, style && { style });
    this.texteModifie();
  }

  signalerIa() {
    this.versionIa++;
    this.contenu++;
    this.#prevenir();
  }

  /** Le texte a changé hors de l'éditeur, qui doit se recharger. */
  texteModifie() {
    this.versionTexte++;
    this.change();
  }

  /** @param {string} chapitreId */
  mots(chapitreId) {
    return this.moteur.passagesDuChapitre(this.id, chapitreId).reduce((n, p) => n + (p.texte.match(/[\p{L}\p{N}]\S*/gu)?.length ?? 0), 0);
  }

  // --- Sources -------------------------------------------------------------

  /** @param {string} nom @param {Pick<Source, "texte" | "pages">} contenu @returns {SourceLivre} */
  ajouterSource(nom, contenu) {
    /** @type {SourceLivre} */
    const source = { ...this.documentaire.ajouterSource(this.id, nom, contenu), statut: "exploitable", publique: false };
    this.sources = [...this.sources, source];
    this.change();
    return source;
  }

  /** @param {string} id @param {boolean} publique */
  rendrePublique(id, publique) {
    this.sources = this.sources.map((s) => (s.id === id ? { ...s, publique } : s));
    this.change();
  }

  /** @param {string} id */
  retirerSource(id) {
    this.documentaire.retirerSource(this.moteur, id);
    this.sources = this.sources.map((s) => (s.id === id ? { ...s, texte: "", statut: "retiree" } : s));
    this.change();
  }

  // --- Contrôle ------------------------------------------------------------

  /** @param {Enonce[]} enonces */
  async controler(enonces) {
    for (const e of enonces) if (!e.obsolete) await this.moteur.controler(e.id);
    this.change();
  }

  /** Reprend les contrôles périmés ou absents, sans toucher aux décisions encore valables. */
  async toutControler() {
    this.vider();
    await this.controler(this.moteur.enonces(this.id).filter((e) => {
      if (this.moteur.passage(e.passageId).archive) return false;
      const v = this.moteur.verdict(e.id);
      return !v || v.aReexaminer || !v.decision;
    }));
  }

  // --- Projet --------------------------------------------------------------

  /** @param {Record<string, unknown>} champs */
  async modifierProjet(champs) {
    const locaux = Object.keys(champs).every((c) => CHAMPS_LOCAUX.has(c));
    if (!this.#champs) {
      try {
        this.projet = this.#projetServeur = await api("PATCH", `projets/${this.id}`, champs);
        this.#copier();
        this.contenu++;
        this.#prevenir();
        return;
      } catch (e) {
        if (!(e instanceof ErreurApi) || e.statut !== 0 || !locaux) throw e;
      }
    } else if (!locaux) {
      throw new ErreurApi(0, "Cette action attend le retour de la connexion.");
    }
    // Sans réseau : la modification s'applique ici, et part avec le reste dès que le serveur répond.
    const attente = (this.#champs ??= { valeurs: {}, bases: {} });
    const projet = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (this.projet));
    for (const [champ, valeur] of Object.entries(structuredClone(champs))) {
      attente.bases[champ] ??= canonique(projet[champ]);
      attente.valeurs[champ] = valeur;
      projet[champ] = structuredClone(valeur);
    }
    this.change();
    this.garderBrouillon();
  }

  /** Envoie les champs du livre modifiés sans réseau, sauf si l'un d'eux a changé ailleurs entre-temps. */
  async #envoyerChamps() {
    const attente = this.#champs;
    if (!attente) return;
    /** @type {ResumeProjet[]} */
    const liste = await api("GET", "projets");
    const serveur = /** @type {Record<string, unknown> | undefined} */ (/** @type {unknown} */ (liste.find((p) => p.id === this.id)));
    if (!serveur || Object.keys(attente.valeurs).some((c) => canonique(serveur[c]) !== attente.bases[c] && canonique(serveur[c]) !== canonique(attente.valeurs[c]))) {
      throw new ErreurApi(409, "Le plan, la bible ou les notes de ce livre ont été modifiés ailleurs pendant que vous étiez hors connexion.", "conflit");
    }
    const envoyees = canonique(attente.valeurs);
    /** @type {ResumeProjet} */
    const projet = await api("PATCH", `projets/${this.id}`, attente.valeurs);
    this.#projetServeur = projet;
    // Une modification faite pendant l'envoi reste en attente, sur la base que le serveur vient de recevoir.
    if (canonique(attente.valeurs) === envoyees) {
      this.#champs = undefined;
      this.projet = projet;
    } else {
      const recu = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (projet));
      for (const c of Object.keys(attente.valeurs)) attente.bases[c] = canonique(recu[c]);
    }
    this.#copier();
  }

  /** Garde sur l'appareil le livre tel que le serveur le connaît : c'est lui qui s'ouvrira sans réseau. */
  #copier() {
    const contenu = this.#contenu();
    const parties = TYPES.map((type) => {
      const photo = this.#photo[type];
      const presents = new Set(contenu[type].map((o) => o.id));
      const jsons = [...contenu[type].flatMap((o) => photo.get(o.id) ?? []), ...[...photo].filter(([id]) => !presents.has(id)).map(([, json]) => json)];
      return `${JSON.stringify(type)}:[${jsons.join(",")}]`;
    });
    void garderCopie(cleLivre(this.id), `{"projet":${JSON.stringify({ ...this.#projetServeur, revision: this.#revision })},${parties.join(",")}}`);
  }

  // --- Enregistrement ------------------------------------------------------

  /** La révision du serveur que cet onglet connaît. */
  get revision() {
    return this.#revision;
  }

  get enAttente() {
    return this.sauvegarde.etat !== "enregistre";
  }

  /** @param {number} delai */
  #planifier(delai) {
    clearTimeout(this.#minuteur);
    this.#minuteur = setTimeout(() => void this.enregistrer().catch(() => {}), delai);
  }

  /** Enregistre tout ce qui attend. Échoue si le serveur n'a pas tout reçu. @returns {Promise<void>} */
  async enregistrer() {
    this.vider();
    this.#envoi ??= this.#envoyer().finally(() => (this.#envoi = undefined));
    await this.#envoi;
    // Une frappe a pu arriver pendant l'envoi.
    if (this.sauvegarde.etat === "en_attente") await this.enregistrer();
  }

  async #envoyer() {
    clearTimeout(this.#minuteur);
    if (this.sauvegarde.etat === "conflit") throw new Error(this.sauvegarde.message);
    let recu = false;
    try {
      if (this.#champs) {
        this.#etat({ etat: "en_cours" });
        await this.#envoyerChamps();
        recu = true;
      }
      while ((this.#lot ??= this.#preparer())) {
        this.#etat({ etat: "en_cours" });
        const lot = this.#lot;
        /** @type {{ revision: number }} */
        const { revision } = await api("POST", `projets/${this.id}/synchronisation`, lot.corps);
        this.#revision = revision;
        for (const [type, id, json] of lot.envoyes) this.#photo[type].set(id, json);
        for (const [type, id] of lot.supprimes) this.#photo[type].delete(id);
        this.#lot = undefined;
        this.#copier();
        recu = true;
      }
      // Le serveur a accepté un envoi fait sur cette base : la copie de l'appareil était donc à jour.
      if (recu) this.depuisCopie = undefined;
      this.#etat({ etat: this.#champs ? "en_attente" : "enregistre" });
    } catch (e) {
      const erreur = e instanceof ErreurApi ? e : new ErreurApi(-1, e instanceof Error ? e.message : String(e));
      if (erreur.passagere) {
        // Le même lot sera renvoyé avec le même identifiant : pas de doublon possible.
        this.#etat({ etat: "hors_ligne", message: erreur.message });
        this.#planifier(8000);
      } else if (erreur.statut === 401 || erreur.statut === 419) {
        this.#etat({ etat: "session", message: "Votre session a expiré." });
      } else {
        this.#lot = undefined;
        this.#etat({ etat: erreur.code === "conflit" ? "conflit" : "refuse", message: erreur.message });
      }
      throw erreur;
    }
  }

  /** @param {Sauvegarde} s */
  #etat(s) {
    this.sauvegarde = s;
    // Tout est sur le serveur : le brouillon n'a plus d'objet. Après un envoi partiel, il se remet à jour.
    if (s.etat === "enregistre") {
      clearTimeout(this.#minuteurBrouillon);
      if (this.#liberer) void oublier(this.id);
    } else if (s.etat !== "en_cours") {
      this.garderBrouillon();
    }
    this.#prevenir();
  }

  /** @returns {Record<TypeObjet, { id: string }[]>} */
  #contenu() {
    return { chapitres: this.chapitres, sources: this.sources, ...this.moteur.etat(this.id) };
  }

  /** @returns {Photo} */
  #photographier() {
    const contenu = this.#contenu();
    return /** @type {Photo} */ (Object.fromEntries(TYPES.map((t) => [t, new Map(contenu[t].map((o) => [o.id, JSON.stringify(o)]))])));
  }

  /** Différences avec le dernier état enregistré, dans l'ordre des dépendances. @returns {Lot | undefined} */
  #preparer() {
    const contenu = this.#contenu();
    /** @type {Record<string, unknown>} */
    const corps = { operationId: crypto.randomUUID(), revisionBase: this.#revision };
    /** @type {Lot} */
    const lot = { corps, envoyes: [], supprimes: [] };
    let taille = 0;
    let complet = true;

    for (const type of TYPES) {
      if (!complet) break;
      /** @type {unknown[]} */
      const objets = [];
      for (const objet of contenu[type]) {
        const json = JSON.stringify(objet);
        if (this.#photo[type].get(objet.id) === json) continue;
        if (objets.length >= OBJETS_MAX[type] || (taille && taille + json.length > CARACTERES_MAX)) {
          complet = false;
          break;
        }
        taille += json.length;
        objets.push(objet);
        lot.envoyes.push([type, objet.id, json]);
      }
      if (objets.length) corps[type] = objets;
    }
    if (complet) {
      const disparus = (/** @type {TypeObjet} */ type, /** @type {number} */ max) => {
        const presents = new Set(contenu[type].map((o) => o.id));
        const ids = [...this.#photo[type].keys()].filter((id) => !presents.has(id)).slice(0, max);
        for (const id of ids) lot.supprimes.push([type, id]);
        return ids;
      };
      const enonces = disparus("enonces", 900);
      const chapitres = disparus("chapitres", 200);
      if (enonces.length) corps["enoncesSupprimes"] = enonces;
      if (chapitres.length) corps["chapitresSupprimes"] = chapitres;
      // Supprimés par le serveur avec leur énoncé.
      if (enonces.length) disparus("verdicts", Infinity);
    }
    return lot.envoyes.length || lot.supprimes.length ? lot : undefined;
  }

  /** L'auteur renonce à ses modifications non envoyées. @returns {Promise<unknown>} */
  abandonnerBrouillon() {
    clearTimeout(this.#minuteurBrouillon);
    return oublier(this.id);
  }

  fermer() {
    // Avant tout : les dernières frappes ne sont peut-être pas encore dans le moteur.
    this.vider();
    clearTimeout(this.#minuteur);
    this.garderBrouillon();
    if (this.enAttente && this.sauvegarde.etat !== "conflit") {
      const fin = this.enregistrer().catch(() => {}).finally(() => {
        if (Livre.#fermetures.get(this.id) === fin) Livre.#fermetures.delete(this.id);
        this.#liberer?.();
      });
      Livre.#fermetures.set(this.id, fin);
    } else {
      this.#liberer?.();
    }
  }
}

/**
 * L'état du serveur, avec les modifications du brouillon par-dessus.
 * @param {EtatServeur} etat @param {Brouillon} brouillon @param {boolean} suppressions Faux si le livre a changé ailleurs : rien n'est alors retiré.
 * @returns {EtatServeur}
 */
function fusionner(etat, brouillon, suppressions) {
  /** @type {Record<string, unknown>} */
  const fusion = { ...etat };
  for (const type of TYPES) {
    const remplaces = new Map((brouillon.objets[type] ?? []).map((o) => [o.id, o]));
    const retires = new Set(suppressions ? brouillon.supprimes[type] : []);
    /** @type {{ id: string }[]} */
    const objets = etat[type] ?? [];
    const gardes = objets.filter((o) => !retires.has(o.id)).map((o) => {
      const nouveau = remplaces.get(o.id);
      remplaces.delete(o.id);
      return nouveau ?? o;
    });
    fusion[type] = [...gardes, ...remplaces.values()];
  }
  return /** @type {EtatServeur} */ (/** @type {unknown} */ (fusion));
}

/** @param {SourceLivre} s @returns {Source} */
function versMoteur(s) {
  return { id: s.id, projetId: s.projetId, nom: s.nom, texte: s.texte, ...(s.pages && { pages: s.pages }) };
}
