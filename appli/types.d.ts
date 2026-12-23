/** Formes des réponses de l'API. */

export interface Profil {
  name: string;
  email: string;
  creditsDisponibles: number;
  etapesDecouverteRestantes: number;
}

export interface Brief {
  sujet?: string;
  public?: string;
  objectif?: string;
  ton?: string;
}

export interface ResumeProjet {
  id: string;
  type: "documentaire" | "fiction";
  titre: string;
  brief: Brief | null;
  revision: number;
  planValideLe: string | null;
  archiveLe: string | null;
  modifieLe: string;
}

export type TypeGeneration =
  | "plan" | "faits" | "citations" | "bible" | "resume" | "verification" | "coherence"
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
    entree: { chapitreId?: string; passageIds?: string[]; section?: string };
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

import type { EtatLivre, Forme, Source } from "../src/index.js";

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

export interface EtatServeur extends EtatLivre {
  projet: ResumeProjet;
  chapitres: Chapitre[];
  sources: SourceLivre[];
}

export type Sauvegarde =
  | { etat: "enregistre" | "en_attente" | "en_cours" }
  | { etat: "hors_ligne" | "session" | "conflit" | "refuse"; message: string };

export type TypeObjet = "chapitres" | "sources" | "references" | "passages" | "enonces" | "verdicts";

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
