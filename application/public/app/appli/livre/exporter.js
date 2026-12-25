// Exports : texte brut, Word, EPUB et mise en page pour PDF, créés dans le navigateur.
import { STYLE_LIVRE, epub, xml } from "./epub.js?v=db5fd96da4";
/** @import { Passage } from "../../src/index.js?v=db5fd96da4" */
/** @import { Livre } from "./livre.js?v=db5fd96da4" */

/** @param {Blob} contenu @param {string} nom */
function telecharger(contenu, nom) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(contenu);
  a.download = nom;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

const nomFichier = (/** @type {Livre} */ livre) => livre.projet.titre.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 100) || "livre";

/** Copie de secours, sans dépendre du serveur. @param {Livre} livre */
export function exporterTexte(livre) {
  livre.vider();
  const texte = livre.chapitres
    .map((c) => [`# ${c.titre}`, ...livre.moteur.passagesDuChapitre(livre.id, c.id).map((p) => p.texte)].join("\n\n"))
    .join("\n\n\n");
  telecharger(new Blob([texte], { type: "text/plain;charset=utf-8" }), `${nomFichier(livre)}.txt`);
}

/**
 * Notes de bas de page : preuves à jour, issues de sources que l'auteur a rendues publiques.
 * @param {Livre} livre
 * @param {string} passageId
 * @returns {{ position: number, texte: string }[]}
 */
export function notesDuPassage(livre, passageId) {
  return livre.moteur.enonces(livre.id).flatMap((e) => {
    const verdict = livre.moteur.verdict(e.id);
    if (e.passageId !== passageId || e.obsolete || !verdict || verdict.aReexaminer || verdict.valeur !== "compatible") return [];
    const citations = verdict.liens.filter((l) => l.relation === "soutient").flatMap((l) => {
      const reference = livre.moteur.reference(l.referenceId);
      const source = livre.sources.find((s) => s.id === reference.sourceId);
      if (!source?.publique) return [];
      const page = reference.localisation?.page;
      return [page === undefined ? source.nom : `${source.nom}, p. ${page}`];
    });
    return citations.length ? [{ position: e.fin, texte: `${[...new Set(citations)].join(" ; ")}.` }] : [];
  });
}

/** @param {Livre} livre */
export async function exporterWord(livre) {
  // Une preuve périmée ne donne pas de note : on refait d'abord les contrôles.
  await livre.toutControler();
  const d = await import("../bibliotheques/docx.js?v=db5fd96da4");
  /** @type {Record<number, { children: InstanceType<typeof d.Paragraph>[] }>} */
  const notes = {};
  let numero = 0;

  const paragraphe = (/** @type {Passage} */ p) => {
    const marques = p.forme?.marques ?? [];
    const duPassage = notesDuPassage(livre, p.id);
    const coupures = [0, p.texte.length, ...marques.flatMap((m) => [m.de, m.a]), ...duPassage.map((n) => n.position)];
    const bornes = [...new Set(coupures)].filter((b) => b <= p.texte.length).sort((a, b) => a - b);
    const morceaux = bornes.flatMap((fin, i) => {
      const debut = bornes[i - 1];
      const porte = (/** @type {string} */ type) => debut !== undefined && marques.some((m) => m.type === type && m.de <= debut && m.a >= fin);
      return [
        ...(debut === undefined ? [] : [new d.TextRun({ text: p.texte.slice(debut, fin), bold: porte("gras"), italics: porte("italique"), strike: porte("barre"), ...(porte("surligne") && { highlight: "yellow" }) })]),
        ...duPassage.filter((n) => n.position === fin).map((n) => {
          notes[++numero] = { children: [new d.Paragraph(n.texte)] };
          return new d.FootnoteReferenceRun(numero);
        }),
      ];
    });
    const style = p.forme?.style;
    return new d.Paragraph({
      children: morceaux,
      spacing: { after: 160, line: 300 },
      ...(style === "titre" && { heading: d.HeadingLevel.HEADING_2 }),
      ...(style === "puce" && { bullet: { level: 0 } }),
      ...(style === "citation" && { indent: { left: 720, right: 720 } }),
      ...(style === "scene" && { alignment: d.AlignmentType.CENTER }),
    });
  };

  const children = [
    new d.Paragraph({ text: livre.projet.titre, heading: d.HeadingLevel.TITLE }),
    ...livre.chapitres.flatMap((c) => [
      new d.Paragraph({ text: c.titre, heading: d.HeadingLevel.HEADING_1, pageBreakBefore: true }),
      ...livre.moteur.passagesDuChapitre(livre.id, c.id).filter((p) => p.texte.trim()).map(paragraphe),
    ]),
  ];
  const document = new d.Document({
    title: livre.projet.titre,
    creator: "",
    styles: { default: { document: { run: { font: "Georgia", size: 23, language: { value: "fr-FR" } } } } },
    footnotes: notes,
    sections: [{ children }],
  });
  telecharger(await d.Packer.toBlob(document), `${nomFichier(livre)}.docx`);
}

/**
 * Le livre en XHTML, chapitre par chapitre : mise en forme conservée, sources publiques en notes de fin de chapitre.
 * Sert à l'EPUB comme au PDF.
 * @param {Livre} livre
 * @returns {{ titre: string, xhtml: string }[]}
 */
export function chapitresEnXhtml(livre) {
  let numero = 0;
  const BALISES = /** @type {const} */ ({ gras: "strong", italique: "em", barre: "s", surligne: "mark" });
  return livre.chapitres.map((c, indice) => {
    /** @type {string[]} */
    const notes = [];
    /** @param {Passage} p */
    const contenu = (p) => {
      const marques = p.forme?.marques ?? [];
      const duPassage = notesDuPassage(livre, p.id);
      const bornes = [...new Set([0, p.texte.length, ...marques.flatMap((m) => [m.de, m.a]), ...duPassage.map((n) => n.position)])].filter((b) => b <= p.texte.length).sort((a, b) => a - b);
      return bornes.map((fin, i) => {
        const debut = bornes[i - 1];
        let morceau = debut === undefined ? "" : xml(p.texte.slice(debut, fin));
        if (debut !== undefined) for (const [type, balise] of Object.entries(BALISES)) if (marques.some((m) => m.type === type && m.de <= debut && m.a >= fin)) morceau = `<${balise}>${morceau}</${balise}>`;
        return morceau + duPassage.filter((n) => n.position === fin).map((n) => {
          numero++;
          notes.push(`<aside epub:type="footnote" role="doc-footnote" id="note-${numero}"><p><a href="#appel-${numero}">${numero}.</a> ${xml(n.texte)}</p></aside>`);
          return `<a epub:type="noteref" role="doc-noteref" href="#note-${numero}" id="appel-${numero}"><sup>${numero}</sup></a>`;
        }).join("");
      }).join("");
    };
    /** @type {string[]} */
    const blocs = [];
    /** @type {string[]} */
    let puces = [];
    const fermerPuces = () => { if (puces.length) blocs.push(`<ul>\n${puces.join("\n")}\n</ul>`); puces = []; };
    for (const p of livre.moteur.passagesDuChapitre(livre.id, c.id).filter((x) => x.texte.trim())) {
      const style = p.forme?.style;
      if (style === "puce") { puces.push(`<li>${contenu(p)}</li>`); continue; }
      fermerPuces();
      blocs.push(style === "titre" ? `<h2>${contenu(p)}</h2>` : style === "citation" ? `<blockquote><p>${contenu(p)}</p></blockquote>` : style === "scene" ? `<p class="scene">${contenu(p)}</p>` : `<p>${contenu(p)}</p>`);
    }
    fermerPuces();
    if (notes.length) blocs.push(`<section class="notes" epub:type="footnotes" role="doc-endnotes" aria-labelledby="notes-${indice + 1}"><h2 id="notes-${indice + 1}">Notes</h2>\n${notes.join("\n")}\n</section>`);
    return { titre: c.titre, xhtml: blocs.join("\n") };
  });
}

/** @param {Livre} livre @param {{ auteur?: string }} [options] */
export async function exporterEpub(livre, options = {}) {
  await livre.toutControler();
  const fichier = epub({ id: livre.id, titre: livre.projet.titre, ...(options.auteur?.trim() ? { auteur: options.auteur.trim() } : {}), chapitres: chapitresEnXhtml(livre) });
  telecharger(new Blob([fichier], { type: "application/epub+zip" }), `${nomFichier(livre)}.epub`);
}

export const FORMATS_PDF = /** @type {const} */ ({ a5: "A5 (livre)", poche: "Poche 11 × 18 cm", a4: "A4 (manuscrit)" });
const PAGES = { a5: ["148mm 210mm", "20mm 17mm 22mm", "11pt"], poche: ["110mm 180mm", "16mm 13mm 18mm", "10pt"], a4: ["210mm 297mm", "25mm 25mm 28mm", "12pt"] };

/**
 * Le livre mis en page pour l'impression : c'est le navigateur qui en fait un PDF.
 * @param {Livre} livre @param {{ auteur?: string, format?: keyof typeof FORMATS_PDF }} [options]
 */
export function documentImprimable(livre, options = {}) {
  const [taille, marges, corps] = PAGES[options.format ?? "a5"];
  const auteur = options.auteur?.trim();
  const chapitres = chapitresEnXhtml(livre);
  return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8"><title>${xml(livre.projet.titre)}</title>
<style>
@page { size: ${taille}; margin: ${marges}; @bottom-center { content: counter(page); font: 9pt Georgia, serif; } }
@page :first { @bottom-center { content: none; } }
html { font-size: ${corps}; }
${STYLE_LIVRE}
body { margin: 0; }
section.chapitre, nav { break-before: page; }
h1, h2 { break-after: avoid; }
p { orphans: 2; widows: 2; }
.titre-livre { margin-top: 35%; }
nav a { color: inherit; text-decoration: none; }
a { color: inherit; text-decoration: none; }
</style></head><body>
<section class="titre-livre"><h1>${xml(livre.projet.titre)}</h1>${auteur ? `<p>${xml(auteur)}</p>` : ""}</section>
<nav><h1>Sommaire</h1><ol>${chapitres.map((c, i) => `<li><a href="#chapitre-${i + 1}">${xml(c.titre)}</a></li>`).join("")}</ol></nav>
${chapitres.map((c, i) => `<section class="chapitre" id="chapitre-${i + 1}"><h1>${xml(c.titre)}</h1>\n${c.xhtml.replace(/ epub:type="[^"]*"/g, "")}\n</section>`).join("\n")}
</body></html>`;
}

/**
 * Ouvre l'impression du navigateur sur le livre mis en page : l'auteur y choisit « Enregistrer au format PDF ».
 * @param {Livre} livre @param {{ auteur?: string, format?: keyof typeof FORMATS_PDF }} [options]
 */
export async function exporterPdf(livre, options = {}) {
  await livre.toutControler();
  document.querySelector("iframe.impression")?.remove();
  const cadre = document.createElement("iframe");
  cadre.className = "impression";
  cadre.title = "Livre mis en page pour le PDF";
  cadre.setAttribute("aria-hidden", "true");
  cadre.style.cssText = "position: fixed; width: 0; height: 0; border: 0; visibility: hidden;";
  // Le titre de la page devient le nom du fichier proposé par le navigateur.
  const titre = document.title;
  await new Promise((pret) => {
    cadre.onload = () => pret(null);
    cadre.srcdoc = documentImprimable(livre, options);
    document.body.append(cadre);
  });
  document.title = nomFichier(livre);
  try {
    cadre.contentWindow?.focus();
    cadre.contentWindow?.print();
  } finally {
    window.focus();
    setTimeout(() => { document.title = titre; }, 1000);
  }
}
