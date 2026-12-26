/**
 * Forme de comparaison pour les noms et valeurs : sans accents, casse ni espaces superflus.
 * @param {string} texte
 * @returns {string}
 */
export function cle(texte) {
  return texte
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[’ʼ]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * @param {number | string} a
 * @param {number | string} b
 * @returns {boolean}
 */
export function memeValeur(a, b) {
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) < 1e-9;
  return cle(String(a)) === cle(String(b));
}
