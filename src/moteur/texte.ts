/** Forme de comparaison pour les noms et valeurs : sans accents, casse ni espaces superflus. */
export function cle(texte: string): string {
  return texte
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[’ʼ]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function memeValeur(a: number | string, b: number | string): boolean {
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) < 1e-9;
  return cle(String(a)) === cle(String(b));
}
