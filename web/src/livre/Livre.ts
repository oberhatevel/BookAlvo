import {
  ModeDocumentaire,
  ModeFiction,
  Moteur,
  type Enonce,
  type EtatLivre,
  type Forme,
  type Source,
} from "../../../src/index.ts";
import { api, ErreurApi, type ResumeProjet } from "../api.ts";

export interface Chapitre {
  id: string;
  position: number;
  titre: string;
  objectif: string | null;
  resume: string | null;
  etat: "a_rediger" | "brouillon" | "en_revision" | "valide";
}

export interface SourceLivre extends Source {
  statut: "exploitable" | "partielle" | "non_exploitable" | "retiree";
  publique: boolean;
}

export interface Bloc {
  texte: string;
  forme?: Forme;
}

interface EtatServeur extends EtatLivre {
  projet: ResumeProjet;
  chapitres: Chapitre[];
  sources: SourceLivre[];
}

export type Sauvegarde =
  | { etat: "enregistre" | "en_attente" | "en_cours" }
  | { etat: "hors_ligne" | "session" | "conflit" | "refuse"; message: string };

const TYPES = ["chapitres", "sources", "references", "passages", "enonces", "verdicts"] as const;
type TypeObjet = (typeof TYPES)[number];
type Photo = Record<TypeObjet, Map<string, string>>;

/** Limites d'un envoi : sous celles de l'API et de l'hébergement mutualisé. */
const OBJETS_MAX: Record<TypeObjet, number> = {
  chapitres: 200, sources: 50, references: 900, passages: 900, enonces: 900, verdicts: 900,
};
const CARACTERES_MAX = 1_500_000;
const DELAI = 3000;

interface Lot {
  corps: Record<string, unknown>;
  envoyes: [TypeObjet, string, string][];
  supprimes: [TypeObjet, string][];
}

/** Le livre ouvert : moteur, chapitres et sources, enregistrés automatiquement. */
export class Livre {
  readonly moteur: Moteur;
  readonly documentaire = new ModeDocumentaire();
  projet: ResumeProjet;
  chapitres: Chapitre[];
  sources: SourceLivre[];
  sauvegarde: Sauvegarde = { etat: "enregistre" };
  /** Augmente à chaque changement : sert à rafraîchir les écrans. */
  version = 0;
  /** Augmente quand le texte change en dehors de l'éditeur. */
  versionTexte = 0;

  #photo: Photo;
  #revision: number;
  #lot: Lot | undefined;
  #minuteur: ReturnType<typeof setTimeout> | undefined;
  #envoi: Promise<void> | undefined;
  #abonnes = new Set<() => void>();
  /** Fourni par l'éditeur : transmet au moteur les dernières frappes. */
  vider: () => void = () => {};

  static #fermetures = new Map<string, Promise<void>>();

  static async ouvrir(id: string): Promise<Livre> {
    // Rouvrir aussitôt un livre quitté : on attend la fin de son enregistrement.
    await Livre.#fermetures.get(id);
    return new Livre(await api<EtatServeur>("GET", `projets/${id}`));
  }

  constructor(etat: EtatServeur) {
    this.moteur = new Moteur({ documentaire: this.documentaire, fiction: new ModeFiction() });
    this.projet = etat.projet;
    this.chapitres = etat.chapitres;
    this.sources = etat.sources;
    this.#revision = etat.projet.revision;
    for (const s of etat.sources) if (s.statut !== "retiree") this.documentaire.chargerSource(versMoteur(s));
    this.moteur.charger(etat.projet, etat);
    this.#photo = this.#photographier();
  }

  get id(): string {
    return this.projet.id;
  }

  get fiction(): boolean {
    return this.projet.type === "fiction";
  }

  abonner = (f: () => void): (() => void) => {
    this.#abonnes.add(f);
    return () => this.#abonnes.delete(f);
  };

  #prevenir(): void {
    this.version++;
    for (const f of this.#abonnes) f();
  }

  /** À appeler après toute modification. */
  change(): void {
    if (["enregistre", "refuse"].includes(this.sauvegarde.etat)) this.sauvegarde = { etat: "en_attente" };
    if (this.sauvegarde.etat === "en_attente") this.#planifier(DELAI);
    this.#prevenir();
  }

  // --- Chapitres -----------------------------------------------------------

  ajouterChapitre(titre: string, objectif: string | null = null): Chapitre {
    const chapitre: Chapitre = {
      id: crypto.randomUUID(), position: this.chapitres.length, titre, objectif, resume: null, etat: "a_rediger",
    };
    this.chapitres = [...this.chapitres, chapitre];
    this.change();
    return chapitre;
  }

  modifierChapitre(id: string, champs: Partial<Omit<Chapitre, "id" | "position">>): void {
    this.chapitres = this.chapitres.map((c) => (c.id === id ? { ...c, ...champs } : c));
    this.change();
  }

  deplacerChapitre(id: string, sens: -1 | 1): void {
    const ordre = [...this.chapitres];
    const i = ordre.findIndex((c) => c.id === id);
    const [autre, courant] = [ordre[i + sens], ordre[i]];
    if (!autre || !courant) return;
    [ordre[i], ordre[i + sens]] = [autre, courant];
    this.chapitres = ordre.map((c, position) => ({ ...c, position }));
    this.change();
  }

  chapitreVide(id: string): boolean {
    return !this.moteur.etat(this.id).passages.some((p) => p.chapitreId === id);
  }

  supprimerChapitre(id: string): void {
    this.chapitres = this.chapitres.filter((c) => c.id !== id).map((c, position) => ({ ...c, position }));
    this.change();
  }

  ajouterBlocs(chapitreId: string, blocs: Bloc[]): void {
    this.vider();
    for (const { texte, forme } of blocs) {
      const passage = this.moteur.ajouterPassage(this.id, chapitreId, texte);
      if (forme) this.moteur.mettreEnForme(passage.id, forme);
    }
    if (this.chapitres.find((c) => c.id === chapitreId)?.etat === "a_rediger") {
      this.modifierChapitre(chapitreId, { etat: "brouillon" });
    }
    this.texteModifie();
  }

  /** Remplace le texte d'un paragraphe. L'ancienne version reste dans l'historique. */
  reecrire(passageId: string, texte: string): void {
    const style = this.moteur.passage(passageId).forme?.style;
    this.moteur.modifierPassage(passageId, { texte });
    // Le gras et l'italique portaient sur des positions de l'ancien texte.
    this.moteur.mettreEnForme(passageId, style && { style });
    this.texteModifie();
  }

  /** Augmente quand une demande d'IA vient de se terminer ou de partir. */
  versionIa = 0;

  signalerIa(): void {
    this.versionIa++;
    this.version++;
    this.#prevenir();
  }

  /** Le texte a changé hors de l'éditeur, qui doit se recharger. */
  texteModifie(): void {
    this.versionTexte++;
    this.change();
  }

  mots(chapitreId: string): number {
    return this.moteur
      .passagesDuChapitre(this.id, chapitreId)
      .reduce((n, p) => n + (p.texte.match(/[\p{L}\p{N}]\S*/gu)?.length ?? 0), 0);
  }

  // --- Sources -------------------------------------------------------------

  ajouterSource(nom: string, contenu: Pick<Source, "texte" | "pages">): SourceLivre {
    const source: SourceLivre = {
      ...this.documentaire.ajouterSource(this.id, nom, contenu), statut: "exploitable", publique: false,
    };
    this.sources = [...this.sources, source];
    this.change();
    return source;
  }

  rendrePublique(id: string, publique: boolean): void {
    this.sources = this.sources.map((s) => (s.id === id ? { ...s, publique } : s));
    this.change();
  }

  retirerSource(id: string): void {
    this.documentaire.retirerSource(this.moteur, id);
    this.sources = this.sources.map((s) => (s.id === id ? { ...s, texte: "", statut: "retiree" } : s));
    this.change();
  }

  // --- Contrôle ------------------------------------------------------------

  async controler(enonces: Enonce[]): Promise<void> {
    for (const e of enonces) if (!e.obsolete) await this.moteur.controler(e.id);
    this.change();
  }

  /** Reprend les contrôles périmés ou absents, sans toucher aux décisions encore valables. */
  async toutControler(): Promise<void> {
    this.vider();
    await this.controler(this.moteur.enonces(this.id).filter((e) => {
      if (this.moteur.passage(e.passageId).archive) return false;
      const v = this.moteur.verdict(e.id);
      return !v || v.aReexaminer || !v.decision;
    }));
  }

  // --- Projet --------------------------------------------------------------

  async modifierProjet(champs: Record<string, unknown>): Promise<void> {
    this.projet = await api<ResumeProjet>("PATCH", `projets/${this.id}`, champs);
    this.#prevenir();
  }

  // --- Enregistrement ------------------------------------------------------

  get enAttente(): boolean {
    return this.sauvegarde.etat !== "enregistre";
  }

  #planifier(delai: number): void {
    clearTimeout(this.#minuteur);
    this.#minuteur = setTimeout(() => void this.enregistrer().catch(() => {}), delai);
  }

  /** Enregistre tout ce qui attend. Échoue si le serveur n'a pas tout reçu. */
  async enregistrer(): Promise<void> {
    this.vider();
    this.#envoi ??= this.#envoyer().finally(() => (this.#envoi = undefined));
    await this.#envoi;
    // Une frappe a pu arriver pendant l'envoi.
    if (this.sauvegarde.etat === "en_attente") await this.enregistrer();
  }

  async #envoyer(): Promise<void> {
    clearTimeout(this.#minuteur);
    if (this.sauvegarde.etat === "conflit") throw new Error(this.sauvegarde.message);
    try {
      while ((this.#lot ??= this.#preparer())) {
        this.#etat({ etat: "en_cours" });
        const lot = this.#lot;
        const { revision } = await api<{ revision: number }>("POST", `projets/${this.id}/synchronisation`, lot.corps);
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

  #etat(s: Sauvegarde): void {
    this.sauvegarde = s;
    this.#prevenir();
  }

  #contenu(): Record<TypeObjet, { id: string }[]> {
    return { chapitres: this.chapitres, sources: this.sources, ...this.moteur.etat(this.id) };
  }

  #photographier(): Photo {
    const contenu = this.#contenu();
    return Object.fromEntries(
      TYPES.map((t) => [t, new Map(contenu[t].map((o) => [o.id, JSON.stringify(o)]))]),
    ) as Photo;
  }

  /** Différences avec le dernier état enregistré, dans l'ordre des dépendances. */
  #preparer(): Lot | undefined {
    const contenu = this.#contenu();
    const corps: Record<string, unknown> = { operationId: crypto.randomUUID(), revisionBase: this.#revision };
    const lot: Lot = { corps, envoyes: [], supprimes: [] };
    let taille = 0;
    let complet = true;

    for (const type of TYPES) {
      if (!complet) break;
      const objets: unknown[] = [];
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
      const disparus = (type: TypeObjet, max: number) => {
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

  fermer(): void {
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

function versMoteur(s: SourceLivre): Source {
  return { id: s.id, projetId: s.projetId, nom: s.nom, texte: s.texte, ...(s.pages && { pages: s.pages }) };
}
