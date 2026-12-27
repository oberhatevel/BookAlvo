// Fabrication d'un EPUB 3 dans le navigateur, sans bibliothèque : une archive ZIP sans compression et les fichiers du livre.
// Module sans interface : il se teste seul.

/** @typedef {{ titre: string, xhtml: string }} ChapitreEpub le corps du chapitre, en XHTML valide, sans son titre */
/** @typedef {{ nom: string, donnees: Uint8Array }} ImageEpub une illustration JPEG, nommée comme dans le XHTML (`images/….jpg`) */
/** @typedef {{ donnees: Uint8Array, type: "image/jpeg" | "image/png" }} Couverture */
/** @typedef {{ id: string, titre: string, auteur?: string, langue?: string, modifieLe?: string, couverture?: Couverture, images?: ImageEpub[], mentions?: string, isbn?: string, chapitres: ChapitreEpub[] }} LivreEpub */

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
/** @param {Uint8Array} octets */
function crc32(octets) {
  let c = 0xffffffff;
  for (const o of octets) c = (TABLE[(c ^ o) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Archive ZIP sans compression : l'ordre des fichiers est conservé, comme l'exige l'EPUB pour « mimetype ».
 * @param {{ nom: string, contenu: string | Uint8Array }[]} fichiers
 * @returns {Uint8Array<ArrayBuffer>}
 */
export function zip(fichiers) {
  const encodeur = new TextEncoder();
  /** @type {Uint8Array[]} */
  const morceaux = [];
  /** @type {Uint8Array[]} */
  const repertoire = [];
  let position = 0;
  for (const f of fichiers) {
    const nom = encodeur.encode(f.nom);
    const donnees = typeof f.contenu === "string" ? encodeur.encode(f.contenu) : f.contenu;
    const crc = crc32(donnees);
    // Date fixe (1er janvier 2026) : deux exports du même texte donnent le même fichier.
    const commun = [0x0800, 0, 0, 0x5c21];
    const entete = new DataView(new ArrayBuffer(30));
    entete.setUint32(0, 0x04034b50, true);
    entete.setUint16(4, 20, true);
    commun.forEach((v, i) => entete.setUint16(6 + i * 2, v, true));
    entete.setUint32(14, crc, true);
    entete.setUint32(18, donnees.length, true);
    entete.setUint32(22, donnees.length, true);
    entete.setUint16(26, nom.length, true);
    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    central.setUint16(6, 20, true);
    commun.forEach((v, i) => central.setUint16(8 + i * 2, v, true));
    central.setUint32(16, crc, true);
    central.setUint32(20, donnees.length, true);
    central.setUint32(24, donnees.length, true);
    central.setUint16(28, nom.length, true);
    central.setUint32(42, position, true);
    morceaux.push(new Uint8Array(entete.buffer), nom, donnees);
    repertoire.push(new Uint8Array(central.buffer), nom);
    position += 30 + nom.length + donnees.length;
  }
  const taille = repertoire.reduce((a, m) => a + m.length, 0);
  const fin = new DataView(new ArrayBuffer(22));
  fin.setUint32(0, 0x06054b50, true);
  fin.setUint16(8, fichiers.length, true);
  fin.setUint16(10, fichiers.length, true);
  fin.setUint32(12, taille, true);
  fin.setUint32(16, position, true);
  const tout = [...morceaux, ...repertoire, new Uint8Array(fin.buffer)];
  const archive = new Uint8Array(tout.reduce((a, m) => a + m.length, 0));
  let ou = 0;
  for (const m of tout) { archive.set(m, ou); ou += m.length; }
  return archive;
}

/** Texte sûr dans du XML : caractères spéciaux échappés, caractères interdits retirés. @param {string} texte */
export const xml = (texte) => texte.replace(/[^\x09\x0A\x0D\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const STYLE_LIVRE = `body { font-family: Georgia, "Times New Roman", serif; line-height: 1.5; margin: 0 5%; }
h1 { font-size: 1.6em; line-height: 1.2; margin: 2em 0 1.5em; text-align: center; }
h2 { font-size: 1.2em; margin: 1.5em 0 .6em; }
p { margin: 0; text-indent: 1.2em; text-align: justify; hyphens: auto; -webkit-hyphens: auto; }
h1 + p, h2 + p, .scene + p, blockquote + p, ul + p { text-indent: 0; }
p.scene { text-align: center; text-indent: 0; margin: 1.2em 0; }
blockquote { margin: 1em 1.5em; }
blockquote p { text-indent: 0; }
blockquote.epigraphe { margin: 0 0 2.5em 35%; text-align: right; font-style: italic; }
blockquote.epigraphe p { text-align: right; hyphens: none; -webkit-hyphens: none; }
blockquote.epigraphe footer { font-style: normal; font-size: .9em; margin-top: .3em; }
blockquote.epigraphe + p { text-indent: 0; }
ul { margin: .8em 0; padding-left: 1.4em; }
mark { background: #fff3a3; }
.titre-livre { margin-top: 30%; text-align: center; }
.titre-livre h1 { font-size: 2em; margin: 0 0 1em; }
.titre-livre p { text-indent: 0; text-align: center; font-size: 1.2em; }
.notes { margin-top: 2.5em; border-top: 1px solid #999; padding-top: .8em; font-size: .9em; }
.notes h2 { font-size: 1em; }
.notes p, .notes aside { text-indent: 0; text-align: left; margin: .3em 0; }
figure { margin: 1.5em 0; text-align: center; break-inside: avoid; page-break-inside: avoid; }
figure img { max-width: 100%; max-height: 80vh; }
figcaption { font-size: .9em; font-style: italic; margin-top: .5em; }
section.couverture { margin: 0; text-align: center; }
section.couverture img { max-width: 100%; max-height: 100vh; }
.mentions { margin-top: 40%; font-size: .85em; }
.mentions p { text-indent: 0; text-align: left; margin: .4em 0; hyphens: none; -webkit-hyphens: none; }
nav ol { list-style: none; padding: 0; }
nav li { margin: .4em 0; }
`;

/** @param {string} langue @param {string} titre @param {string} corps */
const page = (langue, titre, corps) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${langue}" lang="${langue}">
<head><meta charset="UTF-8"/><title>${xml(titre)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body>
${corps}
</body>
</html>
`;

/**
 * @param {LivreEpub} livre
 * @returns {Uint8Array<ArrayBuffer>}
 */
export function epub(livre) {
  const langue = livre.langue ?? "fr";
  const auteur = livre.auteur?.trim();
  const modifie = (livre.modifieLe ? new Date(livre.modifieLe) : new Date()).toISOString().replace(/\.\d+Z$/, "Z");
  const image = livre.couverture && `couverture.${livre.couverture.type === "image/png" ? "png" : "jpg"}`;
  const nom = (/** @type {number} */ i) => `chapitre-${String(i + 1).padStart(3, "0")}.xhtml`;
  const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="identifiant" xml:lang="${langue}">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="identifiant">urn:uuid:${xml(livre.id)}</dc:identifier>${livre.isbn ? `\n    <dc:identifier>urn:isbn:${xml(livre.isbn)}</dc:identifier>` : ""}
    <dc:title>${xml(livre.titre)}</dc:title>
    <dc:language>${langue}</dc:language>${auteur ? `\n    <dc:creator>${xml(auteur)}</dc:creator>` : ""}
    <meta property="dcterms:modified">${modifie}</meta>${image ? '\n    <meta name="cover" content="image-couverture"/>' : ""}
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="style" href="style.css" media-type="text/css"/>
    <item id="titre" href="titre.xhtml" media-type="application/xhtml+xml"/>${livre.mentions ? '\n    <item id="mentions" href="mentions.xhtml" media-type="application/xhtml+xml"/>' : ""}${image ? `\n    <item id="image-couverture" href="${image}" media-type="${livre.couverture?.type}" properties="cover-image"/>\n    <item id="couverture" href="couverture.xhtml" media-type="application/xhtml+xml"/>` : ""}
${livre.chapitres.map((_, i) => `    <item id="c${i + 1}" href="${nom(i)}" media-type="application/xhtml+xml"/>`).join("\n")}${(livre.images ?? []).map((im, i) => `\n    <item id="image-${i + 1}" href="${xml(im.nom)}" media-type="image/jpeg"/>`).join("")}
  </manifest>
  <spine>${image ? '\n    <itemref idref="couverture"/>' : ""}
    <itemref idref="titre"/>${livre.mentions ? '\n    <itemref idref="mentions"/>' : ""}
    <itemref idref="nav"/>
${livre.chapitres.map((_, i) => `    <itemref idref="c${i + 1}"/>`).join("\n")}
  </spine>
</package>
`;
  return zip([
    { nom: "mimetype", contenu: "application/epub+zip" },
    { nom: "META-INF/container.xml", contenu: `<?xml version="1.0" encoding="UTF-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>\n` },
    { nom: "OEBPS/content.opf", contenu: opf },
    { nom: "OEBPS/style.css", contenu: STYLE_LIVRE },
    ...(image && livre.couverture ? [
      { nom: `OEBPS/${image}`, contenu: livre.couverture.donnees },
      { nom: "OEBPS/couverture.xhtml", contenu: page(langue, livre.titre, `<section class="couverture" epub:type="cover"><img src="${image}" alt="Couverture : ${xml(livre.titre)}"/></section>`) },
    ] : []),
    { nom: "OEBPS/titre.xhtml", contenu: page(langue, livre.titre, `<section class="titre-livre" epub:type="titlepage"><h1>${xml(livre.titre)}</h1>${auteur ? `<p>${xml(auteur)}</p>` : ""}</section>`) },
    ...(livre.mentions ? [{ nom: "OEBPS/mentions.xhtml", contenu: page(langue, "Mentions légales", livre.mentions) }] : []),
    { nom: "OEBPS/nav.xhtml", contenu: page(langue, "Sommaire", `<nav epub:type="toc" id="sommaire"><h1>Sommaire</h1><ol>\n${livre.chapitres.map((c, i) => `<li><a href="${nom(i)}">${xml(c.titre)}</a></li>`).join("\n")}\n</ol></nav>`) },
    ...(livre.images ?? []).map((im) => ({ nom: `OEBPS/${im.nom}`, contenu: im.donnees })),
    ...livre.chapitres.map((c, i) => ({ nom: `OEBPS/${nom(i)}`, contenu: page(langue, c.titre, `<section epub:type="chapter"><h1>${xml(c.titre)}</h1>\n${c.xhtml}\n</section>`) })),
  ]);
}
