/** Appels à l'API Laravel : session par cookie et jeton CSRF. */

export class ErreurApi extends Error {
  readonly statut: number;
  readonly code: string | undefined;
  constructor(statut: number, message: string, code?: string) {
    super(message);
    this.statut = statut;
    this.code = code;
  }
  /** La même requête peut réussir plus tard. */
  get passagere(): boolean {
    return this.statut === 0 || this.statut === 429 || this.statut >= 500;
  }
}

function jeton(): string {
  return decodeURIComponent(/(?:^|; )XSRF-TOKEN=([^;]*)/.exec(document.cookie)?.[1] ?? "");
}

export async function api<T = void>(
  methode: "GET" | "POST" | "PATCH" | "DELETE",
  chemin: string,
  corps?: unknown,
  secondEssai = false,
): Promise<T> {
  if (methode !== "GET" && !jeton()) await fetch("/api/csrf");
  let reponse: Response;
  try {
    reponse = await fetch(`/api/${chemin}`, {
      method: methode,
      headers: {
        Accept: "application/json",
        "X-XSRF-TOKEN": jeton(),
        ...(corps !== undefined && { "Content-Type": "application/json" }),
      },
      ...(corps !== undefined && { body: JSON.stringify(corps) }),
    });
  } catch {
    throw new ErreurApi(0, "Connexion impossible. Vérifiez votre accès à Internet.");
  }
  if (reponse.status === 419 && !secondEssai) {
    await fetch("/api/csrf");
    return api<T>(methode, chemin, corps, true);
  }
  const texte = await reponse.text();
  if (reponse.ok) return (texte ? JSON.parse(texte) : undefined) as T;

  let detail: { message?: string; code?: string; errors?: Record<string, string[]> } = {};
  try {
    detail = JSON.parse(texte) as typeof detail;
  } catch {
    // Réponse d'un serveur intermédiaire : le message par défaut suffit.
  }
  const parStatut: Record<number, string> = {
    401: "Votre session a expiré.",
    404: "Élément introuvable.",
    413: "Ce contenu est trop volumineux pour le serveur.",
    429: "Trop de demandes. Patientez une minute.",
  };
  throw new ErreurApi(
    reponse.status,
    parStatut[reponse.status] ??
      (reponse.status >= 500 && !detail.code
        ? "Le serveur ne répond pas correctement."
        : (Object.values(detail.errors ?? {})[0]?.[0] ?? detail.message ?? "La demande a échoué.")),
    detail.code,
  );
}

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
