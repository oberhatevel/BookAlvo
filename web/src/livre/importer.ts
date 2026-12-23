import type { Source } from "../../../src/index.ts";
import type { Bloc } from "./Livre.ts";

// Les fichiers sont lus dans le navigateur ; l'original n'est jamais envoyé.
const TAILLE_MAX = 40 * 1024 * 1024;
const CARACTERES_MAX = 1_400_000;

const extension = (f: File) => f.name.split(".").pop()?.toLowerCase();

export async function lireSource(fichier: File): Promise<Pick<Source, "texte" | "pages">> {
  verifierTaille(fichier);
  const type = extension(fichier);
  let contenu: Pick<Source, "texte" | "pages">;
  if (type === "pdf") contenu = await lirePdf(fichier);
  else if (type === "docx") {
    const { default: mammoth } = await import("mammoth");
    contenu = { texte: (await mammoth.extractRawText({ arrayBuffer: await fichier.arrayBuffer() })).value };
  } else if (type === "txt" || type === "md") contenu = { texte: await lireTexte(fichier) };
  else throw new Error("Formats acceptés : PDF, Word (.docx) et texte (.txt).");

  if (!contenu.texte.trim()) {
    throw new Error("Aucun texte trouvé. S'il s'agit d'un document numérisé, passez-le d'abord dans un logiciel de reconnaissance de texte.");
  }
  if (contenu.texte.length > CARACTERES_MAX) {
    throw new Error("Document trop long. Découpez-le en fichiers d'environ 200 000 mots au plus.");
  }
  return contenu;
}

async function lirePdf(fichier: File): Promise<Pick<Source, "texte" | "pages">> {
  const [pdfjs, { default: travailleur }] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = travailleur;
  const tache = pdfjs.getDocument({ data: new Uint8Array(await fichier.arrayBuffer()) });
  try {
    const pdf = await tache.promise;
    let texte = "";
    const pages: NonNullable<Source["pages"]> = [];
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

export interface ChapitreImporte {
  titre: string;
  blocs: Bloc[];
}

/** Un « Titre 1 » de Word commence un chapitre. */
export async function lireManuscrit(fichier: File): Promise<ChapitreImporte[]> {
  verifierTaille(fichier);
  const type = extension(fichier);
  const chapitres: ChapitreImporte[] = [];
  const courant = () => {
    if (!chapitres.length) chapitres.push({ titre: "Début", blocs: [] });
    return chapitres.at(-1)!;
  };
  if (type === "docx") {
    const { default: mammoth } = await import("mammoth");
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

function lireBloc(el: Element): Bloc {
  let texte = "";
  const marques: NonNullable<NonNullable<Bloc["forme"]>["marques"]> = [];
  const parcourir = (n: Node) => {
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
  return {
    texte,
    ...((style || marques.length) && { forme: { ...(style && { style }), ...(marques.length && { marques }) } }),
  };
}

function verifierTaille(f: File): void {
  if (f.size > TAILLE_MAX) throw new Error("Fichier trop volumineux : 40 Mo au plus.");
}

async function lireTexte(f: File): Promise<string> {
  const octets = await f.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(octets);
  } catch {
    return new TextDecoder("windows-1252").decode(octets);
  }
}
