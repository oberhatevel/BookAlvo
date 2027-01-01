/** Formes des réponses de l'API. */

export interface Profil {
  name: string;
  email: string;
  creditsDisponibles: number;
  /** Compte de test : tous ses livres valent des livres payés. */
  illimite: boolean;
  etapesDecouverteRestantes: number;
}

export interface Brief {
  sujet?: string;
  public?: string;
  objectif?: string;
  ton?: string;
}

/** Fiche d'un personnage de roman. Une rubrique à null n'est pas encore renseignée. */
export interface Personnage {
  id: string;
  prenom: string | null;
  nom: string | null;
  age: string | null;
  lieu: string | null;
  physique: string | null;
  qualites: string | null;
  defauts: string | null;
  loisirs: string | null;
  /** Description libre : histoire, rôle, manière de parler. Transmise à l'IA quand elle rédige. */
  description?: string | null;
  /** Notes de travail de l'auteur, jamais transmises à l'IA. */
  notes: string | null;
  /** Type de l'ennéagramme, de 1 à 9. */
  enneagramme: number | null;
  majLe: string;
}

/** Sélection à réécrire : positions dans le texte du paragraphe. */
export interface CibleRoue {
  passageId: string;
  debut: number;
  fin: number;
  texte: string;
}

/** Deux axes continus, de -1 à 1 : registre (x, vers le soutenu) et couleur (y, vers l'émotion). */
export interface ReglageRoue {
  x: number;
  y: number;
  idee: string;
  avant: boolean;
  apres: boolean;
}

export interface OptionDeSection {
  id: string;
  titre: string;
  resume: string;
  elements: { type: "fiche" | "evenement" | "regle"; contenu: string }[];
}

export interface SectionDetaillee {
  id: string;
  titre: string;
  options: OptionDeSection[];
  /** L'option retenue par l'auteur. */
  choix: string | null;
  /** Fiches de bible créées par ce choix, avec leur contenu d'origine. */
  fiches: { id: string; contenu: string }[];
  /** Paragraphes rattachés à cette section. Ceux qui les suivent sans rattachement en font partie aussi. */
  passageIds?: string[];
}

export interface PlanDetaille {
  creeLe: string;
  sections: SectionDetaillee[];
}

/** Passage mis de côté, hors du livre. */
/** Ce à quoi une note est liée : une section, un paragraphe, ou une sélection dans un paragraphe. */
export interface LienDeNote { chapitreId: string; sectionId?: string | undefined; passageId?: string | undefined; extrait?: string | undefined }

export interface NoteMiseDeCote {
  id: string;
  titre: string | null;
  texte: string | null;
  creeLe: string;
  /** Absent ou null : note libre. */
  lien?: LienDeNote | null;
}

export interface ResumeProjet {
  id: string;
  type: "documentaire" | "fiction";
  titre: string;
  brief: Brief | null;
  revision: number;
  blocNotes: NoteMiseDeCote[];
  personnages: Personnage[];
  /** Par identifiant de chapitre. */
  plansDetailles: Record<string, PlanDetaille>;
  /** Mesures d'intensité affinées par l'IA, par chapitre. */
  intensites: Record<string, { analyseLe: string; mesures: MesureIa[] }>;
  /** Interactions entre personnages relevées par l'IA et gardées par l'auteur, par chapitre. */
  interactions: Record<string, ReleveInteractions & { analyseLe: string }>;
  /** Mots déclarés corrects pour ce livre. */
  dictionnaire: string[];
  /** Déclarations de l'auteur pour publier : reprises dans la page de mentions et sur la couverture à plat. */
  edition: Edition | null;
  /** Couverture gardée avec le livre : le dessin vectoriel de l'IA (`svg`) ou une image importée (`imageId`). */
  couverture: { svg?: string; description?: string; imageId?: string; creeLe: string } | null;
  planValideLe: string | null;
  archiveLe: string | null;
  modifieLe: string;
}

export type TypeGeneration =
  | "plan" | "sections" | "roue" | "couverture" | "titres" | "interactions" | "changement" | "intensite" | "faits" | "citations" | "bible" | "resume" | "verification" | "coherence"
  | "correction" | "reformulation" | "extrait" | "chapitre" | "revision";

export interface Generation {
  id: string;
  type: TypeGeneration;
  statut: "en_cours" | "terminee" | "echouee" | "annulee";
  differe: boolean;
  nature: "extraction" | "interpretation" | "redaction";
  creeLe: string;
  etapes: {
    position: number;
    statut: "a_faire" | "en_cours" | "reussie" | "echouee";
    entree: { chapitreId?: string; passageIds?: string[]; section?: string; sectionId?: string; conseils?: string[]; indications?: string; consigne?: string; elements?: { cle: string; libelle: string; texte: string; max: number }[] } & Partial<ReglageRoue> & { debut?: number; fin?: number };
    /** Déjà contrôlé par le serveur : citations retrouvées, numéros connus. */
    resultat: Record<string, unknown> | null;
    tentatives: number;
    motif: string | null;
    /** Micro-euros, essais compris. */
    cout: number;
  }[];
}

/** Montants en micro-euros. */
export interface Budget {
  cout: number;
  plafond: number;
  cible: number;
  niveau: "normal" | "cible_depassee" | "alerte" | "atteint";
}

export interface Estimation {
  etapes: number;
  modele: string;
  nature: Generation["nature"];
  simulation: boolean;
  probable: number;
  maximum: number;
  possible: boolean;
  incertain: boolean;
  differe: { probable: number; maximum: number; possible: boolean } | null;
  budget: Budget;
  avertissements: string[];
  conditionsAcceptees: boolean;
}

export interface Consommation {
  budget: Budget;
  simulation: boolean;
  /** Sans choix proposé, la liste est vide. */
  fournisseurs: { actuel: string; choix: { id: string; nom: string }[]; ouvert: boolean };
  parFonction: { cle: TypeGeneration; appels: number; cout: number }[];
  parModele: { cle: string; appels: number; cout: number }[];
  parChapitre: { cle: string | null; appels: number; cout: number }[];
}

export interface Conditions {
  version: string;
  points: string[];
  acceptees: boolean;
}

// --- Livre ouvert ----------------------------------------------------------

import type { EtatLivre, Fait, Forme, Source } from "../src/index.js";

export interface Chapitre {
  id: string;
  position: number;
  titre: string;
  objectif: string | null;
  resume: string | null;
  /** Citation placée en tête du chapitre (épigraphe), et son auteur ou sa source. */
  citation?: string | null;
  citationAuteur?: string | null;
  /** Partie hors numérotation : « preface », « avant-propos », « prologue » ou « conclusion ». Absent ou nul pour un chapitre ordinaire. */
  role?: string | null;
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

export interface EtatServeur extends EtatLivre {
  projet: ResumeProjet;
  chapitres: Chapitre[];
  sources: SourceLivre[];
}

export type Sauvegarde =
  | { etat: "enregistre" | "en_attente" | "en_cours" }
  | { etat: "hors_ligne" | "session" | "conflit" | "refuse"; message: string };

export type TypeObjet = "chapitres" | "sources" | "references" | "passages" | "enonces" | "verdicts";

/** Ce que le serveur n'a pas encore reçu, gardé sur l'appareil. */
export interface Brouillon {
  projetId: string;
  /** Révision du livre sur laquelle ces modifications ont été faites. */
  revision: number;
  /** Moment de la dernière modification, en millisecondes. */
  date: number;
  objets: Partial<Record<TypeObjet, { id: string }[]>>;
  supprimes: Partial<Record<TypeObjet, string[]>>;
  /** Champs du livre (plan détaillé, bible, bloc-notes…) modifiés sans réseau, avec leur valeur d'avant pour repérer un changement fait ailleurs. */
  projet?: { valeurs: Record<string, unknown>; bases: Record<string, string> };
}

export interface Lot {
  corps: Record<string, unknown>;
  envoyes: [TypeObjet, string, string][];
  supprimes: [TypeObjet, string][];
}

export interface EtatEnonce {
  ton: "bon" | "doute" | "mauvais" | "neutre" | "info";
  libelle: string;
}

export interface ChapitreImporte {
  titre: string;
  blocs: Bloc[];
}

// --- Éditeur ---------------------------------------------------------------

/** Paragraphe affiché dans l'éditeur. `id` est nul tant que le moteur ne le connaît pas. */
/** `papier` : épaisseur d'une page en mm ; `fondPerdu` en mm. */
export interface Edition {
  auteur?: string | null; isbnPapier?: string | null; isbnNumerique?: string | null; imprimeur?: string | null; depotLegal?: string | null;
  prix?: string | null; quatrieme?: string | null; pages?: number | null; papier?: number | null; fondPerdu?: number | null;
}

export interface Paragraphe {
  id: string | null;
  texte: string;
  forme?: Forme;
}

/** Soulignement d'une affirmation dans le texte. */
export interface Marque {
  passageId: string;
  debut: number;
  fin: number;
  ton: string;
}

export interface Selection {
  passageId: string | null;
  /** Texte sélectionné, s'il tient dans un seul paragraphe. */
  texte: string;
  debut: number;
}

// --- Écrans du livre -------------------------------------------------------

/** Un onglet du livre ouvert. */
export interface Vue {
  element: HTMLElement;
  /** Le livre a changé. `contenu` est faux quand seul l'état de l'enregistrement a changé. */
  actualiser?(contenu: boolean): void;
  /** L'adresse a changé sans quitter l'onglet. */
  aller?(chapitreId: string | undefined): void;
  fermer?(): void;
}

export interface Demande {
  type: TypeGeneration;
  etapes?: unknown[];
  reprise?: Generation;
  /** Appelé dès que la demande a réussi, pour appliquer le résultat sans autre validation ; rend le message à dire. */
  aussitot?: (g: Generation) => Promise<string>;
  /** Ce que l'écran de coût annonce quand `aussitot` s'appliquera. */
  annonce?: string;
}

export interface VersionPassage {
  version: number;
  texte: string;
  creeLe: string;
}

export interface MesureIa { passageId: string; empreinte: string; action: number; emotion: number; rythme?: number; soutenu?: number; complexite: number; description: number; naturel?: number }

export interface Resultats {
  intensite: { paragraphes: Omit<MesureIa, "empreinte">[] };
  plan: { chapitres: { titre: string; objectif: string }[] };
  roue: { passageId: string; debut: number; fin: number; avant: string; texte: string; explication: string; chiffresAjoutes: string[] };
  sections: { sections: { titre: string; options: Omit<OptionDeSection, "id">[] }[] };
  faits: { enonces: { passageId: string; texte: string; controlable: boolean; faits: Fait[] }[] };
  citations: { sourceId: string; citations: { extrait: string; faits: Fait[] }[] };
  bible: { elements: { type: "fiche" | "evenement" | "regle"; contenu: string; preuve: string; passageId: string; faits: Fait[] }[] };
  resume: { resume: string };
  couverture: { svg: string; description: string };
  titres: { titres: { titre: string; sousTitre: string; note: number; raison: string }[]; recommandation: string };
  interactions: ReleveInteractions;
  changement: { modifications: { cle: string; libelle: string | null; avant: string; apres: string; raison: string }[] };
  verification: { enonceId: string; avis: { referenceId: string; relation: "soutient" | "nuance" | "contredit"; extrait: string; explication: string }[] };
  coherence: { ecarts: { extraits: { passageId: string; extrait: string }[]; referenceIds: string[]; explication: string; certitude: "probable" | "possible" }[] };
  paragraphes: { paragraphes: { passageId: string; avant: string; texte: string; explication: string; chiffresAjoutes: string[] }[] };
  redaction: { paragraphes: { texte: string; referenceIds: string[]; chiffresAjoutes: string[] }[]; manques: string[] };
  revision: { synthese: string; remarques: { passageId: string; avant: string; extrait: string; categorie: string; conseil: string; proposition: string | null; chiffresAjoutes: string[] }[] };
}

/** Ce que l'IA relève dans un chapitre : les échanges, paragraphe par paragraphe, et l'état de chaque relation. `a` et `b` sont des identifiants de fiches. */
export interface ReleveInteractions {
  echanges: { a: string; b: string; passageId: string; resume: string }[];
  relations: { a: string; b: string; resume: string }[];
}
