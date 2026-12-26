// Les personnages cités dans un texte : son prénom ou son nom y figure en toutes lettres. Sert aux boutons de l'écran d'écriture.
/** @import { Personnage } from "../types.d.ts" */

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
 * Remplace un nom par un autre, en mot entier et casse comprise. Les marques de mise en forme suivent le texte.
 * @template {{ de: number, a: number }} M
 * @param {string} texte @param {string} ancien @param {string} nouveau @param {M[]} [marques]
 * @returns {{ texte: string, n: number, marques: M[] | undefined }}
 */
export function renommer(texte, ancien, nouveau, marques) {
  const motif = new RegExp(`(?<![\\p{L}\\p{M}])${ancien.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{M}])`, "gu");
  const places = [...texte.matchAll(motif)].map((m) => m.index);
  if (!places.length) return { texte, n: 0, marques };
  const ecart = nouveau.length - ancien.length;
  // Une borne placée après un remplacement se décale d'autant ; au milieu d'un nom remplacé, elle va à sa fin.
  const deplacer = (/** @type {number} */ x) => places.reduce((y, debut) => (x >= debut + ancien.length ? y + ecart : x > debut ? debut + nouveau.length + (y - x) : y), x);
  return { texte: texte.replace(motif, () => nouveau), n: places.length, marques: marques?.map((m) => ({ ...m, de: deplacer(m.de), a: deplacer(m.a) })) };
}
