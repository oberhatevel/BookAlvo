// Qui est cité où : les personnages d'un paragraphe, et les paragraphes où deux personnages se croisent.
// Calculé sur le texte, sans IA : un personnage est « cité » quand son prénom ou son nom y figure en toutes lettres.
/** @import { Personnage } from "../types.d.ts" */

/** @typedef {{ id: string, chapitreId: string, texte: string }} Paragraphe */
/** @typedef {{ a: Personnage, b: Personnage, echanges: { passageId: string, chapitreId: string }[] }} Interaction */

/** @param {Personnage} p @returns {RegExp | null} */
function motif(p) {
  const noms = [p.prenom, p.nom].map((n) => (n ?? "").trim()).filter((n) => n.length > 1).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return noms.length ? new RegExp(`(?<![\\p{L}\\p{M}])(?:${noms.join("|")})(?![\\p{L}\\p{M}])`, "u") : null;
}

/** Prépare la recherche pour une liste de personnages. @param {Personnage[]} personnages */
export function reperage(personnages) {
  const motifs = personnages.map((p) => ({ p, motif: motif(p) }));
  /** Les personnages cités dans ce texte, dans l'ordre des fiches. @param {string} texte */
  return (texte) => motifs.filter((m) => m.motif?.test(texte)).map((m) => m.p);
}

/**
 * Les paires de personnages cités dans un même paragraphe, les plus fréquentes d'abord. Les échanges suivent l'ordre du livre.
 * @param {Personnage[]} personnages @param {Paragraphe[]} paragraphes dans l'ordre du livre
 * @returns {Interaction[]}
 */
export function interactions(personnages, paragraphes) {
  const cites = reperage(personnages);
  /** @type {Map<string, Interaction>} */
  const paires = new Map();
  for (const { id, chapitreId, texte } of paragraphes) {
    const presents = cites(texte);
    for (const [i, a] of presents.entries()) {
      for (const b of presents.slice(i + 1)) {
        const cle = `${a.id}|${b.id}`;
        if (!paires.has(cle)) paires.set(cle, { a, b, echanges: [] });
        paires.get(cle)?.echanges.push({ passageId: id, chapitreId });
      }
    }
  }
  return [...paires.values()].sort((x, y) => y.echanges.length - x.echanges.length);
}
