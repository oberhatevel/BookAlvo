/**
 * Objets centraux du moteur (README, section 4).
 * Déclarations seulement : ce fichier sert au contrôle des types et n'est jamais chargé par le navigateur.
 */

export type TypeProjet = "documentaire" | "fiction";

export interface Projet {
  id: string;
  type: TypeProjet;
  titre: string;
}

/**
 * Donnée comparable, extraite d'un énoncé ou d'une référence.
 * L'extraction sera confiée à l'IA ; la comparaison reste faite par le code.
 */
export interface Fait {
  sujet: string;
  attribut: string;
  valeur: number | string;
  unite?: string;
  /** Documentaire : à qui ou à quoi s'applique la valeur. */
  population?: string;
  /** Documentaire : période mesurée. */
  periode?: string;
  /** Fiction : moment du récit, en années. */
  moment?: number;
  /** Fiction : intervalle pendant lequel le fait est vrai, bornes incluses. */
  validite?: { de?: number; a?: number };
}

export interface Passage {
  id: string;
  projetId: string;
  chapitreId: string;
  texte: string;
  version: number;
  archive: boolean;
  /** Fiction : moment du récit, utile pour les flashbacks. */
  moment?: number;
  /** Présentation seulement : n'a aucun effet sur les versions ni les verdicts. */
  forme?: Forme;
}

export interface Forme {
  style?: "titre" | "citation" | "puce" | "scene" | "image";
  /** Illustration placée dans le texte : le paragraphe porte sa légende. */
  image?: { id: string; largeur: number; hauteur: number };
  /** Positions dans `texte`. */
  /** `note` : remarque de l'auteur, portée par les seules marques de type « note ». */
  marques?: { de: number; a: number; type: "gras" | "italique" | "barre" | "souligne" | "surligne" | "note"; note?: string }[];
}

/** Contenu d'un livre, tel qu'il est échangé avec l'API. */
export interface EtatLivre {
  passages: (Passage & { position: number })[];
  references: Reference[];
  enonces: Enonce[];
  /** Du plus ancien au plus récent. */
  verdicts: Verdict[];
}

export type StatutReference = "proposee" | "confirmee" | "retiree";

export interface Localisation {
  debut: number;
  fin: number;
  /** Absente si la page n'est pas connue : ne jamais l'inventer (R2). */
  page?: number;
}

export interface Reference {
  id: string;
  projetId: string;
  type: "extrait" | "fiche" | "evenement" | "regle";
  contenu: string;
  faits: Fait[];
  statut: StatutReference;
  version: number;
  sourceId?: string;
  localisation?: Localisation;
}

export interface Enonce {
  id: string;
  passageId: string;
  passageVersion: number;
  debut: number;
  fin: number;
  texte: string;
  faits: Fait[];
  /** Faux pour une opinion, une transition ou un exemple. */
  controlable: boolean;
  /** Vrai si le texte de l'énoncé n'existe plus tel quel dans le passage. */
  obsolete: boolean;
}

export type Relation = "soutient" | "nuance" | "contredit";

export interface Lien {
  id: string;
  enonceId: string;
  referenceId: string;
  relation: Relation;
  explication: string;
}

export type ValeurVerdict =
  | "compatible"
  | "incertain"
  | "sans_reference"
  | "contradictoire"
  | "non_applicable";

export interface Decision {
  type: "valide" | "ecart_accepte";
  motif?: string;
}

export interface Verdict {
  id: string;
  enonceId: string;
  valeur: ValeurVerdict;
  liens: Lien[];
  /** Versions exactes sur lesquelles le contrôle a porté (R3). */
  passageVersion: number;
  referenceVersions: Record<string, number>;
  aReexaminer: boolean;
  decision?: Decision;
}

export interface Comparaison {
  relation: Relation;
  explication: string;
}

/**
 * Règles propres à un mode. Le moteur ne connaît ni les sources, ni la bible.
 * `comparer` renvoie null si la référence ne s'applique pas à l'énoncé.
 * Elle peut être asynchrone pour permettre plus tard un appel à l'IA.
 */
export interface Mode {
  comparer(
    enonce: Fait,
    reference: Fait,
    passage: Passage,
  ): Comparaison | null | Promise<Comparaison | null>;
  /** Contrôle une référence avant son enregistrement ; lève une erreur si elle est invalide. */
  verifierReference(reference: Reference): Reference;
}

export type NouvelleReference = Pick<Reference, "type" | "contenu" | "faits"> &
  Partial<Pick<Reference, "statut" | "sourceId">>;

/** Documentaire : document importé par l'auteur. */
export interface Source {
  id: string;
  projetId: string;
  nom: string;
  texte: string;
  /** Position de début de chaque page dans `texte`, si la pagination est connue. */
  pages?: { numero: number; debut: number }[];
}

export type ContenuSource = Pick<Source, "texte" | "pages">;

export interface PositionCitation {
  debut: number;
  fin: number;
}
