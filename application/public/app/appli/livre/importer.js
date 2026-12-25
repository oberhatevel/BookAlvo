// Lecture des fichiers dans le navigateur : l'original n'est jamais envoyé.
/** @import { Source } from "../../src/index.js?v=dce1a697b5" */
/** @import { Bloc, ChapitreImporte } from "../types.d.ts" */

const TAILLE_MAX = 40 * 1024 * 1024;
const CARACTERES_MAX = 1_400_000;

const extension = (/** @type {File} */ f) => f.name.split(".").pop()?.toLowerCase();

/** @param {File} fichier @returns {Promise<Pick<Source, "texte" | "pages">>} */
export async function lireSource(fichier) {
  verifierTaille(fichier);
  const type = extension(fichier);
  /** @type {Pick<Source, "texte" | "pages">} */
  let contenu;
  if (type === "pdf") contenu = await lirePdf(fichier);
  else if (type === "docx") {
    const { default: mammoth } = await import("../bibliotheques/mammoth.js?v=dce1a697b5");
    contenu = { texte: (await mammoth.extractRawText({ arrayBuffer: await fichier.arrayBuffer() })).value };
  } else if (type === "txt" || type === "md") contenu = { texte: await lireTexte(fichier) };
  else throw new Error("Formats acceptés : PDF, Word (.docx) et texte (.txt).");

  if (!contenu.texte.trim()) {
    throw new Error("Aucun texte trouvé. S'il s'agit d'un document numérisé, passez-le d'abord dans un logiciel de reconnaissance de texte.");
  }
  if (contenu.texte.length > CARACTERES_MAX) throw new Error("Document trop long. Découpez-le en fichiers d'environ 200 000 mots au plus.");
  return contenu;
}

/** @param {File} fichier @returns {Promise<Pick<Source, "texte" | "pages">>} */
async function lirePdf(fichier) {
  const pdfjs = await import("../bibliotheques/pdf.js?v=dce1a697b5");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("../bibliotheques/pdf.worker.js", import.meta.url).href;
  const tache = pdfjs.getDocument({ data: new Uint8Array(await fichier.arrayBuffer()) });
  try {
    const pdf = await tache.promise;
    let texte = "";
    /** @type {NonNullable<Source["pages"]>} */
    const pages = [];
    for (let numero = 1; numero <= pdf.numPages; numero++) {
      pages.push({ numero, debut: texte.length });
      const { items } = await (await pdf.getPage(numero)).getTextContent();
      for (const item of items) if ("str" in item) texte += item.str + (item.hasEOL ? "\n" : "");
      texte += "\n\n";
    }
    return { texte, pages };
  } catch (e) {
    if (e instanceof Error && e.name === "PasswordException") throw new Error("Ce PDF est protégé par un mot de passe.");
    throw new Error("Ce PDF est illisible.");
  } finally {
    await tache.destroy();
  }
}

/** Un « Titre 1 » de Word commence un chapitre. @param {File} fichier @returns {Promise<ChapitreImporte[]>} */
export async function lireManuscrit(fichier) {
  verifierTaille(fichier);
  const type = extension(fichier);
  /** @type {ChapitreImporte[]} */
  const chapitres = [];
  const courant = () => {
    let dernier = chapitres.at(-1);
    if (!dernier) chapitres.push((dernier = { titre: "Début", blocs: [] }));
    return dernier;
  };
  if (type === "docx") {
    const { default: mammoth } = await import("../bibliotheques/mammoth.js?v=dce1a697b5");
    const { value } = await mammoth.convertToHtml({ arrayBuffer: await fichier.arrayBuffer() });
    const doc = new DOMParser().parseFromString(value, "text/html");
    for (const el of doc.querySelectorAll("h1,h2,h3,h4,h5,h6,p,li")) {
      if (el.matches("li") && el.querySelector("p")) continue;
      const bloc = lireBloc(el);
      if (!bloc.texte.trim()) continue;
      if (el.matches("h1")) chapitres.push({ titre: bloc.texte.trim().slice(0, 250), blocs: [] });
      else courant().blocs.push(bloc);
    }
  } else if (type === "txt" || type === "md") {
    for (const ligne of (await lireTexte(fichier)).split(/\r?\n/)) {
      if (/^# /.test(ligne)) chapitres.push({ titre: ligne.slice(2, 250).trim() || "Sans titre", blocs: [] });
      else if (ligne.trim()) courant().blocs.push({ texte: ligne });
    }
  } else throw new Error("Formats acceptés : Word (.docx) et texte (.txt).");
  if (!chapitres.length) throw new Error("Aucun texte trouvé dans ce fichier.");
  return chapitres;
}

/** @param {Element} el @returns {Bloc} */
function lireBloc(el) {
  let texte = "";
  /** @type {NonNullable<NonNullable<Bloc["forme"]>["marques"]>} */
  const marques = [];
  const parcourir = (/** @type {Node} */ n) => {
    if (n instanceof Text) texte += n.data.replace(/\s*\n\s*/g, " ");
    else if (n instanceof Element) {
      if (n.matches("ul,ol")) return;
      if (n.matches("br")) texte += " ";
      const de = texte.length;
      n.childNodes.forEach(parcourir);
      const type = n.matches("strong,b") ? "gras" : n.matches("em,i") ? "italique" : undefined;
      if (type && texte.length > de) marques.push({ de, a: texte.length, type });
    }
  };
  el.childNodes.forEach(parcourir);
  const style = /^H/.test(el.tagName) ? "titre" : el.closest("li") ? "puce" : undefined;
  return { texte, ...((style || marques.length) && { forme: { ...(style && { style }), ...(marques.length && { marques }) } }) };
}

/** @param {File} f */
function verifierTaille(f) {
  if (f.size > TAILLE_MAX) throw new Error("Fichier trop volumineux : 40 Mo au plus.");
}

/** @param {File} f */
async function lireTexte(f) {
  const octets = await f.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(octets);
  } catch {
    return new TextDecoder("windows-1252").decode(octets);
  }
}
