// ISBN-13 et son code-barres EAN-13. Sans DOM : utilisable et testé hors navigateur.

const L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const PARITES = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];
const inverse = (/** @type {string} */ m) => [...m].map((b) => (b === "0" ? "1" : "0")).join("");

/** Les treize chiffres d'un ISBN-13 valide, ou null. Tirets et espaces acceptés. @param {string | null | undefined} isbn */
export function chiffresIsbn(isbn) {
  const chiffres = (isbn ?? "").replace(/[\s-]/g, "");
  if (!/^97[89]\d{10}$/.test(chiffres)) return null;
  const somme = [...chiffres].reduce((a, c, i) => a + Number(c) * (i % 2 ? 3 : 1), 0);
  return somme % 10 === 0 ? chiffres : null;
}

/** Les 95 modules d'un EAN-13 : « 1 » pour une barre, « 0 » pour un blanc. @param {string} chiffres treize chiffres */
export function ean13(chiffres) {
  const n = [...chiffres].map(Number);
  const parites = PARITES[n[0] ?? 0] ?? "LLLLLL";
  const gauche = n.slice(1, 7).map((c, i) => (parites[i] === "L" ? L[c] ?? "" : [...inverse(L[c] ?? "")].reverse().join("")));
  const droite = n.slice(7).map((c) => inverse(L[c] ?? ""));
  return `101${gauche.join("")}01010${droite.join("")}101`;
}

/**
 * Le code-barres d'un ISBN, en SVG : barres noires sur fond blanc, zones de silence comprises, chiffres dessous.
 * @param {string} isbn @returns {string | null} null si l'ISBN n'est pas valide
 */
export function codeBarres(isbn) {
  const chiffres = chiffresIsbn(isbn);
  if (!chiffres) return null;
  const modules = ean13(chiffres);
  // Largeur nominale d'un module : 0,33 mm ; 11 modules de silence à gauche, 7 à droite.
  const [m, gauche, hauteur] = [0.33, 11, 22.85];
  const barres = [...modules].flatMap((b, i) => (b === "1" ? [`<rect x="${((gauche + i) * m).toFixed(2)}" y="3" width="${m}" height="${hauteur - (i < 3 || (i >= 45 && i < 50) || i >= 92 ? 0 : 1.6)}"/>`] : []));
  // Les barres de garde, au début, au milieu et à la fin, descendent plus bas que les autres.
  const largeur = (gauche + 95 + 7) * m;
  const texte = (/** @type {number} */ x, /** @type {string} */ t) => `<text x="${x.toFixed(2)}" y="${hauteur + 5.2}" font-family="Arial, Helvetica, sans-serif" font-size="3.1" text-anchor="middle">${t}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${largeur.toFixed(2)} ${hauteur + 7}" width="${largeur.toFixed(2)}mm" height="${hauteur + 7}mm" role="img" aria-label="Code-barres de l'ISBN ${chiffres}">`
    + `<rect width="100%" height="100%" fill="#fff"/><g fill="#000">${barres.join("")}`
    + `<text x="${(largeur / 2).toFixed(2)}" y="2.3" font-family="Arial, Helvetica, sans-serif" font-size="2.4" text-anchor="middle">ISBN ${isbnLisible(isbn)}</text>`
    + texte(gauche * m - 2.2, chiffres[0] ?? "") + texte((gauche + 3 + 21) * m, chiffres.slice(1, 7)) + texte((gauche + 50 + 21) * m, chiffres.slice(7))
    + "</g></svg>";
}

/** Un ISBN tel que l'auteur l'a saisi s'il a des tirets, sinon avec le préfixe détaché. @param {string} isbn */
export const isbnLisible = (isbn) => (/[-\s]/.test(isbn.trim()) ? isbn.trim() : isbn.replace(/^(97[89])(\d+)$/, "$1-$2"));
