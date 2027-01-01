// Parties d'un livre hors numérotation des chapitres : préface, avant-propos, prologue, conclusion.
/** @import { Chapitre } from "../types.d.ts" */

/** Dans l'ordre du livre. `fin` : après le dernier chapitre ; sinon avant le premier. */
export const PARTIES = /** @type {const} */ ({
  preface: { nom: "Préface", fin: false, aide: "Écrite le plus souvent par une autre personne, pour présenter le livre ou son auteur." },
  "avant-propos": { nom: "Avant-propos", fin: false, aide: "L'auteur y dit pourquoi et comment il a écrit ce livre." },
  prologue: { nom: "Prologue", fin: false, aide: "Une scène ou un exposé qui précède le premier chapitre." },
  conclusion: { nom: "Conclusion", fin: true, aide: "Ce que le lecteur doit retenir, après le dernier chapitre." },
});
/** @typedef {keyof typeof PARTIES} Role */
const ORDRE = /** @type {Role[]} */ (Object.keys(PARTIES));

/** @param {Pick<Chapitre, "role">} c @returns {Role | undefined} */
export const roleDe = (c) => (c.role && c.role in PARTIES ? /** @type {Role} */ (c.role) : undefined);

/** Le numéro d'un chapitre ordinaire, compté sans les parties hors numérotation ; nul pour une de ces parties. @param {Chapitre[]} chapitres @param {string} id */
export function numeroChapitre(chapitres, id) {
  let numero = 0;
  for (const c of chapitres) {
    if (!roleDe(c)) numero++;
    if (c.id === id) return roleDe(c) ? null : numero;
  }
  return null;
}

/** « Chapitre 3 », ou « Préface ». @param {Chapitre[]} chapitres @param {Chapitre} c */
export function nomChapitre(chapitres, c) {
  const role = roleDe(c);
  return role ? PARTIES[role].nom : `Chapitre ${numeroChapitre(chapitres, c.id)}`;
}

/** « 3. Le départ », ou le titre seul pour une partie hors numérotation. @param {Chapitre[]} chapitres @param {Chapitre} c */
export function titreNumerote(chapitres, c) {
  const numero = numeroChapitre(chapitres, c.id);
  return numero === null ? c.titre : `${numero}. ${c.titre}`;
}

/**
 * Le rang où insérer une partie : les parties d'ouverture se suivent dans l'ordre d'usage, avant le premier chapitre ; la conclusion ferme le livre.
 * @param {Chapitre[]} chapitres @param {Role} role
 */
export function rangDePartie(chapitres, role) {
  if (PARTIES[role].fin) return chapitres.length;
  const rang = chapitres.findIndex((c) => {
    const r = roleDe(c);
    return !r || PARTIES[r].fin || ORDRE.indexOf(r) > ORDRE.indexOf(role);
  });
  return rang < 0 ? chapitres.length : rang;
}
