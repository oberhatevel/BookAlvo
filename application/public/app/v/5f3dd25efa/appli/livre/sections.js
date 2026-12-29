// Où une section du plan détaillé commence dans le texte : c'est là que le livre affiche « *** ».

/**
 * Les paragraphes qui ouvrent une nouvelle section, hors du tout premier du chapitre. Un paragraphe sans rattachement
 * appartient à la section de celui qui le précède.
 * @param {{ passageIds?: string[] }[] | undefined} sections @param {string[]} ids les paragraphes du chapitre, dans l'ordre
 * @returns {Set<string>}
 */
export function debutsDeSection(sections, ids) {
  /** @type {Map<string, number>} */
  const de = new Map();
  sections?.forEach((s, i) => (s.passageIds ?? []).forEach((id) => de.set(id, i)));
  /** @type {Set<string>} */
  const debuts = new Set();
  /** @type {number | undefined} */
  let courante;
  ids.forEach((id, rang) => {
    const section = de.get(id);
    if (section === undefined || section === courante) return;
    if (rang > 0) debuts.add(id);
    courante = section;
  });
  return debuts;
}

export const SEPARATEUR = "***";

/**
 * Déplace une section, avec son texte. Les paragraphes qui suivaient une section sans lui être rattachés la suivent
 * et lui sont rattachés ; le texte placé avant la première section reste en tête.
 * @template {{ id: string, passageIds?: string[] }} S
 * @param {S[]} sections @param {string[]} ids les paragraphes du chapitre, dans l'ordre
 * @param {string} sectionId @param {number} versRang le rang d'arrivée, de 0 à sections.length - 1
 * @returns {{ sections: S[], ordre: string[] } | null} null si rien ne bouge
 */
export function deplacerSection(sections, ids, sectionId, versRang) {
  const depart = sections.findIndex((s) => s.id === sectionId);
  const arrivee = Math.max(0, Math.min(sections.length - 1, versRang));
  if (depart < 0 || depart === arrivee) return null;
  /** @type {Map<string, string>} */
  const de = new Map();
  for (const s of sections) for (const id of s.passageIds ?? []) de.set(id, s.id);
  /** @type {Map<string, string[]>} */
  const groupes = new Map(sections.map((s) => [s.id, []]));
  /** @type {string[]} */
  const enTete = [];
  /** @type {string | undefined} */
  let courante;
  for (const id of ids) {
    courante = de.get(id) ?? courante;
    (courante === undefined ? enTete : groupes.get(courante) ?? enTete).push(id);
  }
  const rangees = [...sections];
  rangees.splice(arrivee, 0, .../** @type {S[]} */ (rangees.splice(depart, 1)));
  return {
    sections: rangees.map((s) => ({ ...s, passageIds: groupes.get(s.id) ?? [] })),
    ordre: [...enTete, ...rangees.flatMap((s) => groupes.get(s.id) ?? [])],
  };
}

/**
 * Ouvre une nouvelle section à partir d'un paragraphe : elle prend ce paragraphe et ceux qui le suivaient dans sa section.
 * @template {{ id: string, passageIds?: string[] }} S
 * @param {S[]} sections @param {string[]} ids les paragraphes du chapitre, dans l'ordre
 * @param {string} passageId @param {S} nouvelle la section à insérer, sans paragraphes
 * @returns {S[] | null} null si le paragraphe n'est pas dans le chapitre
 */
export function couperSection(sections, ids, passageId, nouvelle) {
  const depart = ids.indexOf(passageId);
  if (depart < 0) return null;
  /** @type {Map<string, number>} */
  const de = new Map();
  sections.forEach((s, i) => (s.passageIds ?? []).forEach((id) => de.set(id, i)));
  /** La section où se trouve le paragraphe : celle du dernier paragraphe rattaché avant lui, lui compris. @type {number | undefined} */
  let courante;
  for (const id of ids.slice(0, depart + 1)) courante = de.get(id) ?? courante;
  // Les paragraphes suivants rattachés à cette même section passent à la nouvelle ; les non rattachés suivent d'eux-mêmes.
  const suivants = courante === undefined ? [] : ids.slice(depart + 1).filter((id) => de.get(id) === courante);
  const pris = new Set([passageId, ...suivants]);
  const rangees = sections.map((s) => ({ ...s, passageIds: (s.passageIds ?? []).filter((id) => !pris.has(id)) }));
  rangees.splice(courante === undefined ? 0 : courante + 1, 0, { ...nouvelle, passageIds: [passageId, ...suivants] });
  return rangees;
}
