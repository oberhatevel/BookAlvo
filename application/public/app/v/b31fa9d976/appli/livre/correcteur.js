// Vérification d'orthographe et de grammaire par LanguageTool : découpage du chapitre en envois, puis retour des
// signalements vers les paragraphes. Sans dépendance au navigateur, pour être testé seul.

/** @typedef {{ id: string, texte: string }} Paragraphe */
/** @typedef {{ texte: string, parts: { id: string, debut: number, fin: number }[] }} Lot */
/** @typedef {{ passageId: string, debut: number, fin: number, avant: string, message: string, propositions: string[], regle: string, categorie: string }} Signalement */

const SEPARATEUR = "\n\n";

/** Regroupe les paragraphes en envois d'au plus `max` caractères ; un paragraphe plus long part seul, tronqué. @param {Paragraphe[]} paragraphes @param {number} max @returns {Lot[]} */
export function lots(paragraphes, max) {
  /** @type {Lot[]} */
  const tous = [];
  /** @type {Lot | undefined} */
  let courant;
  for (const { id, texte } of paragraphes) {
    const utile = texte.slice(0, max);
    if (!utile.trim()) continue;
    if (!courant || courant.texte.length + SEPARATEUR.length + utile.length > max) {
      courant = { texte: "", parts: [] };
      tous.push(courant);
    }
    if (courant.texte) courant.texte += SEPARATEUR;
    courant.parts.push({ id, debut: courant.texte.length, fin: courant.texte.length + utile.length });
    courant.texte += utile;
  }
  return tous;
}

/**
 * Rend à chaque paragraphe les signalements d'un envoi. Ceux qui chevauchent deux paragraphes sont écartés.
 * @param {Lot} lot
 * @param {{ offset: number, length: number, message?: string, shortMessage?: string, replacements?: { value?: string }[], rule?: { id?: string, category?: { name?: string } } }[]} matches
 * @returns {Signalement[]}
 */
export function repartir(lot, matches) {
  /** @type {Signalement[]} */
  const signalements = [];
  for (const m of matches) {
    const part = lot.parts.find((p) => m.offset >= p.debut && m.offset + m.length <= p.fin);
    if (!part || m.length <= 0) continue;
    signalements.push({
      passageId: part.id,
      debut: m.offset - part.debut,
      fin: m.offset - part.debut + m.length,
      avant: lot.texte.slice(m.offset, m.offset + m.length),
      message: m.message || m.shortMessage || "À vérifier.",
      propositions: (m.replacements ?? []).map((r) => r.value ?? "").filter((v, i, t) => v !== "" && t.indexOf(v) === i).slice(0, 4),
      regle: m.rule?.id ?? "",
      categorie: m.rule?.category?.name ?? "",
    });
  }
  return signalements.sort((a, b) => (a.passageId === b.passageId ? a.debut - b.debut : 0));
}

/**
 * Après une correction appliquée, décale les signalements suivants du même paragraphe ; ceux qu'elle recouvre tombent.
 * @param {Signalement[]} signalements @param {Signalement} applique @param {string} remplacement
 */
export function decaler(signalements, applique, remplacement) {
  const ecart = remplacement.length - (applique.fin - applique.debut);
  return signalements.flatMap((s) => {
    if (s === applique) return [];
    if (s.passageId !== applique.passageId || s.fin <= applique.debut) return [s];
    if (s.debut < applique.fin) return [];
    return [{ ...s, debut: s.debut + ecart, fin: s.fin + ecart }];
  });
}
