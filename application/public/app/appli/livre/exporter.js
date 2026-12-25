// Exports : texte brut, Word, EPUB et mise en page pour PDF, créés dans le navigateur.
import { lireImage } from "./images.js?v=5ab0979636";
import { STYLE_LIVRE, epub, xml } from "./epub.js?v=5ab0979636";
/** @import { Passage } from "../../src/index.js?v=5ab0979636" */
/** @import { Livre } from "./livre.js?v=5ab0979636" */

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

/** L'illustration portée par un paragraphe, s'il en porte une. @param {Passage} p */
const illustration = (p) => (p.forme?.style === "image" ? p.forme.image : undefined);

/** Les illustrations placées dans le texte, lues sur le serveur. @param {Livre} livre @returns {Promise<Map<string, Blob>>} */
async function illustrations(livre) {
  const ids = [...new Set(livre.chapitres.flatMap((c) => livre.moteur.passagesDuChapitre(livre.id, c.id)).flatMap((p) => illustration(p)?.id ?? []))];
  return new Map(await Promise.all(ids.map(async (id) => /** @type {[string, Blob]} */ ([id, await lireImage(livre.id, id)]))));
}

/** @param {Blob} blob @returns {Promise<string>} */
const enAdresse = (blob) => new Promise((ok, echec) => {
  const lecteur = new FileReader();
  lecteur.onload = () => ok(String(lecteur.result));
  lecteur.onerror = () => echec(new Error("Une image n'a pas pu être lue."));
  lecteur.readAsDataURL(blob);
});

/** @param {Livre} livre */
export async function exporterWord(livre) {
  // Une preuve périmée ne donne pas de note : on refait d'abord les contrôles.
  await livre.toutControler();
  const d = await import("../bibliotheques/docx.js?v=5ab0979636");
  /** @type {Map<string, ArrayBuffer>} */
  const images = new Map(await Promise.all([...await illustrations(livre)].map(async ([id, blob]) => /** @type {[string, ArrayBuffer]} */ ([id, await blob.arrayBuffer()]))));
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
        ...(debut === undefined ? [] : [new d.TextRun({ text: p.texte.slice(debut, fin), bold: porte("gras"), italics: porte("italique"), strike: porte("barre"), ...(porte("souligne") && { underline: {} }), ...(porte("surligne") && { highlight: "yellow" }) })]),
        ...duPassage.filter((n) => n.position === fin).map((n) => {
          notes[++numero] = { children: [new d.Paragraph(n.texte)] };
          return new d.FootnoteReferenceRun(numero);
        }),
      ];
    });
    const style = p.forme?.style;
    const image = illustration(p);
    const donnees = image && images.get(image.id);
    if (image && donnees) {
      // Au plus la largeur utile d'une page A4, sans agrandir.
      const echelle = Math.min(1, 440 / image.largeur, 560 / image.hauteur);
      return [
        new d.Paragraph({ alignment: d.AlignmentType.CENTER, keepNext: true, spacing: { before: 240, after: 80 },
          children: [new d.ImageRun({ type: "jpg", data: donnees, transformation: { width: Math.round(image.largeur * echelle), height: Math.round(image.hauteur * echelle) }, altText: { name: "Illustration", title: "Illustration", description: p.texte.trim() || "Illustration" } })] }),
        ...(p.texte.trim() ? [new d.Paragraph({ children: morceaux, alignment: d.AlignmentType.CENTER, spacing: { after: 240 } })] : []),
      ];
    }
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
      ...livre.moteur.passagesDuChapitre(livre.id, c.id).filter((p) => p.texte.trim() || illustration(p)).flatMap(paragraphe),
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
 * @param {(id: string) => string} [adresse] l'adresse d'une illustration du texte
 * @returns {{ titre: string, xhtml: string }[]}
 */
export function chapitresEnXhtml(livre, adresse = (id) => `images/${id}.jpg`) {
  let numero = 0;
  const BALISES = /** @type {const} */ ({ gras: "strong", italique: "em", barre: "s", souligne: "u", surligne: "mark" });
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
    for (const p of livre.moteur.passagesDuChapitre(livre.id, c.id).filter((x) => x.texte.trim() || illustration(x))) {
      const style = p.forme?.style;
      const image = illustration(p);
      if (image) {
        fermerPuces();
        blocs.push(`<figure><img src="${xml(adresse(image.id))}" alt="${xml(p.texte.trim() || "Illustration")}"/>${p.texte.trim() ? `<figcaption>${contenu(p)}</figcaption>` : ""}</figure>`);
        continue;
      }
      if (style === "puce") { puces.push(`<li>${contenu(p)}</li>`); continue; }
      fermerPuces();
      blocs.push(style === "titre" ? `<h2>${contenu(p)}</h2>` : style === "citation" ? `<blockquote><p>${contenu(p)}</p></blockquote>` : style === "scene" ? `<p class="scene">${contenu(p)}</p>` : `<p>${contenu(p)}</p>`);
    }
    fermerPuces();
    if (notes.length) blocs.push(`<section class="notes" epub:type="footnotes" role="doc-endnotes" aria-labelledby="notes-${indice + 1}"><h2 id="notes-${indice + 1}">Notes</h2>\n${notes.join("\n")}\n</section>`);
    return { titre: c.titre, xhtml: blocs.join("\n") };
  });
}

/**
 * Un dessin de l'IA n'est affiché que s'il ne peut rien faire d'autre que dessiner. Même règle que sur le serveur.
 * @param {string} svg
 */
export const illustrationSure = (svg) => svg.length <= 40_000 && /^<svg\b[^>]*\bxmlns="http:\/\/www\.w3\.org\/2000\/svg"[^>]*>[\s\S]*<\/svg>$/.test(svg.trim())
  && !/<\s*\/?\s*(script|foreignObject|image|use|text|tspan|a|style|iframe|animate\w*|set|link|feImage)\b/i.test(svg)
  && !/\bon\w+\s*=|href\s*=|<!|<\?|&#|javascript:/i.test(svg) && !/url\(\s*["']?\s*(?!#)/i.test(svg);

/** @param {string} svg @returns {Promise<HTMLImageElement>} */
function dessin(svg) {
  if (!illustrationSure(svg)) return Promise.reject(new Error("Cette illustration ne peut pas être affichée."));
  const adresse = URL.createObjectURL(new Blob([svg.replace(/^<svg\b/, '<svg width="1600" height="2400"')], { type: "image/svg+xml" }));
  return new Promise((ok, echec) => {
    const image = new Image();
    image.onload = () => { URL.revokeObjectURL(adresse); ok(image); };
    image.onerror = () => { URL.revokeObjectURL(adresse); echec(new Error("Cette illustration ne peut pas être affichée.")); };
    image.src = adresse;
  });
}

/**
 * Couverture composée au format 2:3 : titre et nom d'auteur sur fond encre, ou sur l'illustration proposée par l'IA.
 * @param {string} titre @param {string} [auteur] @param {string} [illustration] le dessin vectoriel de l'IA
 * @returns {Promise<Blob>}
 */
export async function couvertureComposee(titre, auteur, illustration) {
  const fond = illustration ? await dessin(illustration) : null;
  const [largeur, hauteur] = [1600, 2400];
  const toile = Object.assign(document.createElement("canvas"), { width: largeur, height: hauteur });
  const c = /** @type {CanvasRenderingContext2D} */ (toile.getContext("2d"));
  c.fillStyle = "#151F31";
  c.fillRect(0, 0, largeur, hauteur);
  if (fond) {
    c.drawImage(fond, 0, 0, largeur, hauteur);
    // Bandeaux sombres : le titre et le nom d'auteur restent lisibles sur n'importe quel dessin.
    c.fillStyle = "rgb(21 31 49 / .82)";
    c.fillRect(0, 500, largeur, 680);
    if (auteur?.trim()) c.fillRect(0, hauteur - 470, largeur, 230);
  } else {
    c.strokeStyle = "#92EAC5";
    c.lineWidth = 6;
    c.strokeRect(90, 90, largeur - 180, hauteur - 180);
  }
  c.fillStyle = "#FAF9F5";
  c.textAlign = "center";
  // Le titre est coupé en lignes, puis réduit s'il en faut plus de six.
  let corps = 170;
  /** @type {string[]} */
  let lignes = [];
  do {
    c.font = `bold ${corps}px Georgia, "Times New Roman", serif`;
    lignes = [];
    for (const mot of titre.trim().split(/\s+/)) {
      const essai = lignes.length ? `${lignes[lignes.length - 1]} ${mot}` : mot;
      if (lignes.length && c.measureText(essai).width <= largeur - 360) lignes[lignes.length - 1] = essai;
      else lignes.push(mot);
    }
    corps -= 14;
  } while ((lignes.length > (fond ? 4 : 6) || lignes.some((l) => c.measureText(l).width > largeur - 320)) && corps > 60);
  const interligne = (corps + 14) * 1.25;
  lignes.forEach((l, i) => c.fillText(l, largeur / 2, 820 - ((lignes.length - 1) * interligne) / 2 + i * interligne));
  c.fillStyle = "#92EAC5";
  c.fillRect(largeur / 2 - 110, 820 + (lignes.length * interligne) / 2 + 30, 220, 6);
  if (auteur?.trim()) {
    c.fillStyle = "#FAF9F5";
    c.font = '72px Georgia, "Times New Roman", serif';
    c.fillText(auteur.trim(), largeur / 2, hauteur - 330, largeur - 360);
  }
  return await new Promise((ok, echec) => toile.toBlob((b) => (b ? ok(b) : echec(new Error("La couverture n'a pas pu être composée."))), "image/jpeg", 0.9));
}

/** @typedef {{ auteur?: string, format?: keyof typeof FORMATS_PDF, couverture?: "composee" | "image" | "ia" }} OptionsExport */

/** L'image de l'auteur, ou la couverture composée. @param {Livre} livre @param {OptionsExport} options */
async function couverture(livre, options) {
  const importee = options.couverture === "image" ? livre.projet.couverture?.imageId : undefined;
  if (options.couverture === "image" && !importee) throw new Error("Choisissez d'abord une image de couverture.");
  const image = importee ? await lireImage(livre.id, importee) : null;
  const illustration = options.couverture === "ia" ? livre.projet.couverture?.svg : undefined;
  if (options.couverture === "ia" && !illustration) throw new Error("Générez d'abord une illustration avec l'IA.");
  const blob = image ?? await couvertureComposee(livre.projet.titre, options.auteur, illustration);
  return { blob, type: /** @type {"image/jpeg" | "image/png"} */ (blob.type === "image/png" ? "image/png" : "image/jpeg") };
}

/** @param {Livre} livre @param {OptionsExport} [options] */
export async function exporterEpub(livre, options = {}) {
  await livre.toutControler();
  const { blob, type } = await couverture(livre, options);
  const fichier = epub({ id: livre.id, titre: livre.projet.titre, ...(options.auteur?.trim() ? { auteur: options.auteur.trim() } : {}),
    couverture: { donnees: new Uint8Array(await blob.arrayBuffer()), type },
    images: await Promise.all([...await illustrations(livre)].map(async ([id, image]) => ({ nom: `images/${id}.jpg`, donnees: new Uint8Array(await image.arrayBuffer()) }))),
    chapitres: chapitresEnXhtml(livre) });
  telecharger(new Blob([fichier], { type: "application/epub+zip" }), `${nomFichier(livre)}.epub`);
}

export const FORMATS_PDF = /** @type {const} */ ({ a5: "A5 (livre)", poche: "Poche 11 × 18 cm", a4: "A4 (manuscrit)" });
const PAGES = { a5: ["148mm 210mm", "20mm 17mm 22mm", "11pt"], poche: ["110mm 180mm", "16mm 13mm 18mm", "10pt"], a4: ["210mm 297mm", "25mm 25mm 28mm", "12pt"] };

/**
 * Le livre mis en page pour l'impression : c'est le navigateur qui en fait un PDF.
 * @param {Livre} livre @param {OptionsExport & { adresseCouverture?: string, adresses?: Map<string, string> }} [options]
 */
export function documentImprimable(livre, options = {}) {
  const [taille, marges, corps] = PAGES[options.format ?? "a5"];
  const auteur = options.auteur?.trim();
  const chapitres = chapitresEnXhtml(livre, (id) => options.adresses?.get(id) ?? "");
  return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8"><title>${xml(livre.projet.titre)}</title>
<style>
@page { size: ${taille}; margin: ${marges}; @bottom-center { content: counter(page); font: 9pt Georgia, serif; } }
@page :first { @bottom-center { content: none; } }
html { font-size: ${corps}; }
${STYLE_LIVRE}
body { margin: 0; }
section.chapitre, nav, .titre-livre { break-before: page; }
@page couverture { margin: 0; @bottom-center { content: none; } }
section.couverture { page: couverture; margin: 0; }
section.couverture img { display: block; width: 100%; height: 100vh; max-width: none; max-height: none; object-fit: cover; }
h1, h2 { break-after: avoid; }
p { orphans: 2; widows: 2; }
.titre-livre { margin-top: 35%; }
nav a { color: inherit; text-decoration: none; }
a { color: inherit; text-decoration: none; }
</style></head><body>
${options.adresseCouverture ? `<section class="couverture"><img src="${options.adresseCouverture}" alt="Couverture : ${xml(livre.projet.titre)}"></section>` : ""}
<section class="titre-livre"><h1>${xml(livre.projet.titre)}</h1>${auteur ? `<p>${xml(auteur)}</p>` : ""}</section>
<nav><h1>Sommaire</h1><ol>${chapitres.map((c, i) => `<li><a href="#chapitre-${i + 1}">${xml(c.titre)}</a></li>`).join("")}</ol></nav>
${chapitres.map((c, i) => `<section class="chapitre" id="chapitre-${i + 1}"><h1>${xml(c.titre)}</h1>\n${c.xhtml.replace(/ epub:type="[^"]*"/g, "")}\n</section>`).join("\n")}
</body></html>`;
}

/**
 * Ouvre l'impression du navigateur sur le livre mis en page : l'auteur y choisit « Enregistrer au format PDF ».
 * @param {Livre} livre @param {OptionsExport} [options]
 */
export async function exporterPdf(livre, options = {}) {
  await livre.toutControler();
  const { blob } = await couverture(livre, options);
  const adresseCouverture = await enAdresse(blob);
  const adresses = new Map(await Promise.all([...await illustrations(livre)].map(async ([id, image]) => /** @type {[string, string]} */ ([id, await enAdresse(image)]))));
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
    cadre.srcdoc = documentImprimable(livre, { ...options, adresseCouverture, adresses });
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
