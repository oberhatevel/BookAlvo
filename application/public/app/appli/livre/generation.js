// Demandes d'assistance par IA : le serveur les exécute étape par étape.
/** @import { Estimation, Generation, TypeGeneration } from "../types.d.ts" */
import { api, ErreurApi } from "../api.js?v=e3d0063d8b";

const attendre = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

/** @param {string} projetId @param {TypeGeneration} type @param {unknown[]} [etapes] @param {boolean} [differe] @returns {Promise<Generation>} */
export function demarrer(projetId, type, etapes, differe = false) {
  return api("POST", `projets/${projetId}/generations`, { type, differe, ...(etapes && { etapes }) });
}

/** Coût avant lancement. N'appelle pas le fournisseur d'IA. @param {string} projetId @param {TypeGeneration} type @param {unknown[]} [etapes] @returns {Promise<Estimation>} */
export function estimer(projetId, type, etapes) {
  return api("POST", `projets/${projetId}/generations/estimation`, { type, ...(etapes && { etapes }) });
}

/** @type {Record<string, string>} */
const MOTIFS = {
  refus: "L'IA a refusé cette demande.",
  sortie_tronquee: "La réponse était trop longue. Choisissez moins de texte.",
  demande_trop_longue: "Ce texte est trop long pour une seule demande.",
  acces_refuse: "Le service d'IA refuse l'accès. L'équipe de BookAlvo doit intervenir.",
  solde_insuffisant: "Le service d'IA est suspendu. L'équipe de BookAlvo doit intervenir.",
  texte_modifie: "Le texte demandé a été supprimé entre-temps.",
};

/** @param {Generation} g */
export function expliquerEchec(g) {
  const motif = g.etapes.find((e) => e.statut === "echouee")?.motif;
  return MOTIFS[motif ?? ""] ?? "L'IA n'a pas répondu correctement. Réessayez dans quelques minutes.";
}

/**
 * Demande les étapes une à une. S'arrête sans rien perdre : la génération pourra être reprise.
 * @param {string} projetId
 * @param {Generation} generation
 * @param {(g: Generation) => void} progres
 * @param {() => boolean} [arretee]
 * @returns {Promise<Generation>}
 */
export async function poursuivre(projetId, generation, progres, arretee = () => false) {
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
      const reessayer = e instanceof ErreurApi && ((e.passagere && e.code !== "ia_indisponible") || e.code === "etape_en_cours");
      if (!reessayer || ++echecs > 40) throw e;
      await attendre(5000);
    }
  }
  return generation;
}

/** @param {string} projetId @param {string} id @returns {Promise<Generation>} */
export function annuler(projetId, id) {
  return api("POST", `projets/${projetId}/generations/${id}/annulation`);
}

/** @param {string} projetId @param {TypeGeneration[]} types @param {Generation["statut"][]} statuts @returns {Promise<Generation[]>} */
export async function rechercher(projetId, types, statuts) {
  /** @type {Pick<Generation, "id" | "type" | "statut">[]} */
  const liste = await api("GET", `projets/${projetId}/generations`);
  return Promise.all(
    liste.filter((g) => types.includes(g.type) && statuts.includes(g.statut)).slice(0, 10).map((g) => api("GET", `projets/${projetId}/generations/${g.id}`)),
  );
}
