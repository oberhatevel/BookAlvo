import { api, ErreurApi, type Estimation, type Generation, type TypeGeneration } from "../api.ts";

const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function demarrer(projetId: string, type: TypeGeneration, etapes?: unknown[], differe = false): Promise<Generation> {
  return api("POST", `projets/${projetId}/generations`, { type, differe, ...(etapes && { etapes }) });
}

/** Coût avant lancement. N'appelle pas le fournisseur d'IA. */
export function estimer(projetId: string, type: TypeGeneration, etapes?: unknown[]): Promise<Estimation> {
  return api("POST", `projets/${projetId}/generations/estimation`, { type, ...(etapes && { etapes }) });
}

const MOTIFS: Record<string, string> = {
  refus: "L'IA a refusé cette demande.",
  sortie_tronquee: "La réponse était trop longue. Choisissez moins de texte.",
  demande_trop_longue: "Ce texte est trop long pour une seule demande.",
  acces_refuse: "Le service d'IA refuse l'accès. L'équipe de BookAlvo doit intervenir.",
  solde_insuffisant: "Le service d'IA est suspendu. L'équipe de BookAlvo doit intervenir.",
  texte_modifie: "Le texte demandé a été supprimé entre-temps.",
};

export function expliquerEchec(g: Generation): string {
  const motif = g.etapes.find((e) => e.statut === "echouee")?.motif;
  return MOTIFS[motif ?? ""] ?? "L'IA n'a pas répondu correctement. Réessayez dans quelques minutes.";
}

/** Demande les étapes une à une. S'arrête sans rien perdre : la génération pourra être reprise. */
export async function poursuivre(
  projetId: string,
  generation: Generation,
  progres: (g: Generation) => void,
  arretee: () => boolean = () => false,
): Promise<Generation> {
  let echecs = 0;
  progres(generation);
  while (generation.statut === "en_cours" && !arretee()) {
    try {
      generation = await api("POST", `projets/${projetId}/generations/${generation.id}/etape-suivante`);
      echecs = 0;
      progres(generation);
      // Une étape en échec sera retentée : laisser au service le temps de se rétablir.
      const courante = generation.etapes.find((e) => e.statut !== "reussie");
      if (generation.statut === "en_cours" && courante?.statut === "echouee") await attendre(3000 * courante.tentatives);
    } catch (e) {
      const reessayer =
        e instanceof ErreurApi && ((e.passagere && e.code !== "ia_indisponible") || e.code === "etape_en_cours");
      if (!reessayer || ++echecs > 40) throw e;
      await attendre(5000);
    }
  }
  return generation;
}

export function annuler(projetId: string, id: string): Promise<Generation> {
  return api("POST", `projets/${projetId}/generations/${id}/annulation`);
}

export async function rechercher(projetId: string, types: TypeGeneration[], statuts: Generation["statut"][]): Promise<Generation[]> {
  const liste = await api<Pick<Generation, "id" | "type" | "statut">[]>("GET", `projets/${projetId}/generations`);
  return Promise.all(
    liste
      .filter((g) => types.includes(g.type) && statuts.includes(g.statut))
      .slice(0, 10)
      .map((g) => api<Generation>("GET", `projets/${projetId}/generations/${g.id}`)),
  );
}
