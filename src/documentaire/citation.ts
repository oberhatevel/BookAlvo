/**
 * Vérification exacte des citations (R1).
 * Seules sont tolérées les différences d'espaces, de césures, de ligatures,
 * d'apostrophes et de guillemets. Mots, chiffres et casse doivent être identiques.
 */

export interface PositionCitation {
  debut: number;
  fin: number;
}

interface Normalise {
  texte: string;
  /** Pour chaque caractère normalisé, sa position de début et de fin dans l'original. */
  debuts: number[];
  fins: number[];
}

const EQUIVALENTS: Record<string, string> = {
  "’": "'", "‘": "'", "ʼ": "'",
  "“": '"', "”": '"', "„": '"', "«": '"', "»": '"',
  "ﬀ": "ff", "ﬁ": "fi", "ﬂ": "fl", "ﬃ": "ffi", "ﬄ": "ffl",
  "\u2010": "-", "\u2011": "-",
  "\u00AD": "", "\u200B": "", "\uFEFF": "",
};

/** `cesure` : supprimer (« exem-\nple ») ou garder (« porte-\nmonnaie ») le trait d'union. */
function normaliser(source: string, cesure: "supprimer" | "garder"): Normalise {
  const n: Normalise = { texte: "", debuts: [], fins: [] };
  const ajouter = (texte: string, debut: number, fin: number) => {
    for (const unite of texte.split("")) {
      n.texte += unite;
      n.debuts.push(debut);
      n.fins.push(fin);
    }
  };

  // Un caractère et ses accents combinés sont traités ensemble.
  for (const { 0: brut, index } of source.matchAll(/\s+|\P{M}\p{M}*|\p{M}+/gu)) {
    const fin = index + brut.length;
    if (/^\s/u.test(brut) && brut.trim() === "") {
      const coupe = /[\n\r]/.test(brut) && /\p{L}-$/u.test(n.texte) && /^\p{Ll}/u.test(source.slice(fin));
      if (coupe) {
        if (cesure === "supprimer") {
          n.texte = n.texte.slice(0, -1);
          n.debuts.pop();
          n.fins.pop();
        }
        continue;
      }
      // Espaces typographiques français : « 62 % » et « 62% » sont équivalents.
      const suivant = source[fin] ?? "";
      const precedent = source[index - 1] ?? "";
      if (/[%;:!?»]/.test(suivant) || precedent === "«") continue;
      ajouter(" ", index, fin);
    } else {
      ajouter(EQUIVALENTS[brut] ?? brut.normalize("NFC"), index, fin);
    }
  }
  return n;
}

/** Refuse un extrait qui coupe un mot ou un nombre : « 62 % » n'est pas dans « 162 % ». */
function bordsValides(texte: string, debut: number, fin: number): boolean {
  const avant = texte.slice(0, debut);
  const extrait = texte.slice(debut, fin);
  const apres = texte.slice(fin);
  const motCoupe = (a: string, b: string) =>
    /[\p{L}\p{N}]$/u.test(a) && /^[\p{L}\p{N}]/u.test(b);
  if (motCoupe(avant, extrait) || motCoupe(extrait, apres)) return false;

  const nombreCoupe = (a: string, b: string) =>
    // Décimale, ou signe séparé de son nombre.
    (/\d[.,]$/.test(a) && /^\d/.test(b)) ||
    (/\d$/.test(a) && /^[.,]\d/.test(b)) ||
    (/(^|[\s(])[-−]$/.test(a) && /^\d/.test(b)) ||
    // Milliers : « 1 200 ».
    (/(^|[^\d])\d{1,3}( \d{3})* $/.test(a) && /^\d{3}(?!\d)/.test(b)) ||
    (/(^|[^\d])\d{1,3}( \d{3})*$/.test(a) && /^ \d{3}(?!\d)/.test(b));
  return !nombreCoupe(avant, extrait) && !nombreCoupe(extrait, apres);
}

/** Toutes les positions de l'extrait dans le texte original ; liste vide s'il est absent. */
export function trouverCitation(source: string, extrait: string): PositionCitation[] {
  const positions = new Map<string, PositionCitation>();
  for (const cesure of ["supprimer", "garder"] as const) {
    const texte = normaliser(source, cesure);
    const recherche = normaliser(extrait.trim(), cesure).texte;
    if (!/[\p{L}\p{N}]/u.test(recherche)) return [];
    for (let i = texte.texte.indexOf(recherche); i !== -1; i = texte.texte.indexOf(recherche, i + 1)) {
      const j = i + recherche.length;
      if (!bordsValides(texte.texte, i, j)) continue;
      const position = { debut: texte.debuts[i]!, fin: texte.fins[j - 1]! };
      positions.set(`${position.debut}-${position.fin}`, position);
    }
  }
  return [...positions.values()].sort((a, b) => a.debut - b.debut);
}
