// Exports : texte brut, Word, EPUB et mise en page pour PDF, créés dans le navigateur.
import { debutsDeSection, SEPARATEUR } from "./sections.js";
import { lireImage } from "./images.js";
import { chiffresIsbn, codeBarres, isbnLisible } from "./isbn.js";
import { STYLE_LIVRE, epub, xml } from "./epub.js";
/** @import { Passage } from "../../src/index.js" */
/** @import { Livre } from "./livre.js" */

/** @param {Blob} contenu @param {string} nom */
function telecharger(contenu, nom) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(contenu);
  a.download = nom;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

const nomFichier = (/** @type {Livre} */ livre) => livre.projet.titre.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 100) || "livre";

/**
 * Le livre en texte brut. Entre deux sections : leur nom si l'auteur le demande, « *** » sinon.
 * @param {Livre} livre @param {{ sections?: boolean }} [options]
 */
export function texteDuLivre(livre, options = {}) {
  return livre.chapitres.map((c) => {
    const sections = livre.projet.plansDetailles?.[c.id]?.sections ?? [];
    /** @type {Map<string, number>} */
    const de = new Map();
    sections.forEach((s, i) => (s.passageIds ?? []).forEach((id) => de.set(id, i)));
    /** @type {number | undefined} */
    let courante;
    const blocs = [`# ${c.titre}`];
    if (c.citation?.trim()) blocs.push(`> ${c.citation.trim().replace(/\n/g, "\n> ")}${c.citationAuteur?.trim() ? `\n> — ${c.citationAuteur.trim()}` : ""}`);
    livre.moteur.passagesDuChapitre(livre.id, c.id).filter((p) => p.texte.trim()).forEach((p, rang) => {
      const section = de.get(p.id);
      if (section !== undefined && section !== courante) {
        if (options.sections) blocs.push(`## ${section + 1}. ${sections[section]?.titre ?? ""}`.trim());
        else if (rang > 0) blocs.push(SEPARATEUR);
        courante = section;
      }
      blocs.push(p.texte);
    });
    return blocs.join("\n\n");
  }).join("\n\n\n");
}

/** Copie de secours, sans dépendre du serveur. @param {Livre} livre @param {{ sections?: boolean }} [options] */
export function exporterTexte(livre, options = {}) {
  livre.vider();
  const texte = texteDuLivre(livre, options);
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
  const d = await import("../bibliotheques/docx.js");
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
      ...(c.citation?.trim() ? [
        new d.Paragraph({ alignment: d.AlignmentType.RIGHT, indent: { left: 2880 }, spacing: { after: c.citationAuteur?.trim() ? 0 : 480 }, children: [new d.TextRun({ text: c.citation.trim(), italics: true })] }),
        ...(c.citationAuteur?.trim() ? [new d.Paragraph({ alignment: d.AlignmentType.RIGHT, indent: { left: 2880 }, spacing: { after: 480 }, text: c.citationAuteur.trim() })] : []),
      ] : []),
      ...((debuts) => livre.moteur.passagesDuChapitre(livre.id, c.id).filter((p) => p.texte.trim() || illustration(p)).flatMap((p) => [
        ...(debuts.has(p.id) ? [new d.Paragraph({ text: SEPARATEUR, alignment: d.AlignmentType.CENTER, spacing: { before: 240, after: 240 } })] : []),
        ...[paragraphe(p)].flat(),
      ]))(debutsDuChapitre(livre, c.id)),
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

/** Les paragraphes devant lesquels « *** » sépare deux sections, parmi ceux qui paraissent. @param {Livre} livre @param {string} chapitreId */
const debutsDuChapitre = (livre, chapitreId) => debutsDeSection(livre.projet.plansDetailles?.[chapitreId]?.sections,
  livre.moteur.passagesDuChapitre(livre.id, chapitreId).filter((p) => p.texte.trim() || illustration(p)).map((p) => p.id));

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
    if (c.citation?.trim()) blocs.push(`<blockquote class="epigraphe"><p>${xml(c.citation.trim())}</p>${c.citationAuteur?.trim() ? `<footer>${xml(c.citationAuteur.trim())}</footer>` : ""}</blockquote>`);
    const debuts = debutsDuChapitre(livre, c.id);
    for (const p of livre.moteur.passagesDuChapitre(livre.id, c.id).filter((x) => x.texte.trim() || illustration(x))) {
      const style = p.forme?.style;
      if (debuts.has(p.id)) { fermerPuces(); blocs.push(`<p class="scene">${SEPARATEUR}</p>`); }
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

/**
 * La page de mentions légales, d'après ce que l'auteur a déclaré. Vide s'il n'a rien déclaré.
 * @param {Livre} livre @param {"papier" | "numerique"} support
 */
export function mentionsLegales(livre, support) {
  const e = livre.projet.edition ?? {};
  const isbn = (support === "papier" ? e.isbnPapier : e.isbnNumerique)?.trim();
  const lignes = [
    e.auteur?.trim() && `© ${new Date().getFullYear()} ${e.auteur.trim()}. Tous droits réservés.`,
    isbn && `ISBN : ${isbnLisible(isbn)}`,
    e.depotLegal?.trim() && `Dépôt légal : ${e.depotLegal.trim()}`,
    support === "papier" && e.imprimeur?.trim() && `Imprimé par ${e.imprimeur.trim()}`,
    support === "papier" && e.prix?.trim() && `Prix : ${e.prix.trim()}`,
  ].filter((l) => typeof l === "string");
  return lignes.length ? `<section class="mentions" epub:type="copyright-page">\n${lignes.map((l) => `<p>${xml(l)}</p>`).join("\n")}\n</section>` : "";
}

/** @param {Livre} livre @param {OptionsExport} [options] */
export async function exporterEpub(livre, options = {}) {
  await livre.toutControler();
  const { blob, type } = await couverture(livre, options);
  const fichier = epub({ id: livre.id, titre: livre.projet.titre, ...(options.auteur?.trim() ? { auteur: options.auteur.trim() } : {}),
    couverture: { donnees: new Uint8Array(await blob.arrayBuffer()), type },
    images: await Promise.all([...await illustrations(livre)].map(async ([id, image]) => ({ nom: `images/${id}.jpg`, donnees: new Uint8Array(await image.arrayBuffer()) }))),
    ...(mentionsLegales(livre, "numerique") && { mentions: mentionsLegales(livre, "numerique") }),
    ...(chiffresIsbn(livre.projet.edition?.isbnNumerique) && { isbn: String(chiffresIsbn(livre.projet.edition?.isbnNumerique)) }),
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
section.chapitre, nav, .titre-livre, .mentions { break-before: page; }
.mentions { margin-top: 0; padding-top: 120%; }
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
${mentionsLegales(livre, "papier").replace(/ epub:type="[^"]*"/g, "")}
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
  await imprimer(documentImprimable(livre, { ...options, adresseCouverture, adresses }), nomFichier(livre));
}

/** Ouvre l'impression du navigateur sur un document. @param {string} html @param {string} nom le nom de fichier proposé */
async function imprimer(html, nom) {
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
    cadre.srcdoc = html;
    document.body.append(cadre);
  });
  document.title = nom;
  try {
    cadre.contentWindow?.focus();
    cadre.contentWindow?.print();
  } finally {
    window.focus();
    setTimeout(() => { document.title = titre; }, 1000);
  }
}

const ROGNES = /** @type {const} */ ({ a5: [148, 210], poche: [110, 180], a4: [210, 297] });
/** Épaisseur d'une page, en mm, selon le papier. Chaque imprimeur a ses valeurs : la sienne fait foi. */
export const PAPIERS = /** @type {const} */ ({ "0.0572": "Blanc 80 g (0,057 mm par page)", "0.0635": "Crème 80 g (0,064 mm par page)", "0.07": "Bouffant 90 g (0,070 mm par page)" });

/**
 * Les cotes de la couverture à plat, en mm : quatrième, dos, première, fonds perdus compris.
 * @param {Livre} livre @param {keyof typeof ROGNES} [format]
 */
export function cotesCouverture(livre, format = "a5") {
  const e = livre.projet.edition ?? {};
  const [largeur, hauteur] = ROGNES[format];
  const fond = e.fondPerdu ?? 3;
  const dos = Math.round((e.pages ?? 0) * (e.papier ?? 0.0572) * 10) / 10;
  return { largeur, hauteur, fond, dos, total: /** @type {[number, number]} */ ([Math.round((2 * (largeur + fond) + dos) * 10) / 10, hauteur + 2 * fond]) };
}

/**
 * La couverture à plat pour l'imprimeur : quatrième à gauche, dos au milieu, première à droite.
 * @param {Livre} livre @param {{ format?: keyof typeof ROGNES, adresseCouverture: string }} options
 */
export function documentCouverture(livre, options) {
  const e = livre.projet.edition ?? {};
  const { largeur, fond, dos, total } = cotesCouverture(livre, options.format);
  const barres = codeBarres(e.isbnPapier ?? "");
  const auteur = e.auteur?.trim();
  // Sous 8 mm, un titre au dos devient illisible et déborde au moindre décalage de pliage.
  const titreAuDos = dos >= 8;
  return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8"><title>${xml(livre.projet.titre)}</title>
<style>
@page { size: ${total[0]}mm ${total[1]}mm; margin: 0; }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
html, body { margin: 0; }
body { position: relative; width: ${total[0]}mm; height: ${total[1]}mm; overflow: hidden; background: #151F31; color: #FAF9F5; font-family: Georgia, "Times New Roman", serif; }
.quatrieme { position: absolute; left: 0; top: 0; width: ${largeur + fond}mm; height: 100%; padding: ${fond + 22}mm ${15}mm ${fond + 15}mm ${fond + 15}mm; }
.quatrieme p { margin: 0 0 .8em; font-size: 11pt; line-height: 1.5; white-space: pre-line; }
.quatrieme .pied { position: absolute; left: ${fond + 15}mm; right: 15mm; bottom: ${fond + 12}mm; display: flex; justify-content: space-between; align-items: flex-end; }
.quatrieme .pied svg { display: block; background: #fff; padding: 1mm; box-sizing: content-box; }
.quatrieme .prix { font-size: 10pt; }
.dos { position: absolute; left: ${largeur + fond}mm; top: 0; width: ${dos}mm; height: 100%; display: flex; align-items: center; justify-content: center; }
.dos span { writing-mode: vertical-rl; transform: rotate(180deg); white-space: nowrap; font-size: ${Math.min(14, Math.max(7, dos * 1.5)).toFixed(1)}pt; font-weight: bold; }
.premiere { position: absolute; left: ${largeur + fond + dos}mm; top: 0; width: ${largeur + fond}mm; height: 100%; }
.premiere img { display: block; width: 100%; height: 100%; object-fit: cover; }
</style></head><body>
<section class="quatrieme">${(e.quatrieme ?? "").trim() ? `<p>${xml((e.quatrieme ?? "").trim())}</p>` : ""}<div class="pied"><span class="prix">${e.prix?.trim() ? xml(e.prix.trim()) : ""}</span>${barres ?? ""}</div></section>
<section class="dos">${titreAuDos ? `<span>${xml(livre.projet.titre)}${auteur ? ` · ${xml(auteur)}` : ""}</span>` : ""}</section>
<section class="premiere"><img src="${options.adresseCouverture}" alt="Première de couverture : ${xml(livre.projet.titre)}"></section>
</body></html>`;
}

/**
 * Ouvre l'impression du navigateur sur la couverture à plat, à enregistrer en PDF pour l'imprimeur.
 * @param {Livre} livre @param {OptionsExport} [options]
 */
export async function exporterCouverture(livre, options = {}) {
  if (!livre.projet.edition?.pages) throw new Error("Indiquez le nombre de pages du livre imprimé : il fixe la largeur du dos.");
  const { blob } = await couverture(livre, options);
  await imprimer(documentCouverture(livre, { ...(options.format && { format: options.format }), adresseCouverture: await enAdresse(blob) }), `${nomFichier(livre)}-couverture`);
}
