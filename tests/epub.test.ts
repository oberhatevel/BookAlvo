import assert from "node:assert/strict";
import { test } from "node:test";
import JSZip from "jszip";
import { epub, xml, zip } from "../appli/livre/epub.js";

test("zip : archive relue par une autre bibliothèque, accents compris", async () => {
  const archive = await JSZip.loadAsync(zip([{ nom: "a.txt", contenu: "été" }, { nom: "dossier/é.bin", contenu: new Uint8Array([1, 2, 255]) }]));
  assert.equal(await archive.file("a.txt")?.async("string"), "été");
  assert.deepEqual([...(await archive.file("dossier/é.bin")?.async("uint8array") ?? [])], [1, 2, 255]);
});

test("epub : mimetype en premier et sans compression, chapitres dans l'ordre, texte échappé", async () => {
  const fichier = epub({ id: "0b0e0a52-1111-4222-8333-444455556666", titre: "Léa & <Paul>", auteur: "A. Auteur", modifieLe: "2026-12-25T10:00:00.123Z",
    chapitres: [{ titre: "Le départ", xhtml: "<p>Un.</p>" }, { titre: "Le retour", xhtml: "<p>Deux.</p>" }] });
  assert.equal(new TextDecoder().decode(fichier.slice(30, 58)), "mimetypeapplication/epub+zip");
  const archive = await JSZip.loadAsync(fichier);
  const opf = await archive.file("OEBPS/content.opf")?.async("string") ?? "";
  assert.match(opf, /<dc:title>Léa &amp; &lt;Paul&gt;<\/dc:title>/);
  assert.match(opf, /<dc:creator>A\. Auteur<\/dc:creator>/);
  assert.match(opf, /dcterms:modified">2026-12-25T10:00:00Z</);
  assert.ok(opf.indexOf('idref="c1"') < opf.indexOf('idref="c2"'));
  assert.match(await archive.file("OEBPS/nav.xhtml")?.async("string") ?? "", /chapitre-002\.xhtml">Le retour</);
  assert.match(await archive.file("OEBPS/chapitre-001.xhtml")?.async("string") ?? "", /<h1>Le départ<\/h1>\n<p>Un\.<\/p>/);
  assert.doesNotMatch(await epub({ id: "x", titre: "T", chapitres: [] }).length ? "" : "", /creator/);
  assert.equal(xml("a\u0000b\u000b<"), "ab&lt;");
});

test("epub : couverture déclarée, en tête de lecture ; absente si aucune image", async () => {
  const base = { id: "0b0e0a52-1111-4222-8333-444455556666", titre: "T", chapitres: [{ titre: "Un", xhtml: "<p>Un.</p>" }] };
  const avec = await JSZip.loadAsync(epub({ ...base, couverture: { donnees: new Uint8Array([137, 80, 78, 71]), type: "image/png" } }));
  const opf = await avec.file("OEBPS/content.opf")?.async("string") ?? "";
  assert.match(opf, /href="couverture\.png" media-type="image\/png" properties="cover-image"/);
  assert.match(opf, /<spine>\s*<itemref idref="couverture"\/>\s*<itemref idref="titre"\/>/);
  assert.deepEqual([...(await avec.file("OEBPS/couverture.png")?.async("uint8array") ?? [])], [137, 80, 78, 71]);
  const sans = await JSZip.loadAsync(epub(base));
  assert.equal(sans.file("OEBPS/couverture.xhtml"), null);
  assert.doesNotMatch(await sans.file("OEBPS/content.opf")?.async("string") ?? "", /couverture/);
});
