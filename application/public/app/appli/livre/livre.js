// Le livre ouvert : moteur, chapitres et sources, enregistrés automatiquement.
/** @import { Enonce, Source } from "../../src/index.js?v=a54e930d63" */
/** @import { Bloc, Chapitre, EtatServeur, Lot, ResumeProjet, Sauvegarde, SourceLivre, TypeObjet } from "../types.d.ts" */
import { ModeDocumentaire, ModeFiction, Moteur } from "../../src/index.js?v=a54e930d63";
import { api, ErreurApi } from "../api.js?v=a54e930d63";

/** @typedef {Record<TypeObjet, Map<string, string>>} Photo */

const TYPES = /** @type {const} */ (["chapitres", "sources", "references", "passages", "enonces", "verdicts"]);

/** Limites d'un envoi : sous celles de l'API et de l'hébergement mutualisé. @type {Record<TypeObjet, number>} */
const OBJETS_MAX = { chapitres: 200, sources: 50, references: 900, passages: 900, enonces: 900, verdicts: 900 };
const CARACTERES_MAX = 1_500_000;
const DELAI = 3000;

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
  static async ouvrir(id) {
    // Rouvrir aussitôt un livre quitté : on attend la fin de son enregistrement.
    await Livre.#fermetures.get(id);
    return new Livre(await api("GET", `projets/${id}`));
  }

  /** @param {EtatServeur} etat */
  constructor(etat) {
    this.moteur = new Moteur({ documentaire: this.documentaire, fiction: new ModeFiction() });
    this.projet = etat.projet;
    this.chapitres = etat.chapitres;
    this.sources = etat.sources;
    this.#revision = etat.projet.revision;
    for (const s of etat.sources) if (s.statut !== "retiree") this.documentaire.chargerSource(versMoteur(s));
    this.moteur.charger(etat.projet, etat);
    this.#photo = this.#photographier();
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
    this.#prevenir();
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
    this.chapitres = this.chapitres.filter((c) => c.id !== id).map((c, position) => ({ ...c, position }));
    this.change();
  }

  /** @param {string} chapitreId @param {Bloc[]} blocs */
  ajouterBlocs(chapitreId, blocs) {
    this.vider();
    for (const { texte, forme } of blocs) {
      const passage = this.moteur.ajouterPassage(this.id, chapitreId, texte);
      if (forme) this.moteur.mettreEnForme(passage.id, forme);
    }
    if (this.chapitres.find((c) => c.id === chapitreId)?.etat === "a_rediger") this.modifierChapitre(chapitreId, { etat: "brouillon" });
    this.texteModifie();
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
    this.projet = await api("PATCH", `projets/${this.id}`, champs);
    this.contenu++;
    this.#prevenir();
  }

  // --- Enregistrement ------------------------------------------------------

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
    try {
      while ((this.#lot ??= this.#preparer())) {
        this.#etat({ etat: "en_cours" });
        const lot = this.#lot;
        /** @type {{ revision: number }} */
        const { revision } = await api("POST", `projets/${this.id}/synchronisation`, lot.corps);
        this.#revision = revision;
        for (const [type, id, json] of lot.envoyes) this.#photo[type].set(id, json);
        for (const [type, id] of lot.supprimes) this.#photo[type].delete(id);
        this.#lot = undefined;
      }
      this.#etat({ etat: "enregistre" });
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

  fermer() {
    // Avant tout : les dernières frappes ne sont peut-être pas encore dans le moteur.
    this.vider();
    clearTimeout(this.#minuteur);
    if (this.enAttente && this.sauvegarde.etat !== "conflit") {
      const fin = this.enregistrer().catch(() => {}).finally(() => {
        if (Livre.#fermetures.get(this.id) === fin) Livre.#fermetures.delete(this.id);
      });
      Livre.#fermetures.set(this.id, fin);
    }
  }
}

/** @param {SourceLivre} s @returns {Source} */
function versMoteur(s) {
  return { id: s.id, projetId: s.projetId, nom: s.nom, texte: s.texte, ...(s.pages && { pages: s.pages }) };
}
