// Recherche dans le texte du livre : sans tenir compte des majuscules ni des accents.

/** Même longueur que l'original, pour que les positions se correspondent. @param {string} texte */
export function plier(texte) {
  let plie = "";
  for (const c of texte) {
    const p = c.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    plie += p.length === c.length ? p : c.toLowerCase().length === c.length ? c.toLowerCase() : c;
  }
  return plie;
}

/** Positions du terme dans un texte. @param {string} texte @param {string} terme @returns {{ debut: number, fin: number }[]} */
export function occurrences(texte, terme) {
  const cherche = plier(terme.trim());
  if (!cherche) return [];
  const plie = plier(texte);
  const places = [];
  for (let i = plie.indexOf(cherche); i !== -1; i = plie.indexOf(cherche, i + cherche.length)) places.push({ debut: i, fin: i + cherche.length });
  return places;
}

/**
 * Les occurrences dans une suite de paragraphes, avec un peu de texte autour. `total` compte aussi celles au-delà de `max`.
 * @template {{ id: string, texte: string }} P
 * @param {P[]} paragraphes @param {string} terme @param {number} [max]
 */
export function chercher(paragraphes, terme, max = 200) {
  /** @type {{ paragraphe: P, debut: number, fin: number, avant: string, trouve: string, apres: string }[]} */
  const resultats = [];
  let total = 0;
  for (const paragraphe of paragraphes) {
    for (const { debut, fin } of occurrences(paragraphe.texte, terme)) {
      total++;
      if (resultats.length >= max) continue;
      const t = paragraphe.texte;
      resultats.push({ paragraphe, debut, fin, avant: (debut > 40 ? "…" : "") + t.slice(Math.max(0, debut - 40), debut), trouve: t.slice(debut, fin), apres: t.slice(fin, fin + 60) + (t.length > fin + 60 ? "…" : "") });
    }
  }
  return { resultats, total };
}
