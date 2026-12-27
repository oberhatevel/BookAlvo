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
