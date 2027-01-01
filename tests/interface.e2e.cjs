/**
 * Parcours dans Chromium : interface compilée -> API (BOOKALVO_IA=simule) -> MySQL.
 * Nécessite Playwright. Lancer : npm run test:interface
 */
const assert = require("node:assert/strict");
const { mkdirSync, writeFileSync, readFileSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { chromium } = require("playwright");
const docx = require("docx");

const BASE = process.env.BOOKALVO_URL ?? "http://127.0.0.1:8000";
/** Adresse de l'application, si elle est assemblée ailleurs que sous « /app/ ». */
const APP = process.env.BOOKALVO_APP ?? "/app/";
const DOSSIER = process.env.CAPTURES ?? join(tmpdir(), "bookalvo-captures");
mkdirSync(DOSSIER, { recursive: true });

(async () => {
  const navigateur = await chromium.launch();
  const contexte = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: "fr-FR" });
  // Voix simulée : chaque phrase « dite » est notée, et se termine après un court délai.
  await contexte.addInitScript(() => {
    const dits = [];
    let minuterie;
    const voix = [{ voiceURI: "en", name: "English", lang: "en-US", localService: true }, { voiceURI: "fr-ligne", name: "Aline", lang: "fr-FR", localService: false },
      { voiceURI: "fr-locale", name: "Thomas", lang: "fr-FR", localService: true }, { voiceURI: "Google français", name: "Google français", lang: "fr-FR", localService: false }];
    Object.defineProperty(window, "__dits", { value: dits });
    Object.defineProperty(window, "__sansGoogle", { value: () => voix.pop() });
    window.SpeechSynthesisUtterance = class { constructor(texte) { this.text = texte; this.rate = 1; } };
    Object.defineProperty(window, "speechSynthesis", { configurable: true, value: {
      getVoices: () => voix,
      speak(u) { dits.push({ texte: u.text, vitesse: u.rate, voix: u.voice?.voiceURI }); minuterie = setTimeout(() => u.onend?.({}), 250); },
      cancel() { clearTimeout(minuterie); },
      addEventListener() {}, removeEventListener() {},
    } });
  });
  const page = await contexte.newPage();
  page.setDefaultTimeout(8000);
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  page.on("console", (m) => m.type() === "error" && !/status of (401|409|422|404)|ERR_INTERNET|ERR_FAILED/.test(m.text()) && erreurs.push(m.text()));
  const capture = (nom) => page.screenshot({ path: join(DOSSIER, `${nom}.png`) });
  const bouton = (nom, racine = page) => racine.getByRole("button", { name: nom, exact: true });
  const enregistre = () => page.locator(".sauvegarde.enregistre").waitFor();
  const editeur = page.locator(".manuscrit");
  const etape = (t) => console.log("-", t);

  try {
    // Fichiers d'essai
    const pdf = join(DOSSIER, "Enquete 2025.pdf");
    const p2 = await contexte.newPage();
    await p2.setContent(`<p>Introduction de l'enquête.</p><p style="break-before:page">Parmi les 100 dirigeants interrogés, 62 % utilisent un outil d'IA chaque semaine.</p>`);
    await p2.pdf({ path: pdf });
    await p2.close();
    const manuscrit = join(DOSSIER, "Roman.docx");
    writeFileSync(manuscrit, await docx.Packer.toBuffer(new docx.Document({ sections: [{ children: [
      new docx.Paragraph({ text: "Le départ", heading: docx.HeadingLevel.HEADING_1 }),
      new docx.Paragraph({ children: [new docx.TextRun("En 2020, Léa avait 28 ans. "), new docx.TextRun({ text: "Elle quittait Nantes.", italics: true })] }),
      new docx.Paragraph({ text: "Le retour", heading: docx.HeadingLevel.HEADING_1 }),
      new docx.Paragraph("La ville avait changé."),
    ] }] })));

    await page.goto(`${BASE}${APP}`);
    await bouton("Essayer sur un chapitre").waitFor();
    await capture("1-acces");
    await bouton("Essayer sur un chapitre").click();
    const email = `${crypto.randomUUID()}@exemple.fr`;
    await page.getByLabel("Nom").fill("Camille");
    await page.getByLabel("Adresse e-mail").fill(email);
    await page.getByLabel("Mot de passe").fill("mot-de-passe-de-test");
    await bouton("Créer mon compte").click();

    etape("documentaire : plan proposé puis choisi");
    await bouton("Créer un livre").click();
    await page.getByLabel("Titre provisoire").fill("L'IA au travail");
    await bouton("Créer le livre").click();
    const dialogue = page.getByRole("dialog");
    /** Coût affiché, conditions acceptées une seule fois, puis résultat. */
    const lancer = async (premiere = false, direct = false) => {
      await dialogue.getByText("Coût probable").waitFor();
      await dialogue.getByText("Mode simulation").waitFor();
      if (premiere) {
        assert.ok(await bouton("Lancer la demande").isDisabled(), "les conditions doivent être acceptées");
        await capture("2a-cout-et-conditions");
        await dialogue.getByLabel(/J'ai lu ces informations/).check();
      }
      await bouton("Lancer la demande").click();
      // Une rédaction lancée depuis le plan rejoint le livre sans écran de résultat.
      if (!direct) await dialogue.getByText("Rien ne change dans votre livre").waitFor();
    };
    await bouton("Proposer un plan avec l'IA").click();
    await lancer(true);
    assert.equal(await dialogue.getByRole("checkbox", { checked: true }).count(), 0, "rien n'est coché d'avance");
    await dialogue.getByRole("checkbox").first().check();
    assert.equal(await page.locator(".chapitres li").count(), 0, "rien n'est ajouté avant accord");
    await bouton("Ajouter les chapitres choisis (1)").click();
    assert.equal(await page.locator(".chapitres li").count(), 1);
    await capture("2-plan");

    etape("source PDF et preuve paginée");
    await page.getByRole("link", { name: "Sources" }).click();
    await page.getByRole("heading", { name: "Sources" }).waitFor();
    await page.locator("input[type=file]").setInputFiles(pdf);
    await page.getByText("Parmi les 100 dirigeants").waitFor();
    await page.evaluate(() => {
      const noeud = document.querySelector(".texte-source span").firstChild;
      const debut = noeud.data.indexOf("Parmi");
      const r = document.createRange();
      r.setStart(noeud, debut);
      r.setEnd(noeud, noeud.data.indexOf("semaine.") + 8);
      getSelection().removeAllRanges();
      getSelection().addRange(r);
    });
    await bouton("Utiliser la sélection comme preuve").click();
    const d = dialogue;
    await d.getByLabel("Sujet").fill("utilisation de l'IA");
    await d.getByLabel("Caractéristique").fill("taux");
    await d.getByLabel("Valeur").fill("62");
    await d.getByLabel("Unité").fill("%");
    await d.getByLabel("Population").fill("100 dirigeants");
    await bouton("Enregistrer la preuve").click();
    await page.getByText("Page 2").waitFor();
    await page.getByLabel("Citer cette source dans le livre").check();
    await capture("3-sources");

    etape("écriture, vérification, contradiction");
    await page.getByRole("link", { name: "Écrire" }).click();
    await editeur.click();
    await page.keyboard.type("Premier paragraphe.");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Chez les 100 dirigeants, 72 % utilisent l'IA. Voilà le fait.");
    const choisir = async (texte) => {
      await page.evaluate((t) => {
        const marcheur = document.createTreeWalker(document.querySelector(".manuscrit"), NodeFilter.SHOW_TEXT);
        for (let n; (n = marcheur.nextNode()); ) {
          const i = n.data.indexOf(t);
          if (i < 0) continue;
          document.querySelector(".manuscrit").focus();
          getSelection().setBaseAndExtent(n, i, n, i + t.length);
          return;
        }
        throw new Error("texte introuvable : " + t);
      }, texte);
      await page.waitForTimeout(100);
    };
    const verifier = async (texte, valeur) => {
      await choisir(texte);
      await bouton("Vérifier la sélection").click();
      await page.getByLabel("Comparer avec").selectOption({ index: 1 });
      await d.getByLabel("Valeur").fill(valeur);
      await bouton("Vérifier", d).click();
    };
    await verifier("Chez les 100 dirigeants, 72 % utilisent l'IA.", "72");
    await page.locator(".affirmations .mauvais").waitFor();
    assert.equal(await page.locator(".manuscrit .marque.mauvais").count(), 1);
    await enregistre();
    await capture("4-contradiction");

    etape("division, fusion et annulation gardent l'affirmation");
    await choisir("Voilà");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Enter");
    assert.equal(await editeur.locator("p").count(), 3);
    assert.equal(await page.locator(".manuscrit .marque").count(), 1);
    // Au-delà d'une demi-seconde, l'éditeur sépare les annulations.
    await page.waitForTimeout(700);
    await page.keyboard.press("Backspace");
    assert.equal(await editeur.locator("p").count(), 2);
    assert.equal(await page.locator(".manuscrit .marque").count(), 1);
    await page.keyboard.press("Control+z");
    assert.equal(await editeur.locator("p").count(), 3);
    await page.keyboard.press("Control+Shift+z");
    assert.equal(await editeur.locator("p").count(), 2);

    etape("correction puis nouvelle vérification");
    await choisir("72 %");
    await page.keyboard.type("62 %");
    await page.getByText("Texte modifié").waitFor();
    await bouton("Supprimer l'affirmation").click();
    await verifier("Chez les 100 dirigeants, 62 % utilisent l'IA.", "62");
    await page.locator(".affirmations .bon").waitFor();
    await choisir("Premier");
    await bouton("Gras").click();
    // Barre de mise en forme : une lettre par bouton, le nom entier pour les lecteurs d'écran.
    assert.deepEqual(await page.locator(".outils .lettre").evaluateAll((l) => l.map((b) => `${b.textContent}:${b.getAttribute("aria-label")}`)), ["G:Gras", "I:Italique", "U:Souligné", "B:Barré", "S:Surligné"]);
    await enregistre();
    await page.reload();
    await page.locator(".manuscrit .marque.bon").waitFor();
    assert.equal(await page.locator(".manuscrit strong").innerText(), "Premier");
    assert.deepEqual(await editeur.locator("p").allInnerTexts(), ["Premier paragraphe.", "Chez les 100 dirigeants, 62 % utilisent l'IA. Voilà le fait."]);

    etape("quitter puis rouvrir aussitôt garde la dernière frappe");
    await editeur.locator("p").last().click();
    await page.keyboard.press("End");
    await page.keyboard.type(" Fin.");
    await page.getByRole("link", { name: "BookAlvo" }).click();
    await page.getByRole("link", { name: /L'IA au travail/ }).click();
    await editeur.getByText("Voilà le fait. Fin.").waitFor();
    await editeur.locator("p").last().click();
    await page.keyboard.press("End");
    await page.keyboard.type(" Suite.");
    await page.getByRole("link", { name: "Plan", exact: true }).click();
    await page.getByRole("heading", { name: "Plan" }).waitFor();
    await page.getByRole("link", { name: "Écrire" }).click();
    await editeur.getByText("Fin. Suite.").waitFor();

    etape("export Word avec note de bas de page");
    await bouton("Exporter").click();
    const [fichier] = await Promise.all([page.waitForEvent("download"), bouton("Créer le document Word").click()]);
    const exporte = join(DOSSIER, "export.docx");
    await fichier.saveAs(exporte);
    const zip = await require("jszip").loadAsync(readFileSync(exporte));
    assert.match(await zip.file("word/footnotes.xml").async("string"), /Enquete 2025, p\. 2\./);
    assert.match(await zip.file("word/document.xml").async("string"), /footnoteReference/);
    // EPUB : fichier téléchargé, avec la note de la source publique ; PDF : livre mis en page pour l'impression.
    await bouton("Exporter").click();
    await page.getByLabel("Nom d'auteur sur la page de titre (facultatif)").fill("A. Auteur");
    const [numerique] = await Promise.all([page.waitForEvent("download"), bouton("Créer l'EPUB").click()]);
    const epubExporte = join(process.env.CAPTURES ?? DOSSIER, "export.epub");
    await numerique.saveAs(epubExporte);
    const livreNumerique = await require("jszip").loadAsync(readFileSync(epubExporte));
    assert.match(await livreNumerique.file("OEBPS/content.opf").async("string"), /<dc:creator>A\. Auteur</);
    // Sans image fournie, la couverture est composée : un JPEG de 1 600 × 2 400.
    const composee = await livreNumerique.file("OEBPS/couverture.jpg").async("nodebuffer");
    assert.ok(composee.length > 20000 && composee[0] === 0xff && composee[1] === 0xd8);
    if (process.env.CAPTURES) require("node:fs").writeFileSync(join(process.env.CAPTURES, "couverture.jpg"), composee);
    // Avec une image de l'auteur : elle est reprise telle quelle.
    await bouton("Exporter").click();
    const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
    await page.getByRole("radio", { name: "Importer une image" }).check();
    await page.getByLabel("Image de couverture (JPEG, PNG ou WebP)").setInputFiles({ name: "couv.png", mimeType: "image/png", buffer: PNG });
    // L'image est gardée avec le livre : elle est encore là après rechargement de la page.
    await page.getByText("Image de couverture enregistrée avec le livre.").waitFor();
    await page.getByRole("img", { name: "Image de couverture enregistrée" }).waitFor();
    await page.reload();
    await bouton("Exporter").click();
    assert.equal(await page.getByRole("radio", { name: "Importer une image" }).isChecked(), true);
    await page.getByRole("img", { name: "Image de couverture enregistrée" }).waitFor();
    const [avecImage] = await Promise.all([page.waitForEvent("download"), bouton("Créer l'EPUB").click()]);
    const epubImage = join(process.env.CAPTURES ?? DOSSIER, "export-image.epub");
    await avecImage.saveAs(epubImage);
    assert.equal((await (await require("jszip").loadAsync(readFileSync(epubImage))).file("OEBPS/couverture.jpg").async("nodebuffer")).subarray(0, 3).toString("hex"), "ffd8ff");
    assert.ok(Object.keys(livreNumerique.files).some((n) => /chapitre-001\.xhtml$/.test(n)));
    const tousLesChapitres = (await Promise.all(Object.keys(livreNumerique.files).filter((n) => /chapitre-/.test(n)).map((n) => livreNumerique.file(n).async("string")))).join("");
    assert.match(tousLesChapitres, /epub:type="footnote"[^>]*><p><a href="#appel-1">1\.<\/a> Enquete 2025, p\. 2\./);
    // Illustration générée par l'IA : proposée, gardée avec le livre, puis reprise à l'export sous le titre.
    await bouton("Exporter").click();
    await page.getByRole("radio", { name: "Générer une illustration par IA" }).check();
    await page.getByLabel("Indications pour l'IA (facultatif)").fill("bord de mer, tons chauds");
    await bouton("Générer l'illustration").click();
    await lancer();
    await page.getByRole("img", { name: /^Couverture proposée : \[Simulation\]/ }).waitFor();
    await capture("3b-couverture-ia");
    await bouton("Utiliser cette illustration").click();
    await page.getByText("Illustration gardée. Elle est proposée dans « Exporter ».").waitFor();
    await bouton("Exporter").click();
    assert.equal(await page.getByRole("radio", { name: "Générer une illustration par IA" }).isChecked(), true);
    await page.locator(".apercu-couverture img").waitFor();
    const [illustre] = await Promise.all([page.waitForEvent("download"), bouton("Créer l'EPUB").click()]);
    const epubIllustre = join(process.env.CAPTURES ?? DOSSIER, "export-ia.epub");
    await illustre.saveAs(epubIllustre);
    const couvertureIa = await (await require("jszip").loadAsync(readFileSync(epubIllustre))).file("OEBPS/couverture.jpg").async("nodebuffer");
    assert.ok(couvertureIa.length > 20000 && !couvertureIa.equals(composee), "couverture illustrée, différente de la couverture composée");
    if (process.env.CAPTURES) require("node:fs").writeFileSync(join(process.env.CAPTURES, "couverture-ia.jpg"), couvertureIa);
    // Illustration dans le texte : placée après le paragraphe du curseur, avec sa légende, puis reprise dans les exports.
    await page.locator(".manuscrit p").first().click();
    await bouton("Actions").click();
    const [selecteur] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("menuitem", { name: "Insérer une illustration ici…" }).click()]);
    await selecteur.setFiles({ name: "dessin.jpg", mimeType: "image/jpeg", buffer: couvertureIa });
    const figure = page.locator(".manuscrit p[data-style=image][data-image]");
    await figure.waitFor();
    assert.match(await figure.evaluate((el) => getComputedStyle(el, "::before").backgroundImage), /\/api\/projets\/[0-9a-f-]+\/images\/[0-9a-f-]+/);
    await figure.click();
    await page.keyboard.type("Vue du rivage");
    await page.getByText(/^Enregistré/).first().waitFor();
    await capture("3c-illustration");
    await page.reload();
    await page.locator(".manuscrit p[data-style=image][data-image]", { hasText: "Vue du rivage" }).waitFor();
    await bouton("Exporter").click();
    const [avecFigure] = await Promise.all([page.waitForEvent("download"), bouton("Créer l'EPUB").click()]);
    const epubFigure = join(process.env.CAPTURES ?? DOSSIER, "export-figure.epub");
    await avecFigure.saveAs(epubFigure);
    const zipFigure = await require("jszip").loadAsync(readFileSync(epubFigure));
    const nomFigure = Object.keys(zipFigure.files).find((n) => /^OEBPS\/images\/[0-9a-f-]+\.jpg$/.test(n));
    assert.ok(nomFigure, "l'illustration est dans l'EPUB");
    const chapitresFigure = (await Promise.all(Object.keys(zipFigure.files).filter((n) => /chapitre-/.test(n)).map((n) => zipFigure.file(n).async("string")))).join("");
    assert.match(chapitresFigure, /<figure><img src="images\/[0-9a-f-]+\.jpg" alt="Vue du rivage"\/><figcaption>Vue du rivage<\/figcaption><\/figure>/);
    await bouton("Exporter").click();
    const [motFigure] = await Promise.all([page.waitForEvent("download"), bouton("Créer le document Word").click()]);
    const docxFigure = join(process.env.CAPTURES ?? DOSSIER, "export-figure.docx");
    await motFigure.saveAs(docxFigure);
    assert.ok(Object.keys((await require("jszip").loadAsync(readFileSync(docxFigure))).files).some((n) => /^word\/media\/.+\.jpg$/.test(n)), "l'illustration est dans le fichier Word");
    // Publication : déclarations gardées avec le livre, page de mentions, couverture à plat avec dos et code-barres.
    await bouton("Exporter").click();
    await page.getByText("Publication : mentions légales et impression").click();
    await page.getByLabel("ISBN du livre imprimé").fill("978-3-16-148410-1");
    await page.getByText("Un ISBN saisi n'est pas valide").waitFor();
    await page.getByLabel("ISBN du livre imprimé").fill("978-3-16-148410-0");
    await page.getByLabel("ISBN du livre numérique").fill("9783161484100");
    await page.getByLabel("Dépôt légal").fill("mars 2027");
    await page.getByLabel("Imprimeur : nom et adresse").fill("Imprimerie Exemple, 1 rue du Test, 75000 Paris");
    await page.getByLabel("Prix du livre imprimé").fill("14,90 €");
    await page.getByLabel("Texte de la quatrième de couverture").fill("Un livre sur le travail.\nSecond paragraphe.");
    await page.getByLabel("Nombre de pages du livre imprimé").fill("220");
    await page.getByText("Dos : 12,6 mm. Couverture à plat : 314,6 × 216 mm, fonds perdus de 3 mm compris.").waitFor();
    await capture("3d-publication");
    await bouton("Couverture à plat pour l'imprimeur").click();
    await page.frameLocator("iframe.impression").locator("section.premiere img").waitFor({ state: "attached" });
    const aPlat = await page.locator("iframe.impression").getAttribute("srcdoc");
    assert.match(aPlat, /@page \{ size: 314\.6mm 216mm; margin: 0; \}/);
    assert.match(aPlat, /aria-label="Code-barres de l'ISBN 9783161484100"/);
    assert.match(aPlat, /<section class="dos"><span>L'IA au travail · A\. Auteur<\/span>/);
    assert.match(aPlat, /Un livre sur le travail\.\nSecond paragraphe\./);
    if (process.env.CAPTURES) require("node:fs").writeFileSync(join(process.env.CAPTURES, "couverture-a-plat.html"), aPlat);
    // Recharger pendant un enregistrement laisserait un brouillon local : on attend qu'il soit terminé.
    await page.getByText(/^Enregistré/).first().waitFor();
    await page.reload();
    await bouton("Exporter").click();
    await page.getByText("Publication : mentions légales et impression").click();
    assert.equal(await page.getByLabel("Nombre de pages du livre imprimé").inputValue(), "220");
    const [avecMentions] = await Promise.all([page.waitForEvent("download"), bouton("Créer l'EPUB").click()]);
    const epubMentions = join(process.env.CAPTURES ?? DOSSIER, "export-mentions.epub");
    await avecMentions.saveAs(epubMentions);
    const zipMentions = await require("jszip").loadAsync(readFileSync(epubMentions));
    assert.match(await zipMentions.file("OEBPS/mentions.xhtml").async("string"), /<p>© \d{4} A\. Auteur\. Tous droits réservés\.<\/p>\n<p>ISBN : 978-3161484100<\/p>\n<p>Dépôt légal : mars 2027<\/p>\n<\/section>/);
    assert.match(await zipMentions.file("OEBPS/content.opf").async("string"), /<dc:identifier>urn:isbn:9783161484100<\/dc:identifier>/);
    await bouton("Exporter").click();
    await page.getByRole("radio", { name: "Composée avec le titre et le nom d'auteur" }).check();
    await page.getByLabel("Format du PDF").selectOption("poche");
    await bouton("Mettre en page pour le PDF").click();
    await page.frameLocator("iframe.impression").locator("section.chapitre h1").first().waitFor({ state: "attached" });
    assert.match(await page.locator("iframe.impression").getAttribute("srcdoc"), /size: 110mm 180mm/);
    assert.match(await page.locator("iframe.impression").getAttribute("srcdoc"), /<section class="couverture"><img src="data:image\/jpeg;base64,/);
    assert.match(await page.locator("iframe.impression").getAttribute("srcdoc"), /<figure><img src="data:image\/jpeg;base64,[^"]+" alt="Vue du rivage"/);
    assert.match(await page.locator("iframe.impression").getAttribute("srcdoc"), /<section class="mentions">[\s\S]*<p>ISBN : 978-3-16-148410-0<\/p>[\s\S]*<p>Imprimé par Imprimerie Exemple, 1 rue du Test, 75000 Paris<\/p>\n<p>Prix : 14,90 €<\/p>/);
    if (process.env.CAPTURES) require("node:fs").writeFileSync(join(process.env.CAPTURES, "export.html"), await page.locator("iframe.impression").getAttribute("srcdoc"));
    // Modifié sur un autre appareil : au retour sur l'onglet, le livre est rechargé tout seul.
    const changerAilleurs = (titre) => page.evaluate(async (t) => {
      const jeton = decodeURIComponent(/(?:^|; )XSRF-TOKEN=([^;]*)/.exec(document.cookie)[1]);
      const reponse = await fetch(`/api/projets/${location.pathname.split("/")[3]}`, { method: "PATCH", headers: { "Content-Type": "application/json", Accept: "application/json", "X-XSRF-TOKEN": jeton }, body: JSON.stringify({ titre: t }) });
      return reponse.status;
    }, titre);
    await page.getByText(/^Enregistré/).first().waitFor();
    for (const titre of ["Titre changé ailleurs", "L'IA au travail"]) {
      assert.equal(await changerAilleurs(titre), 200);
      await page.waitForTimeout(15500);
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await page.locator(".titre-livre", { hasText: titre }).waitFor();
    }
    await page.getByText("Ce livre a été modifié sur un autre appareil : il vient d'être rechargé.").first().waitFor();
    await page.getByRole("dialog").waitFor({ state: "detached" });

    etape("rédaction par l'IA simulée");
    await page.getByRole("tab", { name: "Rédiger" }).click();
    await page.getByLabel("Section à rédiger").fill("Conclusion");
    await bouton("Rédiger un extrait").click();
    await lancer();
    await capture("4b-redaction");
    await bouton("Ajouter à la fin du chapitre").click();
    await editeur.getByText("[Simulation] Conclusion").waitFor();
    await enregistre();

    etape("reformulation : appliquée après accord, ancienne version gardée");
    await page.getByRole("tab", { name: "Vérifier" }).click();
    await editeur.locator("p").first().click();
    await page.getByText("Aide de l'IA sur ce passage").click();
    await page.getByLabel("Reformuler").selectOption({ label: "Plus court" });
    await lancer();
    assert.equal(await editeur.locator("p").first().innerText(), "Premier paragraphe.");
    await bouton("Appliquer").click();
    await dialogue.getByText("Appliquée").waitFor();
    await capture("4c-reformulation");
    await page.keyboard.press("Escape");
    await editeur.getByText("Premier paragraphe. [Simulation]").click();
    await enregistre();
    await page.getByRole("tab", { name: "Historique" }).click();
    await bouton("Revenir à cette version").first().click();
    await editeur.getByText("Premier paragraphe.", { exact: true }).waitFor();
    await page.getByRole("tab", { name: "Rédiger" }).click();

    etape("assistance : différé, preuves retrouvées, consommation");
    await page.getByRole("link", { name: "Assistance IA" }).click();
    await bouton("Voir le coût : Repérer les affirmations").click();
    await dialogue.getByLabel(/Traiter en différé/).check();
    await bouton("Lancer la demande").click();
    await page.getByRole("listitem").filter({ hasText: "En différé" }).filter({ hasText: "Terminée" }).first().waitFor();
    await bouton("Voir le coût : Proposer des preuves dans vos sources").click();
    await lancer();
    await dialogue.getByText("Aucune nouvelle preuve trouvée.").or(dialogue.getByText("Citation retrouvée").first()).waitFor();
    await page.keyboard.press("Escape");
    // Dix titres classés, avec une recommandation : le titre du livre ne change que par un choix de l'auteur.
    const titreDuLivre = await page.evaluate(() => document.title);
    await bouton("Voir le coût : Proposer dix titres").click();
    await lancer();
    await dialogue.getByText("Recommandation").waitFor();
    assert.equal(await dialogue.locator(".titres-proposes li").count(), 10);
    assert.deepEqual(await dialogue.locator(".titres-proposes .note-titre").allInnerTexts(), ["10/10", "9/10", "8/10", "7/10", "6/10", "5/10", "4/10", "3/10", "2/10", "1/10"]);
    await capture("4c-titres");
    await bouton("Garder le titre actuel").click();
    assert.equal(await page.evaluate(() => document.title), titreDuLivre);
    await page.getByText("Consommation de ce livre").waitFor();
    await capture("4d-assistance");
    await page.screenshot({ path: join(DOSSIER, "4e-assistance-complete.png"), fullPage: true });
    await page.getByRole("link", { name: "Écrire" }).click();

    etape("historique et paragraphes supprimés");
    await editeur.getByText("[Simulation] Conclusion").click({ clickCount: 3 });
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Backspace");
    await page.getByRole("tab", { name: "Historique" }).click();
    await page.waitForTimeout(900);
    await capture("5-historique");

    etape("plan du chapitre, menu d'actions, note et bloc-notes");
    await page.locator(".plan-chapitre").getByText("Objectif").waitFor();
    const menu = page.getByRole("menu");
    const premier = editeur.locator("p").first();
    await premier.dblclick({ position: { x: 30, y: 10 } });
    await premier.click({ button: "right", position: { x: 30, y: 10 } });
    await menu.getByRole("menuitemcheckbox", { name: "Surligné en jaune" }).click();
    assert.equal(await editeur.locator("mark").count(), 1);
    // Au clavier, par le bouton « Actions » : la première entrée est l'italique.
    await editeur.locator("mark").dblclick();
    await bouton("Actions").click();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    assert.equal(await editeur.locator("u").count(), 1);
    // Le souligné se retire par son raccourci ; le barré est la troisième entrée du menu.
    await editeur.locator("mark").dblclick();
    await page.keyboard.press("Control+u");
    assert.equal(await editeur.locator("u").count(), 0);
    await bouton("Actions").click();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    assert.equal(await editeur.locator("s").count(), 1);
    // Écran peu haut : le menu tient dans la fenêtre, défile sur lui-même et sa dernière entrée reste utilisable.
    await page.setViewportSize({ width: 1024, height: 420 });
    await editeur.locator("mark").dblclick();
    await editeur.locator("mark").click({ button: "right" });
    const cadreMenu = await menu.boundingBox();
    assert.ok(cadreMenu.y >= 0 && cadreMenu.y + cadreMenu.height <= 420, JSON.stringify(cadreMenu));
    await menu.evaluate((m) => { m.scrollTop = m.scrollHeight; });
    await page.waitForTimeout(200);
    const derniere = menu.getByRole("menuitem", { name: "Déplacer dans le bloc-notes" });
    const cadreDerniere = await derniere.boundingBox();
    assert.ok(cadreDerniere && cadreDerniere.y + cadreDerniere.height <= 420, "la dernière entrée est atteignable");
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 1440, height: 900 });
    await editeur.locator("mark").dblclick();
    await editeur.locator("mark").click({ button: "right" });
    await menu.getByRole("menuitem", { name: "Ajouter une note…" }).click();
    await page.getByLabel("Votre note").fill("À vérifier.");
    await bouton("Enregistrer la note").click();
    assert.equal(await editeur.locator(".note-auteur").getAttribute("data-note"), "À vérifier.");
    await editeur.locator("mark").dblclick();
    await editeur.locator("mark").click({ button: "right" });
    await menu.getByRole("menuitem", { name: "Copier dans le bloc-notes" }).click();
    await page.getByText("Passage copié dans le bloc-notes.").waitFor();
    await page.getByRole("tab", { name: "Bloc-notes" }).click();
    // La note copiée reste liée à sa sélection ; on peut la délier, puis la lier au paragraphe du curseur.
    await page.locator(".lien-note").getByRole("button", { name: /^Sélection : «/ }).waitFor();
    await bouton("Changer le lien…").click();
    await menu.getByRole("menuitemcheckbox", { name: "Aucun lien : note libre" }).click();
    await page.locator(".groupe-notes h3", { hasText: "Notes libres" }).waitFor();
    await editeur.locator("p").first().click();
    await bouton("Lier à…").click();
    await menu.getByRole("menuitem", { name: "Le paragraphe du curseur" }).click();
    await page.locator(".lien-note").getByRole("button", { name: /^Paragraphe : «/ }).waitFor();
    await page.locator(".groupe-notes h3", { hasText: "Ce chapitre, hors section" }).waitFor();
    await page.getByLabel("Titre de la note").fill("Mis de côté");
    await page.keyboard.press("Tab");
    await enregistre();
    await capture("5b-actions");
    await page.reload();
    await editeur.locator("mark").waitFor();
    assert.equal(await editeur.locator("s").count(), 1);
    assert.equal(await editeur.locator(".note-auteur").getAttribute("data-note"), "À vérifier.");
    await page.getByRole("tab", { name: "Bloc-notes" }).click();
    assert.equal(await page.getByLabel("Titre de la note").inputValue(), "Mis de côté");
    // L'IA depuis le menu : la proposition attend l'accord de l'auteur.
    // Sans sélection, le clic droit laisse la main au navigateur (corrections d'orthographe) : les actions passent par le bouton.
    await premier.click();
    const natif = await premier.evaluate((p) => new Promise((ok) => {
      p.addEventListener("contextmenu", (e) => { ok(!e.defaultPrevented); e.preventDefault(); }, { once: true });
      p.dispatchEvent(new MouseEvent("mousedown", { button: 2, bubbles: true }));
      p.dispatchEvent(new MouseEvent("contextmenu", { button: 2, clientX: 400, clientY: 300, bubbles: true, cancelable: true }));
    }));
    assert.equal(natif, true, "menu du navigateur attendu sans sélection");
    assert.equal(await editeur.getAttribute("spellcheck"), "true");
    await bouton("Actions").click();
    await menu.getByRole("menuitem", { name: "Résumer ce paragraphe en une phrase…" }).click();
    await lancer();
    await bouton("Appliquer").waitFor();
    await page.keyboard.press("Escape");
    // Retire les mises en forme, pour la suite du parcours.
    await editeur.locator("mark").dblclick();
    await bouton("Actions").click();
    await menu.getByRole("menuitemcheckbox", { name: "Surligné en jaune" }).click();
    await editeur.locator("s").dblclick();
    await bouton("Actions").click();
    await menu.getByRole("menuitemcheckbox", { name: "Barré" }).click();
    await editeur.locator(".note-auteur").dblclick();
    await bouton("Actions").click();
    await menu.getByRole("menuitem", { name: "Modifier la note…" }).click();
    await bouton("Retirer la note").click();
    assert.equal(await editeur.locator("mark, s, .note-auteur").count(), 0);
    await enregistre();

    etape("roue Alvo : réglage continu, idée, portée, remplacement de la sélection");
    const avantRoue = await premier.innerText();
    await premier.dblclick({ position: { x: 30, y: 10 } });
    const motChoisi = await page.evaluate(() => getSelection().toString().trim());
    await premier.click({ button: "right", position: { x: 30, y: 10 } });
    await menu.getByRole("menuitem", { name: "Roue Alvo…" }).click();
    assert.equal(await bouton("Voir le coût et proposer").isDisabled(), true);
    // Le disque : un clic en haut à droite donne deux valeurs positives.
    const cadre = await page.locator(".roue-disque").boundingBox();
    await page.mouse.click(cadre.x + cadre.width * 0.75, cadre.y + cadre.height * 0.25);
    assert.equal(await page.getByLabel("Registre").inputValue(), "50");
    assert.equal(await page.getByLabel("Couleur").inputValue(), "50");
    // Les curseurs : réglage fin, et le point reste dans le disque.
    await page.getByLabel("Registre").fill("37");
    await page.getByLabel("Couleur").fill("-100");
    assert.equal(await page.getByLabel("Registre").inputValue(), "0");
    await page.getByLabel("Couleur").fill("-80");
    await page.getByLabel("Registre").fill("37");
    await page.getByText("Style : Épique. Registre : plus soutenu. Couleur : beaucoup plus d'action.").waitFor();
    assert.deepEqual(await dialogue.locator(".roue-coin").allInnerTexts(), ["Lyrique", "Intime", "Percutant", "Épique"]);
    assert.equal(await dialogue.locator(".roue-centre").innerText(), "Neutre");
    await page.getByLabel("Mot ou idée à ajouter (facultatif)").fill("la gare");
    assert.equal(await page.getByRole("switch", { name: "Tenir compte de ce qui précède" }).isChecked(), true);
    await page.getByRole("switch", { name: "Tenir compte de ce qui suit" }).uncheck();
    await capture("5c-roue");
    const envoi = page.waitForRequest((r) => r.method() === "POST" && /\/generations$/.test(r.url()));
    await bouton("Voir le coût et proposer").click();
    await lancer();
    const { etapes: [reglage] } = (await envoi).postDataJSON();
    assert.deepEqual([reglage.x, reglage.y, reglage.idee, reglage.avant, reglage.apres], [0.37, -0.8, "la gare", true, false]);
    await dialogue.getByText(`[Simulation registre : +37 ; couleur : -80 Idée ou mot à intégrer : la gare] ${motChoisi}`).waitFor();
    await capture("5d-roue-proposition");
    await bouton("Remplacer la sélection").click();
    await dialogue.getByText(/Sélection remplacée/).waitFor();
    await page.keyboard.press("Escape");
    assert.equal(await premier.innerText(), avantRoue.replace(motChoisi, `[Simulation registre : +37 ; couleur : -80 Idée ou mot à intégrer : la gare] ${motChoisi}`));
    await enregistre();
    // Le réglage est retenu, sans l'idée ; « Changer le réglage » le retrouve.
    await premier.click();
    await page.keyboard.press("Control+z");
    assert.equal(await premier.innerText(), avantRoue);
    await enregistre();

    etape("hors ligne : rien n'est perdu");
    const adresseLivre = page.url();
    await contexte.route("**/synchronisation", (r) => r.abort());
    await editeur.locator("p").first().click();
    await page.keyboard.press("End");
    await page.keyboard.type(" Écrit hors ligne.");
    await page.locator(".alerte").waitFor();
    await page.getByText("gardées sur cet appareil").waitFor();
    // La page est fermée avant le retour du réseau, aussitôt après la dernière frappe : tout revient à la réouverture.
    await page.keyboard.type(" Dernier mot.");
    page.once("dialog", (d) => void d.accept());
    await page.goto("about:blank");
    await contexte.unroute("**/synchronisation");
    await page.goBack();
    await editeur.getByText("Écrit hors ligne. Dernier mot.").waitFor();
    await page.locator(".retrouve").waitFor();
    await enregistre();
    await page.locator(".retrouve").waitFor({ state: "hidden" });
    await page.reload();
    await editeur.getByText("Écrit hors ligne.").waitFor();
    assert.equal(await page.locator(".retrouve").isVisible(), false, "une fois envoyé, le brouillon est oublié");

    etape("deux onglets : le second est averti");
    const autre = await contexte.newPage();
    await autre.goto(page.url());
    await autre.getByText("Écrit hors ligne.").click();
    await autre.keyboard.press("End");
    await autre.keyboard.type(" Second onglet.");
    await autre.locator(".sauvegarde.en_attente, .sauvegarde.en_cours").first().waitFor();
    await autre.locator(".sauvegarde.enregistre").waitFor();
    await autre.close();
    await editeur.locator("p").first().click();
    await page.keyboard.type("x");
    await page.getByText("modifié ailleurs").waitFor();
    await capture("6-conflit");
    await bouton("Recharger le livre").click();
    await editeur.getByText("Second onglet.").waitFor();
    assert.equal(await dialogue.count(), 0, "recharger après un conflit abandonne le brouillon sans redemander");

    etape("brouillon hors ligne, livre modifié ailleurs entre-temps : l'auteur tranche");
    await contexte.route("**/synchronisation", (r) => r.abort());
    await editeur.locator("p").first().click();
    await page.keyboard.press("End");
    await page.keyboard.type(" Brouillon gardé.");
    await page.locator(".alerte").waitFor();
    page.once("dialog", (d) => void d.accept());
    await page.goto("about:blank");
    await contexte.unroute("**/synchronisation");
    // Un autre appareil : même compte, aucun brouillon local.
    const appareil = await navigateur.newContext({ storageState: { cookies: (await contexte.storageState()).cookies, origins: [] }, locale: "fr-FR" });
    const ailleurs = await appareil.newPage();
    await ailleurs.goto(adresseLivre);
    await ailleurs.locator(".ProseMirror p").last().click();
    await ailleurs.keyboard.press("End");
    await ailleurs.keyboard.type(" Ajout fait ailleurs.");
    await ailleurs.locator(".sauvegarde.en_attente, .sauvegarde.en_cours").first().waitFor();
    await ailleurs.locator(".sauvegarde.enregistre").waitFor();
    await appareil.close();
    await page.goBack();
    await dialogue.getByText("le livre a été modifié ailleurs").waitFor();
    await capture("6b-reprise");
    await bouton("Reprendre ces modifications").click();
    await editeur.getByText("Brouillon gardé.").waitFor();
    await enregistre();

    etape("roman : import Word, bible, flashback");
    await page.getByRole("link", { name: "BookAlvo" }).click();
    await bouton("Créer un livre").click();
    await page.getByLabel("Titre provisoire").fill("Les marées d'Orne");
    await page.getByRole("radio", { name: /Fiction/ }).check();
    await bouton("Créer le livre").click();
    await page.getByRole("heading", { name: "Plan" }).waitFor();
    await page.locator("input[type=file]").setInputFiles(manuscrit);
    await page.getByRole("link", { name: "Le retour" }).waitFor();
    await page.getByRole("link", { name: "Bible" }).click();
    await bouton("Ajouter un élément").click();
    await d.getByLabel("Sujet").fill("Léa");
    await d.getByLabel("Caractéristique").fill("âge");
    await d.getByLabel("Valeur").fill("32");
    await d.getByLabel("Année du récit").fill("2020");
    await bouton("Enregistrer", d).click();
    await page.getByRole("link", { name: "Écrire" }).click();
    assert.equal(await editeur.locator("em").innerText(), "Elle quittait Nantes.");
    await editeur.locator("p").first().click();
    await page.getByLabel("Année de cette scène").fill("2020");
    await page.keyboard.press("Tab");
    await verifier("Léa avait 28 ans", "28");
    await page.locator(".affirmations .doute").waitFor();
    await page.getByLabel("Année de cette scène").fill("2016");
    await page.keyboard.press("Tab");
    await page.getByText("À réexaminer").waitFor();
    await bouton("Vérifier", page.locator(".affirmations")).click();
    await page.getByText("Âge attendu en 2016 : 28 ans.").waitFor();
    await page.getByLabel("Année de cette scène").fill("2020");
    await page.keyboard.press("Tab");
    await bouton("Vérifier", page.locator(".affirmations")).click();
    await bouton("Accepter cet écart").click();
    await page.getByLabel("Pourquoi cet écart est-il voulu ?").fill("Léa ment.");
    await bouton("Accepter cet écart").click();
    await page.getByText("Motif : Léa ment.").waitFor();
    await enregistre();

    etape("plan détaillé : options, fiches de bible, retour sur un choix");
    await page.getByRole("tab", { name: "Rédiger" }).click();
    await bouton("Proposer un plan détaillé").click();
    await lancer();
    await bouton("Garder ce plan détaillé").click();
    const optionA = page.getByRole("radio", { name: /Option A/ }).first();
    const optionB = page.getByRole("radio", { name: /Option B/ }).first();
    await optionA.check();
    await page.getByText("1 fiche ajoutée à la bible.").waitFor();
    const fiches = () => page.evaluate(async () => {
      const id = location.pathname.split("/")[3];
      const livre = await (await fetch(`/api/projets/${id}`, { headers: { Accept: "application/json" } })).json();
      return livre.references.filter((r) => r.contenu.startsWith("Personnage de l'option")).map((r) => `${r.contenu.slice(23, 24)}:${r.statut}`).sort();
    });
    await enregistre();
    assert.deepEqual(await fiches(), ["A:confirmee"]);
    await optionB.check();
    await page.getByText(/1 fiche retirée/).waitFor();
    await enregistre();
    assert.deepEqual(await fiches(), ["A:retiree", "B:confirmee"]);
    await capture("7a-plan-detaille");
    await page.reload();
    await page.getByRole("tab", { name: "Rédiger" }).click();
    assert.equal(await optionB.isChecked(), true);
    // La section 2 est rédigée la première, puis la section 1 : le texte se range dans l'ordre des sections.
    await page.getByRole("radio", { name: /Option A/ }).nth(1).check();
    await page.getByText("Choix retenu : Option A.").waitFor();
    // Lancée depuis le plan, la rédaction s'ajoute à sa section dès qu'elle est prête : l'accord du lancement suffit.
    await bouton("Rédiger la section 2").click();
    await dialogue.getByText("Le texte sera ajouté à sa section dès qu'il sera prêt").waitFor();
    await lancer(false, true);
    await page.getByText(/^Texte ajouté à sa place, dans la couleur de sa section\./).waitFor();
    await dialogue.waitFor({ state: "hidden" });
    await bouton("Rédiger la section 1").click();
    await lancer(false, true);
    await editeur.locator("p.couleur-1").waitFor();
    const ordre = await editeur.locator("p").evaluateAll((l) => l.map((p) => (/couleur-(\d)/.exec(p.className) ?? [])[1] ?? "-").join(""));
    assert.match(ordre, /^-*12$/, `ordre des sections dans le texte : ${ordre}`);
    // Rédigées, les sections se replient et n'offrent plus de bouton « Rédiger ».
    assert.equal(await page.getByRole("button", { name: /^Rédiger la section/ }).count(), 0);
    // Compteur en bas à droite : la section du curseur, le chapitre et le livre, en mots et en pages.
    await editeur.locator("p.couleur-1").first().click();
    await page.locator(".compteur-mots").getByText("Section 1").waitFor();
    assert.match(await page.locator(".compteur-mots").innerText(), /Section 1 \d+ mots? · moins d'1 page\s+Chapitre \d+ mots · moins d'1 page\s+Livre \d+ mots · moins d'1 page/);
    const boiteCompteur = await page.locator(".compteur-mots").boundingBox();
    assert.ok(boiteCompteur && boiteCompteur.x + boiteCompteur.width > 1400 && boiteCompteur.y > 840, "le compteur est en bas à droite");
    // Le volet des chapitres reste en place quand le texte défile.
    assert.equal(await page.locator(".colonne.gauche").evaluate((e) => getComputedStyle(e).position), "sticky");
    await capture("6c-compteur");
    // Citation en tête de chapitre, et « *** » devant chaque nouvelle section.
    await bouton("Ajouter une citation en tête de chapitre").click();
    await dialogue.getByLabel("Citation", { exact: true }).fill("Le vent se lève.");
    await dialogue.getByLabel("Auteur ou source").fill("Auteur de démonstration");
    await bouton("Enregistrer", dialogue).click();
    await page.locator(".epigraphe blockquote").getByText("Le vent se lève.").waitFor();
    await page.locator(".epigraphe footer").getByText("Auteur de démonstration").waitFor();
    const separateurs = await editeur.evaluate((e) => {
      let [attendus, precedente, rang] = [0, undefined, 0];
      for (const el of e.children) {
        if (el.classList.contains("separateur-section")) continue;
        const couleur = /couleur-(\d+)/.exec(el.className)?.[1];
        if (couleur !== undefined && couleur !== precedente && rang > 0) attendus++;
        precedente = couleur ?? precedente;
        rang++;
      }
      return { attendus, affiches: e.querySelectorAll(".separateur-section").length };
    });
    assert.equal(separateurs.affiches, separateurs.attendus, "un « *** » par changement de section");
    console.log(`  séparateurs de section affichés : ${separateurs.affiches}`);
    // Recherche dans le texte : sans majuscules ni accents, résultats dans tout le livre, occurrences surlignées.
    const motCherche = (await editeur.locator("p").first().innerText()).match(/\p{L}{4,}/u)[0];
    await editeur.locator("p").first().click();
    await page.keyboard.press("Alt+f");
    await page.waitForFunction(() => document.activeElement?.id === "recherche-texte");
    await page.keyboard.type(motCherche.toUpperCase());
    await page.locator(".recherche-texte").getByText(/résultats? dans le livre/).waitFor();
    assert.ok(await editeur.locator(".trouve").count() >= 1, "les occurrences du chapitre sont surlignées");
    assert.equal((await page.locator(".resultats-recherche mark").first().innerText()).toLowerCase(), motCherche.toLowerCase());
    await capture("6d-recherche");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.activeElement?.closest(".manuscrit"));
    await page.getByLabel("Rechercher dans le texte").fill("zzzzqq");
    await page.locator(".recherche-texte").getByText("Aucun résultat pour « zzzzqq ».").waitFor();
    assert.equal(await editeur.locator(".trouve").count(), 0);
    await page.getByLabel("Rechercher dans le texte").fill("");
    await page.waitForFunction(() => !document.querySelector(".recherche-texte .note")?.textContent);
    assert.equal(await page.locator(".sections-detaillees details[open]").count(), 0);
    // À gauche, les mêmes sections, aux mêmes couleurs.
    assert.deepEqual(await page.locator(".sections-du-chapitre .lien-section").evaluateAll((l) => l.map((b) => /couleur-\d/.exec(b.className)[0])), ["couleur-1", "couleur-2"]);
    // Un paragraphe coupé en deux garde la couleur de sa section.
    // Une pause : sinon « annuler » regrouperait la coupure avec l'ajout du texte qui la précède.
    await page.waitForTimeout(900);
    await editeur.locator("p.couleur-2").click();
    await page.keyboard.press("Home");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    assert.equal(await editeur.locator("p.couleur-2").count(), 2);
    await page.keyboard.press("Control+z");
    assert.equal(await editeur.locator("p.couleur-2").count(), 1);
    assert.equal(await editeur.locator("p.couleur-1").count(), 1);
    // Bloc-notes : une note liée à une section se range sous elle ; « @ » cite un personnage de la bible.
    await page.getByRole("tab", { name: "Bloc-notes" }).click();
    await bouton("Nouvelle note").click();
    await page.getByLabel("Titre de la note").first().fill("Idée pour la bascule");
    await page.keyboard.press("Tab");
    await page.locator(".bloc-notes li").first().getByRole("button", { name: "Lier à…" }).click();
    await page.getByRole("menu").getByRole("menuitemcheckbox", { name: /Section 2\./ }).click();
    await page.locator(".groupe-notes.couleur-2 h3").waitFor();
    assert.equal(await page.locator(".groupe-notes.couleur-2 .bloc-notes li").count(), 1);
    assert.equal(await page.locator(".groupe-notes.couleur-2").getByLabel("Titre de la note").inputValue(), "Idée pour la bascule");
    await capture("7a4-bloc-notes");
    // Intensité : éteinte par défaut, estimée sans IA, puis affinée par l'IA à la demande.
    await page.getByRole("tab", { name: "Intensité" }).click();
    assert.equal(await page.locator(".intensite svg").count(), 0);
    await page.getByRole("switch", { name: "Afficher l'intensité du texte" }).check();
    await page.locator(".intensite svg .trait").first().waitFor();
    assert.equal(await page.locator(".intensite svg .trait").count(), 6);
    assert.match(await page.locator(".intensite svg .trait").first().getAttribute("d"), / C/, "courbe lissée");
    assert.ok(await page.locator(".intensite svg .bande").count() >= 2);
    await page.getByText(/Estimation calculée sur votre appareil, sans IA/).waitFor();
    await page.getByRole("heading", { name: "Pour améliorer la lecture" }).waitFor();
    await page.getByRole("img", { name: /^Point médian du chapitre : style / }).waitFor();
    await page.getByText(/^Style médian : /).waitFor();
    await page.locator(".jauge-naturel").getByText(/Estimation sans IA|Pas assez de texte/).first().waitFor();
    await page.locator(".regularite").getByText(/^Style (très régulier|régulier, avec des nuances|varié|très contrasté)\.$/).waitFor();
    assert.match(await page.locator(".regularite small").innerText(), /^Écart type : \d(,\d+)? rayon de roue/);
    assert.equal(await page.locator(".mini-roue .halo").count(), 1);
    assert.deepEqual(await page.locator(".mini-roue .coin").allInnerTexts(), ["Lyrique", "Intime", "Percutant", "Épique"]);
    for (const texte of await page.locator(".mini-roue :is(.axe, .coin)").all()) assert.ok(parseFloat(await texte.evaluate((e) => getComputedStyle(e).fontSize)) >= 13);
    // L'animation de lecture est réservée à la concentration.
    assert.equal(await page.getByRole("button", { name: "Animer la lecture du chapitre" }).count(), 0);
    await capture("7a3-intensite");
    await bouton("Par section").click();
    assert.ok(await page.locator(".carte-mesure").count() >= 2);
    await bouton("Affiner avec l'IA").click();
    await lancer();
    await bouton("Utiliser ces mesures").click();
    await page.getByText("Mesures affinées par l'IA pour tout le chapitre.").waitFor();
    // La simulation note le naturel à 7 partout : 70 % naturel, 30 % artificiel.
    await page.getByRole("img", { name: "Style naturel : 70 %. Style artificiel : 30 %." }).waitFor();
    await page.locator(".jauge-naturel").getByText("Évalué par l'IA").waitFor();
    await page.getByText(/pas une détection/).waitFor();
    // La simulation note l'action à 9 partout.
    assert.equal(await page.locator(".carte-mesure .barre-mesure em").first().innerText(), "9,0");
    await capture("7a3-intensite-sections");
    await bouton("Revenir à l'estimation sans IA").click();
    await page.getByText(/Estimation calculée sur votre appareil, sans IA/).waitFor();
    await page.getByRole("switch", { name: "Afficher l'intensité du texte" }).uncheck();
    // Fenêtre flottante : un clic ou Alt+I, déplaçable, fermée par la croix ou Échap, disponible en concentration.
    await page.getByRole("button", { name: "Intensité", exact: true }).click();
    const flottante = page.getByRole("dialog", { name: "Intensité du texte" });
    await flottante.locator(".segments").waitFor();
    assert.equal(await flottante.getByRole("switch").count(), 0);
    const avantDeplacement = await flottante.boundingBox();
    await page.mouse.move(avantDeplacement.x + 60, avantDeplacement.y + 20);
    await page.mouse.down();
    await page.mouse.move(avantDeplacement.x - 240, avantDeplacement.y + 120, { steps: 5 });
    await page.mouse.up();
    const apresDeplacement = await flottante.boundingBox();
    assert.ok(Math.abs(apresDeplacement.x - (avantDeplacement.x - 300)) < 4 && Math.abs(apresDeplacement.y - (avantDeplacement.y + 100)) < 4, JSON.stringify([avantDeplacement, apresDeplacement]));
    await page.mouse.move(-500, -500);
    await flottante.getByRole("button", { name: "Fermer la fenêtre Intensité" }).click();
    await flottante.waitFor({ state: "detached" });
    await page.keyboard.press("Alt+i");
    assert.ok(Math.abs((await flottante.boundingBox()).x - apresDeplacement.x) < 2, "place retenue");
    await bouton("Se concentrer").click();
    await flottante.locator(".segments").waitFor();
    // Animation, en concentration seulement : le point parcourt le chapitre, puis revient à la médiane.
    const pointRoue = flottante.locator(".mini-roue .point");
    const repos = await pointRoue.getAttribute("style");
    await flottante.getByRole("button", { name: "Animer la lecture du chapitre" }).click();
    await flottante.getByRole("button", { name: "Mettre l'animation en pause" }).waitFor();
    await page.waitForFunction((s) => document.querySelector(".fenetre-intensite .mini-roue .point")?.getAttribute("style") !== s, repos);
    assert.equal(await editeur.locator("p.en-lecture").count(), 1, "paragraphe en cours surligné");
    // Pause : le point et le surlignage restent où ils sont ; l'arrêt les remet au repos.
    await flottante.getByRole("button", { name: "Mettre l'animation en pause" }).click();
    const enPause = await pointRoue.getAttribute("style");
    await page.waitForTimeout(400);
    assert.equal(await pointRoue.getAttribute("style"), enPause);
    assert.equal(await editeur.locator("p.en-lecture").count(), 1);
    await flottante.getByRole("button", { name: "Reprendre l'animation" }).click();
    await flottante.getByRole("button", { name: "Mettre l'animation en pause" }).waitFor();
    await flottante.getByRole("button", { name: "Arrêter l'animation" }).click();
    assert.equal(await pointRoue.getAttribute("style"), repos);
    assert.equal(await editeur.locator(".en-lecture").count(), 0);
    // Réglages de l'écriture sans distraction : mode, couleurs, police, taille et largeur, gardés sur l'appareil.
    const reglages = page.getByRole("dialog", { name: "Réglages de l'écriture" });
    const texteEcrit = page.locator(".manuscrit");
    const style = (propriete) => texteEcrit.evaluate((e, p) => getComputedStyle(e)[p], propriete);
    const regler = (nom, valeur) => reglages.getByLabel(nom).evaluate((e, v) => { e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); }, valeur);
    assert.equal(await style("fontSize"), "24px");
    const fondAvant = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    await page.getByRole("button", { name: "Réglages de l'écriture" }).click();
    await reglages.getByRole("radio", { name: "Sombre" }).check({ force: true });
    assert.equal(await reglages.getByRole("radio", { name: "Sombre" }).evaluate((e) => e === document.activeElement), true, "le focus reste sur le choix");
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "sombre");
    await capture("6f-reglages-sombre");
    await reglages.getByRole("radio", { name: "Clair" }).check({ force: true });
    await reglages.getByRole("radio", { name: "Sépia" }).check({ force: true });
    assert.notEqual(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), fondAvant);
    await reglages.getByRole("radio", { name: "Machine à écrire" }).check({ force: true });
    assert.match(await style("fontFamily"), /mono/i);
    await regler("Taille du texte", "2");
    assert.equal(await style("fontSize"), "32px");
    await regler("Largeur des lignes", "40");
    assert.equal(await texteEcrit.evaluate((e) => getComputedStyle(e.closest(".feuille > *") ?? e).maxWidth), "640px");
    await capture("6f-reglages");
    // Échap ferme le panneau sans quitter la concentration ; les réglages survivent au rechargement du panneau.
    await page.keyboard.press("Escape");
    await reglages.waitFor({ state: "hidden" });
    assert.equal(await page.getByRole("button", { name: "Quitter la concentration" }).isVisible(), true);
    assert.equal(JSON.parse(await page.evaluate(() => localStorage.getItem("bookalvo.concentration"))).police, "mono");
    await page.getByRole("button", { name: "Réglages de l'écriture" }).click();
    await reglages.getByRole("button", { name: "Rétablir les réglages d'origine" }).click();
    assert.equal(await style("fontSize"), "24px");
    assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), fondAvant);
    // La couleur des sections, masquée en concentration, revient sur option.
    const fondSection = () => editeur.locator(".de-section").first().evaluate((e) => getComputedStyle(e).backgroundColor);
    const aDesSections = (await editeur.locator(".de-section").count()) > 0;
    if (aDesSections) assert.equal(await fondSection(), "rgba(0, 0, 0, 0)");
    await reglages.getByLabel("Afficher la couleur des sections").check();
    if (aDesSections) assert.notEqual(await fondSection(), "rgba(0, 0, 0, 0)");
    assert.equal(JSON.parse(await page.evaluate(() => localStorage.getItem("bookalvo.concentration"))).sections, true);
    await capture("6d-concentration-sections");
    await reglages.getByLabel("Afficher la couleur des sections").uncheck();
    await reglages.getByRole("button", { name: "Fermer les réglages" }).click();
    // L'icône des chapitres ouvre le volet des chapitres et sections ; Échap le referme sans quitter la concentration.
    const voletChapitres = page.getByRole("complementary", { name: "Chapitres" });
    await page.getByRole("button", { name: "Chapitres et sections" }).click();
    await voletChapitres.getByRole("link", { name: /^1\. / }).waitFor();
    await capture("6e-concentration-chapitres");
    await page.keyboard.press("Escape");
    await voletChapitres.waitFor({ state: "hidden" });
    assert.equal(await page.getByRole("button", { name: "Quitter la concentration" }).isVisible(), true);
    // Raccourcis clavier : volet des chapitres, aide, concentration.
    await editeur.click();
    await page.keyboard.press("Alt+m");
    await voletChapitres.getByRole("link", { name: /^1\. / }).waitFor();
    await page.keyboard.press("Alt+m");
    await voletChapitres.waitFor({ state: "hidden" });
    await page.keyboard.press("Alt+h");
    await dialogue.getByText("Chapitre suivant").waitFor();
    await dialogue.getByRole("button", { name: "Fermer" }).last().click();
    await page.keyboard.press("Alt+c");
    await bouton("Se concentrer").waitFor();
    await page.keyboard.press("Alt+c");
    await page.getByRole("button", { name: "Quitter la concentration" }).waitFor();
    // Quitter la concentration arrête l'animation et retire son bouton.
    await flottante.getByRole("button", { name: "Animer la lecture du chapitre" }).click();
    await page.getByRole("button", { name: "Quitter la concentration" }).click();
    // Hors concentration, le bouton de réglages n'existe pas et la page reprend ses couleurs.
    assert.equal(await page.getByRole("button", { name: "Réglages de l'écriture" }).isVisible(), false);
    assert.equal(await page.evaluate(() => document.body.dataset.teinte), undefined);
    assert.equal(await editeur.locator(".en-lecture").count(), 0);
    assert.equal(await flottante.getByRole("button", { name: /animation|Animer/ }).count(), 0);
    await bouton("Se concentrer").click();
    await page.keyboard.press("Escape");
    await flottante.waitFor({ state: "detached" });
    assert.equal(await page.locator(".atelier.concentration").count(), 1, "Échap ferme d'abord la fenêtre");
    await page.getByRole("button", { name: "Intensité", exact: true }).click();
    await flottante.waitFor();
    await page.keyboard.press("Alt+i");
    await flottante.waitFor({ state: "detached" });
    // Lecture à voix haute, encore en concentration : bouton rond, barre en bas, paragraphe surligné.
    const phrasesDites = () => page.evaluate(() => window.__dits.slice());
    const barreVoix = page.getByRole("group", { name: "Lecture à voix haute" });
    await page.getByRole("button", { name: "Écouter" }).click();
    await barreVoix.waitFor();
    await page.locator(".manuscrit .en-lecture").waitFor();
    assert.equal((await phrasesDites())[0].voix, "Google français", "seule la voix Google français est utilisée");
    assert.equal(await barreVoix.getByLabel("Voix", { exact: true }).isVisible(), false, "pas de choix de voix quand Google français existe");
    await barreVoix.getByText("le texte lu est envoyé à Google").waitFor();
    await barreVoix.getByRole("button", { name: "Mettre la lecture en pause" }).click();
    const ditsEnPause = (await phrasesDites()).length;
    await page.waitForTimeout(500);
    assert.equal((await phrasesDites()).length, ditsEnPause, "rien n'est dit pendant la pause");
    assert.equal(await page.locator(".manuscrit .en-lecture").count(), 1, "la pause garde le surlignage");
    await barreVoix.getByLabel("Vitesse").selectOption({ label: "Rapide" });
    await barreVoix.getByRole("button", { name: "Reprendre la lecture" }).click();
    const ditsRepris = await phrasesDites();
    assert.equal(ditsRepris.length, ditsEnPause + 1);
    assert.equal(ditsRepris[ditsRepris.length - 1].vitesse, 1.2);
    assert.equal(ditsRepris[ditsRepris.length - 1].texte, ditsRepris[ditsEnPause - 1].texte, "la phrase interrompue est redite");
    await capture("7a1-voix");
    await barreVoix.getByRole("button", { name: "Arrêter la lecture" }).click();
    assert.equal(await page.locator(".manuscrit .en-lecture").count(), 0);
    await page.keyboard.press("Escape");
    await barreVoix.waitFor({ state: "hidden" });
    await page.getByRole("button", { name: "Quitter la concentration" }).click();
    // Hors concentration : Alt+L lance et met en pause ; la lecture s'arrête d'elle-même à la fin du chapitre.
    await page.keyboard.press("Alt+l");
    await barreVoix.waitFor();
    await barreVoix.getByRole("button", { name: "Mettre la lecture en pause" }).waitFor();
    await page.keyboard.press("Alt+l");
    await barreVoix.getByRole("button", { name: "Reprendre la lecture" }).waitFor();
    await page.keyboard.press("Alt+l");
    await barreVoix.getByRole("button", { name: "Lire à voix haute" }).waitFor({ timeout: 30000 });
    assert.equal(await page.locator(".manuscrit .en-lecture").count(), 0);
    // Sans la voix Google (autre navigateur) : une voix de l'appareil la remplace, et le choix revient.
    await page.evaluate(() => window.__sansGoogle());
    await barreVoix.getByRole("button", { name: "Fermer la lecture à voix haute" }).click();
    await page.keyboard.press("Alt+l");
    if ((await page.request.head(`${BASE}/voix/LICENCES.txt`)).ok()) {
      // Voix naturelle embarquée (installée par outils/voix.sh) : proposée d'abord, téléchargée seulement si l'auteur l'accepte.
      assert.deepEqual(await barreVoix.getByLabel("Voix", { exact: true }).locator("option").allInnerTexts(), ["Voix naturelle BookAlvo", "Thomas", "Aline (en ligne)"]);
      const avant = await page.evaluate(() => window.__dits.length);
      await barreVoix.getByRole("button", { name: "Utiliser la voix de l'appareil" }).click();
      await page.waitForFunction((n) => window.__dits.length > n, avant);
      assert.equal(await page.evaluate(() => window.__dits[window.__dits.length - 1].voix), "fr-locale");
      await barreVoix.getByRole("button", { name: "Arrêter la lecture" }).click();
      // Choisie dans la liste, puis acceptée : la voix est calculée ici, sans passer par la voix du navigateur.
      await barreVoix.getByLabel("Voix", { exact: true }).selectOption({ label: "Voix naturelle BookAlvo" });
      await barreVoix.getByRole("button", { name: "Lire à voix haute" }).click();
      await capture("7a1-voix-invite");
      const ditsAvant = await page.evaluate(() => window.__dits.length);
      await barreVoix.getByRole("button", { name: "Télécharger la voix" }).click();
      await page.locator(".manuscrit .en-lecture").waitFor({ timeout: 60000 });
      await barreVoix.getByText("Voix naturelle BookAlvo : calculée sur cet appareil").waitFor({ timeout: 60000 });
      await barreVoix.getByRole("button", { name: "Lire à voix haute" }).waitFor({ timeout: 120000 });
      assert.equal(await page.evaluate(() => window.__dits.length), ditsAvant, "la voix du navigateur n'a pas servi");
      assert.equal(await barreVoix.getByText("n'a pas pu être préparée").count(), 0);
      // Fichier audio du chapitre, par la voix Kokoro.
      await barreVoix.getByRole("button", { name: "Fichier audio…" }).click();
      await dialogue.getByRole("button", { name: "Générer le fichier audio" }).click();
      await dialogue.getByText("Fichier prêt").waitFor({ timeout: 300000 });
      // En MP3 par défaut : un fichier léger, lisible dans la fenêtre.
      const [mp3] = await Promise.all([page.waitForEvent("download"), dialogue.getByRole("link", { name: "Télécharger le fichier (MP3)" }).click()]);
      assert.match(mp3.suggestedFilename(), /\.mp3$/);
      const son = require("node:fs").readFileSync(await mp3.path());
      assert.equal(son[0], 0xff, "en-tête MP3");
      assert.ok(son.length > 8000 * 3 && son.length < 300000, `fichier MP3 de ${son.length} octets`);
      const ecoute = await dialogue.locator("audio").evaluate((a) => new Promise((ok) => (a.duration > 0 ? ok(a.duration) : a.addEventListener("loadedmetadata", () => ok(a.duration)))));
      assert.ok(ecoute > 3, `durée lue par le navigateur : ${ecoute} s`);
      await capture("7a1-audio");
      await dialogue.getByRole("button", { name: "Fermer" }).last().click();
      console.log("- voix embarquées : Piper en direct après accord, fichier audio Kokoro");
      // Voix en ligne (simulée ici, sans appel payant) : proposée pour un livre payé, avec son coût et le budget audio.
      if (BASE.includes("127.0.0.1")) {
        // Le livre d'essai reçoit un crédit, directement en base : la voix en ligne est réservée aux livres payés.
        const livreId = /livre\/([0-9a-f-]{36})/.exec(page.url())?.[1];
        const sortie = require("node:child_process").execFileSync("php", ["artisan", "tinker", "--execute",
          `$p = App\\Models\\Projet::findOrFail('${livreId}'); $c = app(App\\Livre\\Credits::class); $c->ouvrir(App\\Models\\User::findOrFail($p->user_id), 'e2e-${livreId}', 1, 14900);`
          + ` Illuminate\\Support\\Facades\\DB::transaction(fn () => $c->reserver($p)); echo 'credit-pose';`],
          { cwd: require("node:path").join(__dirname, "../api"), encoding: "utf8" });
        assert.match(sortie, /credit-pose/, sortie.slice(0, 400));
      }
      await barreVoix.getByRole("button", { name: "Fichier audio…" }).click();
      const enLigne = dialogue.getByRole("radio", { name: /^Voix Simulation, en ligne/ });
      await dialogue.getByText(/Voix Simulation, en ligne|proposée pour les livres payés/).first().waitFor();
      if (await enLigne.count()) {
        await enLigne.check();
        await dialogue.getByText(/Environ 0,0\d €, compté dans le budget audio/).waitFor();
        assert.deepEqual(await dialogue.locator(".choix-audio select option").allInnerTexts(), ["Marie", "Camille"]);
        await capture("7a2-audio-en-ligne");
        // Le livre entier : MP3 imposé, chaque chapitre annoncé par son titre, et un coût plus élevé.
        const coutChapitre = await dialogue.getByText(/Environ 0,0\d €, compté/).innerText();
        await dialogue.getByRole("radio", { name: "Le livre entier" }).check();
        await dialogue.getByText(/chapitres?, environ .* d'écoute\. Chaque chapitre est annoncé par son titre/).waitFor();
        assert.ok(await dialogue.getByRole("radio", { name: /^WAV/ }).isDisabled());
        assert.ok(await dialogue.getByRole("radio", { name: "MP3", exact: true }).isChecked());
        await capture("7a2-audio-livre");
        await dialogue.getByRole("button", { name: "Générer le fichier audio" }).click();
        await dialogue.getByText("Fichier prêt").waitFor({ timeout: 60000 });
        const [livreAudio] = await Promise.all([page.waitForEvent("download"), dialogue.getByRole("link", { name: "Télécharger le fichier (MP3)" }).click()]);
        assert.match(livreAudio.suggestedFilename(), /\.mp3$/);
        const tailleLivre = require("node:fs").statSync(await livreAudio.path()).size;
        await dialogue.getByRole("button", { name: "Fermer" }).last().click();
        // Un chapitre seul, en WAV.
        await barreVoix.getByRole("button", { name: "Fichier audio…" }).click();
        await dialogue.getByRole("radio", { name: /^Voix Simulation, en ligne/ }).waitFor();
        await dialogue.getByRole("radio", { name: "WAV, sans compression" }).check();
        await dialogue.getByRole("button", { name: "Générer le fichier audio" }).click();
        await dialogue.getByText("Fichier prêt").waitFor({ timeout: 60000 });
        const [enregistre] = await Promise.all([page.waitForEvent("download"), dialogue.getByRole("link", { name: "Télécharger le fichier (WAV)" }).click()]);
        const wav = require("node:fs").readFileSync(await enregistre.path());
        assert.equal(wav.subarray(0, 4).toString(), "RIFF");
        assert.ok(wav.length > 20000);
        console.log(`- fichier audio par la voix en ligne (simulée) : livre entier en MP3 (${tailleLivre} octets, ${coutChapitre.slice(0, 16)} pour un chapitre), chapitre en WAV`);
      } else console.log("- voix en ligne : non proposée, le livre d'essai n'est pas payé");
      await dialogue.getByRole("button", { name: /^(Fermer|Annuler)$/ }).last().click();
    } else {
      await barreVoix.getByText("Voix de cet appareil.").waitFor();
      assert.equal(await page.evaluate(() => window.__dits[window.__dits.length - 1].voix), "fr-locale");
      await barreVoix.getByRole("button", { name: "Arrêter la lecture" }).click();
    }
    await barreVoix.getByRole("button", { name: "Fermer la lecture à voix haute" }).click();
    await barreVoix.waitFor({ state: "hidden" });
    assert.equal(await page.getByRole("button", { name: "Écouter" }).getAttribute("aria-pressed"), "false");
    // Orthographe et grammaire : rien ne part avant l'accord, et chaque correction se décide une à une.
    // Le service en ligne est simulé ici. Les corrections portent sur un paragraphe sans décision de l'auteur :
    // modifier un paragraphe remet ses contrôles à revoir, ce qui est voulu.
    const envoisCorrecteur = [];
    await contexte.route("https://api.languagetool.org/**", async (route) => {
      const recu = new URLSearchParams(route.request().postData() ?? "");
      const texte = recu.get("text") ?? "";
      envoisCorrecteur.push({ langue: recu.get("language"), cookie: route.request().headers()["cookie"] });
      const match = (mot, message, remplacements) => (texte.includes(mot) ? [{ offset: texte.indexOf(mot), length: mot.length, message, replacements: remplacements.map((value) => ({ value })), rule: { id: "ESSAI", category: { name: "Essai" } } }] : []);
      await route.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" },
        body: JSON.stringify({ matches: [...match("Ouverture", "Mot à vérifier.", ["Entame", "Prélude"]), ...match("traitée", "Accord à vérifier.", ["traité"]),
          ...match("Léa", "Faute de frappe possible.", ["Lea"]).map((m) => ({ ...m, rule: { id: "FR_SPELLING_RULE", issueType: "misspelling", category: { name: "Fautes de frappe" } } }))] }) });
    });
    const texteAvant = await editeur.innerText();
    await page.getByRole("button", { name: "Orthographe" }).click();
    await dialogue.getByText("sera envoyé à LanguageTool").waitFor();
    assert.equal(envoisCorrecteur.length, 0, "rien n'est envoyé avant l'accord");
    await dialogue.getByRole("button", { name: "Vérifier ce chapitre" }).click();
    await dialogue.getByText("3 signalements.").waitFor();
    assert.deepEqual(envoisCorrecteur.map((e) => [e.langue, e.cookie]), [["fr", undefined]]);
    // Un mot inconnu mais voulu rejoint le dictionnaire du livre, gardé avec lui : il n'est plus signalé.
    await dialogue.getByRole("button", { name: "Ajouter « Léa » au dictionnaire du livre" }).click();
    await dialogue.getByText("2 signalements.").waitFor();
    await dialogue.getByText("Non signalé : 1 mot de votre dictionnaire.").waitFor();
    await dialogue.getByText("Dictionnaire du livre : 1 mot").waitFor();
    await capture("7a3-correcteur");
    await dialogue.getByRole("button", { name: "Ignorer" }).last().click();
    await dialogue.getByText("1 signalement.").waitFor();
    await dialogue.getByRole("button", { name: "Remplacer « Ouverture » par « Entame »" }).click();
    await dialogue.getByText("Plus rien à signaler : 1 correction appliquée.").waitFor();
    assert.match(await editeur.innerText(), /\] Entame : Option B/);
    await dialogue.getByRole("button", { name: "Fermer" }).last().click();
    // La correction s'annule comme une frappe ; l'accord donné n'est pas redemandé.
    await editeur.click();
    await page.keyboard.press("ControlOrMeta+z");
    await page.waitForFunction((t) => document.querySelector(".manuscrit")?.innerText === t, texteAvant).catch(() => {});
    assert.equal(await editeur.innerText(), texteAvant);
    // Correction libre : l'auteur tape son propre texte. Puis le mot retiré du dictionnaire est de nouveau signalé.
    await page.getByRole("button", { name: "Orthographe" }).click();
    await dialogue.getByText("2 signalements.").waitFor();
    await dialogue.getByLabel("Autre correction pour « Ouverture »").fill("Prologue");
    await dialogue.getByRole("button", { name: "Remplacer par ce texte" }).first().click();
    await dialogue.getByText("1 signalement, 1 correction appliquée.").waitFor();
    assert.match(await dialogue.locator(".signalements .contexte").last().innerText(), /\] Prologue : Option B/, "l'extrait suit le texte corrigé");
    assert.match(await editeur.innerText(), /\] Prologue : Option B/);
    await dialogue.getByText("Dictionnaire du livre : 1 mot").click();
    await dialogue.getByRole("button", { name: "Retirer « Léa » du dictionnaire" }).click();
    await dialogue.getByText("2 signalements, 1 correction appliquée.").waitFor();
    await capture("7a3-correcteur-dictionnaire");
    // Le soulignement pendant l'écriture est une option, décochée par défaut : rien n'est souligné sans elle.
    const optionContinu = dialogue.getByLabel("Souligner les fautes pendant l'écriture");
    assert.equal(await optionContinu.isChecked(), false);
    assert.equal(await editeur.getAttribute("spellcheck"), "true");
    await optionContinu.check();
    await dialogue.getByRole("button", { name: "Fermer" }).last().click();
    // L'option cochée, les fautes sont soulignées ; le correcteur du navigateur se tait.
    const traits = page.locator(".manuscrit .faute");
    const nombreDeTraits = (n) => page.waitForFunction((attendu) => document.querySelectorAll(".manuscrit .faute").length === attendu, n, { timeout: 20000 });
    // Le service simulé signale la première occurrence de chaque mot : « Léa », « traitée » et l'« Ouverture » restante.
    const premiereOuverture = () => page.waitForFunction(() => [...document.querySelectorAll(".manuscrit .faute")].some((e) => e.textContent === "Ouverture" && e.previousSibling?.textContent?.endsWith("] ")), null, { timeout: 20000 });
    await nombreDeTraits(3);
    assert.equal(await editeur.getAttribute("spellcheck"), "false");
    await page.keyboard.press("ControlOrMeta+z");
    await page.waitForFunction((t) => document.querySelector(".manuscrit")?.innerText === t, texteAvant).catch(() => {});
    assert.equal(await editeur.innerText(), texteAvant);
    // Après une pause dans la frappe, le paragraphe modifié est revérifié : la première « Ouverture » est de nouveau soulignée.
    await premiereOuverture();
    // Un clic sur un mot souligné ouvre ses corrections.
    await traits.filter({ hasText: "Ouverture" }).click();
    const menuFaute = page.getByRole("menu", { name: "Correction de « Ouverture »" });
    await menuFaute.getByText("Mot à vérifier.").waitFor();
    await capture("7a4-soulignement");
    await menuFaute.getByRole("menuitem", { name: /^Entame/ }).click();
    assert.match(await editeur.innerText(), /\] Entame : Option B/);
    await nombreDeTraits(2);
    await page.keyboard.press("ControlOrMeta+z");
    await page.waitForFunction((t) => document.querySelector(".manuscrit")?.innerText === t, texteAvant).catch(() => {});
    assert.equal(await editeur.innerText(), texteAvant);
    await premiereOuverture();
    await nombreDeTraits(3);
    // « Ignorer » retire le trait jusqu'à la fermeture du livre ; les fautes de grammaire ont leur propre couleur.
    await traits.filter({ hasText: "Léa" }).click();
    await page.getByRole("menu", { name: "Correction de « Léa »" }).getByRole("menuitem", { name: /^Ignorer/ }).click();
    await nombreDeTraits(2);
    assert.equal(await page.locator(".manuscrit .faute.grammaire").count(), 2);
    // En mode sans distraction, le bouton rond ouvre la même fenêtre. Le soulignement s'y coupe.
    await page.getByRole("button", { name: "Se concentrer" }).click();
    await nombreDeTraits(2);
    await page.getByRole("button", { name: "Orthographe" }).click();
    await dialogue.getByText("3 signalements.").waitFor();
    await dialogue.getByLabel("Souligner les fautes pendant l'écriture").uncheck();
    await dialogue.getByRole("button", { name: "Fermer" }).last().click();
    await nombreDeTraits(0);
    assert.equal(await editeur.getAttribute("spellcheck"), "true");
    await page.getByRole("button", { name: "Quitter la concentration" }).click();
    await contexte.unroute("https://api.languagetool.org/**");
    console.log("- orthographe et grammaire : accord, dictionnaire du livre, correction proposée puis libre, soulignement en continu, mode sans distraction");
    await page.getByRole("tab", { name: "Rédiger" }).click();
    // Insérer puis supprimer une section.
    await bouton("Ajouter une section").click();
    await dialogue.getByLabel("Titre de la section").fill("Épilogue");
    await bouton("Ajouter la section").click();
    await page.locator(".sections-du-chapitre").getByText("3. Épilogue").waitFor();
    await bouton("Rédiger la section 3").waitFor();
    await capture("7a2-sections");
    page.once("dialog", (d) => d.accept());
    await page.locator(".sections-detaillees > li").nth(2).getByRole("button", { name: "Supprimer la section" }).click();
    await page.locator(".sections-du-chapitre").getByText("3. Épilogue").waitFor({ state: "detached" });
    await enregistre();
    await page.reload();
    await editeur.locator("p.couleur-1").waitFor();
    await page.getByRole("tab", { name: "Vérifier" }).click();

    etape("bible : fiche de personnage complétée en deux fois, ennéagramme");
    await page.locator(".onglets").getByRole("link", { name: "Bible" }).click();
    await bouton("Nouveau personnage").click();
    await bouton("Enregistrer la fiche").click();
    await dialogue.getByText("Indiquez au moins un prénom ou un nom.").waitFor();
    await dialogue.getByLabel("Prénom").fill("Léa");
    await dialogue.getByLabel("Âge").fill("32 ans en 2020");
    await bouton("Enregistrer la fiche").click();
    await page.getByText("Fiche enregistrée : 2 rubriques sur 9.").waitFor();
    const carte = page.locator(".cartes-personnages li").filter({ hasText: "Léa" });
    await carte.getByText("2 rubriques sur 9").waitFor();
    await bouton("Compléter", carte).click();
    assert.equal(await dialogue.getByLabel("Âge").inputValue(), "32 ans en 2020");
    await dialogue.getByLabel("Nom", { exact: true }).fill("Morel");
    await dialogue.getByLabel("Personnalité (ennéagramme)").selectOption("4");
    await dialogue.getByText("S'accroche aux autres, devient envahissant, réclame l'attention (vers le type 2).").waitFor();
    await capture("7b-personnage");
    await bouton("Enregistrer la fiche").click();
    await carte.getByText("4 rubriques sur 9").waitFor();
    await page.reload();
    await page.getByRole("heading", { name: "Léa Morel" }).waitFor();
    await carte.getByText("Ennéagramme : 4. Le romantique").click();
    await carte.getByText(/Devient discipliné et objectif/).waitFor();
    // Depuis le bloc-notes : « @lé » propose Léa ; la puce ouvre sa fiche. Un nom inconnu est signalé.
    await page.locator(".onglets").getByRole("link", { name: "Écrire" }).click();
    await page.getByRole("tab", { name: "Bloc-notes" }).click();
    await bouton("Nouvelle note").click();
    const saisie = page.locator(".bloc-notes textarea").first();
    await saisie.click();
    await page.keyboard.type("Revoir la scène avec @lé");
    await page.locator(".propositions").getByRole("button", { name: /^@Léa Morel/ }).click();
    assert.match(await saisie.inputValue(), /avec @Léa $/);
    await page.keyboard.type("et @inconnu");
    await page.keyboard.press("Tab");
    await page.locator(".mentions .puce-mention.inconnue", { hasText: "@inconnu" }).waitFor();
    await page.locator(".mentions").getByRole("button", { name: /^@Léa Morel/ }).click();
    await dialogue.getByText("Personnage").waitFor();
    await capture("8b-mention");
    await page.keyboard.press("Escape");
    await capture("7c-bible");
    // Un personnage cité dans le paragraphe du curseur a son bouton, qui ouvre sa fiche.
    etape("personnages cités, interactions de la bible");
    const citesIci = page.getByRole("group", { name: "Personnages cités dans ce paragraphe" });
    await editeur.getByText("Léa avait 28 ans").first().click();
    await citesIci.getByRole("button", { name: "Léa Morel" }).click();
    await dialogue.getByText("Ennéagramme").waitFor();
    await page.keyboard.press("Escape");
    // Avec un second personnage cité dans le même paragraphe, la bible relie les deux et mène au paragraphe.
    await page.locator(".onglets").getByRole("link", { name: "Bible" }).click();
    assert.equal(await page.locator(".interactions").count(), 0, "pas de rubrique avec un seul personnage");
    await bouton("Nouveau personnage").click();
    await dialogue.getByLabel("Prénom").fill("Nantes");
    await dialogue.getByLabel("Description complémentaire").fill("Parle peu, observe beaucoup.");
    // L'ennéagramme complète les rubriques vides, sans IA et sans toucher à ce qui est écrit.
    await dialogue.getByLabel("Qualités").fill("Têtue");
    await dialogue.getByLabel("Personnalité (ennéagramme)").selectOption("5");
    await bouton("Compléter d'après ce type").click();
    assert.equal(await dialogue.getByLabel("Qualités").inputValue(), "Têtue");
    assert.match(await dialogue.getByLabel("Défauts").inputValue(), /^Distant/);
    assert.match(await dialogue.getByLabel("Ce qu'il ou elle aime faire").inputValue(), /^Lire/);
    await bouton("Enregistrer la fiche").click();
    await page.getByText("Parle peu, observe beaucoup.").waitFor();
    // Renommer dans tout le livre, puis revenir au nom d'origine : le texte suit dans les deux sens.
    const renommer = async (de, vers) => {
      await page.locator(".fiches li", { hasText: de }).getByRole("button", { name: "Renommer dans le livre" }).click();
      await dialogue.getByText(new RegExp(`« ${de} » figure [1-9]\\d* fois`)).waitFor();
      await dialogue.getByLabel("Nouveau nom").fill(vers);
      await bouton("Remplacer partout").click();
      await page.getByText(/remplacements? dans \d+ paragraphe/).first().waitFor();
      await page.getByRole("heading", { name: vers }).first().waitFor();
    };
    // Les interactions sont relevées par l'IA, à la demande ; rien n'est gardé sans accord.
    const interactions = page.locator(".interactions");
    await interactions.getByText(/L'IA relit vos chapitres/).waitFor();
    await bouton("Relever avec l'IA", interactions).click();
    await lancer();
    await dialogue.getByText(/interactions? relevées? dans/).waitFor();
    await bouton("Garder ce relevé").click();
    await interactions.getByRole("heading", { name: /Léa Morel.*Nantes/ }).waitFor();
    await interactions.getByText("[Simulation] Une relation tendue, qui s'apaise.").first().waitFor();
    await interactions.getByText(/^Dernier échange sur \d+ · chapitre/).waitFor();
    await interactions.getByText("[Simulation] Ils se parlent.").first().waitFor();
    // L'auteur corrige un résumé de l'IA.
    await interactions.getByRole("button", { name: /^Modifier le résumé du chapitre/ }).first().click();
    await dialogue.getByLabel("Résumé").fill("Elles s'évitent depuis l'enterrement.");
    await bouton("Enregistrer", dialogue).click();
    await interactions.getByText("Elles s'évitent depuis l'enterrement.").waitFor();
    await capture("7d-interactions");
    await interactions.getByRole("link", { name: "Ouvrir ce paragraphe" }).click();
    await page.waitForURL(/\/ecrire\/[0-9a-f-]+#[0-9a-f-]+$/);
    await editeur.waitFor();
    await capture("7e-cites");
    await page.locator(".onglets").getByRole("link", { name: /Contrôle/ }).click();
    await bouton("Tout revérifier").click();
    await page.getByRole("button", { name: /^Tout \(/ }).click();
    await page.getByText("Motif : Léa ment.").waitFor();
    await capture("7-verifier");
    // Le renommage change le texte : il vient en dernier, car les affirmations des paragraphes touchés sont alors à réexaminer.
    await page.locator(".onglets").getByRole("link", { name: "Bible" }).click();
    await renommer("Nantes", "Rennes");
    await renommer("Rennes", "Nantes");
    // Changement partout par l'IA : appliqué sans confirmation, puis rapport avec retour arrière par modification.
    await page.locator(".onglets").getByRole("link", { name: "Assistance IA" }).click();
    await bouton("Voir le coût : Faire un changement partout").click();
    await dialogue.getByLabel("Changement à faire partout").fill("Remplacer « Nantes » par « Rennes »");
    await bouton("Voir le coût", dialogue).click();
    await dialogue.getByText(/appliquées dès qu'elles seront prêtes/).waitFor();
    await lancer(false, true);
    await page.getByText(/modifications? appliquées?\. Le rapport/).first().waitFor();
    await page.getByRole("listitem").filter({ hasText: "Changement dans tout le livre" }).first().getByRole("button", { name: "Voir le résultat" }).click();
    await dialogue.getByText(/modifications? : [1-9]\d* en place, 0 non appliquée/).waitFor();
    assert.match(await dialogue.locator(".avant-apres").first().innerText(), /Nantes[\s\S]*Rennes/);
    assert.ok(await dialogue.getByText(/Fiche du personnage/).count() >= 1, "la fiche suit le changement");
    await capture("7f-changement");
    await dialogue.getByRole("button", { name: /^Annuler la modification/ }).first().click();
    await dialogue.getByText("Non appliquée").first().waitFor();
    await dialogue.getByRole("button", { name: /^Appliquer la modification/ }).first().click();
    await dialogue.getByText(/modifications? : [1-9]\d* en place, 0 non appliquée/).waitFor();
    // Tout annuler ramène le livre à son état d'avant.
    page.once("dialog", (d) => d.accept());
    await bouton("Tout annuler", dialogue).click();
    await dialogue.getByText(/modifications? : 0 en place/).waitFor();
    await page.keyboard.press("Escape");
    // Révision de tout le livre : une par chapitre écrit.
    await bouton("Voir le coût : Réviser tout le livre").click();
    await lancer();
    await dialogue.getByText(/Le chapitre tient son objectif|chapitres? révisés?/).first().waitFor();
    await page.keyboard.press("Escape");
    // Sections : déplacement avec le texte (boutons puis glisser-déposer), et rédaction à la main.
    etape("sections : déplacer avec le texte, écrire à la main");
    await page.locator(".onglets").getByRole("link", { name: "Écrire" }).click();
    await page.locator(".menu").getByRole("link", { name: /Le départ/ }).click();
    await page.getByRole("tab", { name: "Rédiger" }).click();
    const titresSections = () => page.locator(".sections-detaillees summary .titre-section").allInnerTexts();
    const texteColore = () => editeur.locator(".de-section").allInnerTexts();
    const [avantTitres, avantTexte] = [await titresSections(), await texteColore()];
    assert.equal(avantTitres.length, 2);
    // Une section rédigée est repliée : on l'ouvre pour atteindre ses boutons.
    await page.locator(".sections-detaillees > li").nth(0).locator("summary").click();
    await bouton("Descendre la section 1").click();
    await page.getByText(/déplacée en position 2, avec son texte/).first().waitFor();
    assert.match((await titresSections())[0], /Bascule/);
    assert.deepEqual(await texteColore(), [...avantTexte].reverse(), "le texte suit sa section");
    // Glisser la seconde section au-dessus de la première remet l'ordre d'origine.
    const lignes = page.locator(".sections-detaillees > li");
    const boite = await lignes.nth(0).boundingBox();
    await lignes.nth(1).locator(".poignee").hover();
    await page.mouse.down();
    await page.mouse.move(boite.x + boite.width / 2, boite.y + 6, { steps: 8 });
    await page.mouse.up();
    await page.waitForFunction((attendu) => document.querySelector(".sections-detaillees summary .titre-section")?.textContent === attendu, avantTitres[0]);
    assert.deepEqual(await texteColore(), avantTexte);
    await capture("7g-sections");
    // Une section ajoutée s'écrit à la main : le curseur se pose dans un paragraphe à sa couleur.
    await bouton("Ajouter une section").click();
    await dialogue.getByLabel("Titre de la section").fill("Écrite à la main");
    await bouton("Ajouter la section").click();
    await bouton("Écrire moi-même la section 3").click();
    await page.waitForFunction(() => document.activeElement?.closest(".manuscrit"));
    await page.keyboard.type("Texte tapé par l'auteur.");
    await editeur.locator(".de-section", { hasText: "Texte tapé par l'auteur." }).waitFor();
    assert.equal(await editeur.locator(".separateur-section").count(), 3);
    await enregistre();
    // Fichier texte : « *** » entre les sections, ou leur nom si l'auteur le demande.
    const fichierTexte = async (avecNoms) => {
      await bouton("Exporter").click();
      if (avecNoms) await dialogue.getByLabel(/Fichier texte : écrire le nom des sections/).check();
      const [t] = await Promise.all([page.waitForEvent("download"), bouton("Créer un fichier texte").click()]);
      return require("node:fs").readFileSync(await t.path(), "utf8");
    };
    const sansNoms = await fichierTexte(false);
    assert.match(sansNoms, /^# Le départ\n\n> Le vent se lève\.\n> — Auteur de démonstration\n\n/);
    assert.equal(sansNoms.split("\n\n***\n\n").length, 4, "trois séparateurs dans le premier chapitre");
    const avecNoms = await fichierTexte(true);
    assert.ok(!avecNoms.includes("***") && avecNoms.includes("\n\n## 3. Écrite à la main\n\nTexte tapé par l'auteur."), avecNoms.slice(0, 400));
    // « *** » puis Entrée ouvre une section à cet endroit ; son titre se change sur place.
    await editeur.locator(".de-section", { hasText: "Texte tapé par l'auteur." }).click();
    await page.keyboard.press("Control+End");
    await page.keyboard.press("Enter");
    await page.keyboard.type("***");
    await page.keyboard.press("Enter");
    await page.getByText(/Section 4 créée ici/).first().waitFor();
    await page.keyboard.type("Quatrième section, née de trois étoiles.");
    assert.equal(await editeur.locator(".separateur-section").count(), 4);
    assert.equal(await editeur.locator("p[data-id]").evaluateAll((ps) => ps.filter((p) => p.textContent.trim() === "***").length), 0, "les étoiles tapées ne restent pas dans le texte");
    await bouton("Renommer la section 4").click();
    await page.getByLabel("Titre de la section 4").fill("Les étoiles");
    await page.keyboard.press("Enter");
    await page.locator(".sections-detaillees .titre-section", { hasText: "4. Les étoiles" }).waitFor();
    await enregistre();
    await page.getByRole("link", { name: "BookAlvo" }).click();
    await page.getByText("Les marées d'Orne").waitFor();
    await capture("8-bibliotheque");

    etape("largeurs de 320 à 1440 px, sans débordement ni petite cible");
    await page.getByRole("link", { name: "L'IA au travail", exact: true }).click();
    await editeur.waitFor();
    const livre = page.url().split("/ecrire")[0];
    for (const largeur of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width: largeur, height: 844 });
      for (const onglet of ["ecrire", "plan", "references", "verifier", "assistance"]) {
        await page.goto(`${livre}/${onglet}`);
        await page.locator("h1").first().waitFor();
        const mesure = await page.evaluate(() => ({
          depasse: document.documentElement.scrollWidth - innerWidth,
          petites: [...document.querySelectorAll("button, a, select, summary, input:not([type=checkbox], [type=radio], [type=file])")]
            .filter((e) => e.offsetParent && !e.closest(".manuscrit") && (e.offsetHeight < 43.5 || e.offsetWidth < 43.5)).map((e) => `${e.tagName} ${e.textContent.slice(0, 30)} ${e.offsetWidth}x${e.offsetHeight}`),
        }));
        assert.ok(mesure.depasse <= 0, `${onglet} à ${largeur} px déborde de ${mesure.depasse} px`);
        assert.deepEqual(mesure.petites, [], `${onglet} à ${largeur} px : cibles trop petites`);
        if (largeur === 390 || largeur === 1024) await capture(`9-${largeur}-${onglet}`);
      }
    }

    etape("panneaux : Échap ferme et rend le focus ; concentration");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${livre}/ecrire`);
    for (const nom of ["Chapitres", "Preuves et contrôle"]) {
      await bouton(nom).click();
      await page.getByRole("complementary", { name: nom }).waitFor();
      await capture(`10-panneau-${nom.split(" ")[0]}`);
      await page.keyboard.press("Escape");
      await page.getByRole("complementary", { name: nom }).waitFor({ state: "hidden" });
      assert.equal(await page.evaluate(() => document.activeElement.textContent), nom);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await bouton("Se concentrer").click();
    assert.equal(await page.getByRole("complementary").count(), 0);
    // Le texte seul : ni menu du livre, ni titre, ni barre de mise en forme, ni couleur de section.
    for (const cache of [".barre", ".outils", ".feuille .ba-title", ".feuille .ba-meta"]) assert.equal(await page.locator(cache).isVisible(), false, cache);
    assert.equal(await bouton("Actions").count(), 0);
    assert.equal(await bouton("Quitter la concentration").isVisible(), true);
    assert.ok(parseFloat(await page.locator(".manuscrit").evaluate((e) => getComputedStyle(e).fontSize)) >= 22);
    assert.ok((await page.locator(".manuscrit").boundingBox()).width > 800);
    await capture("11-concentration");
    // Sur téléphone, les outils se rangent derrière un seul bouton, pour laisser le texte lisible.
    assert.equal(await bouton("Outils d'écriture").isVisible(), false);
    assert.equal(await bouton("Intensité").isVisible(), true);
    await page.setViewportSize({ width: 390, height: 844 });
    for (const nom of ["Intensité", "Orthographe", "Chapitres et sections"]) assert.equal(await bouton(nom).isVisible(), false, nom);
    assert.equal(await bouton("Quitter la concentration").isVisible(), true);
    assert.equal(await page.locator(".compteur-mots").isVisible(), false, "pas de compteur de mots en concentration sur téléphone");
    await capture("11-concentration-mobile");
    await bouton("Outils d'écriture").click();
    for (const nom of ["Intensité", "Orthographe", "Chapitres et sections"]) assert.equal(await bouton(nom).isVisible(), true, nom);
    await capture("11-concentration-mobile-outils");
    await bouton("Chapitres et sections").click();
    await page.keyboard.press("Escape");
    assert.equal(await bouton("Intensité").isVisible(), false, "un outil choisi referme le groupe");
    // Téléphone en paysage : large mais bas, les outils restent rangés.
    await page.setViewportSize({ width: 844, height: 390 });
    assert.equal(await bouton("Intensité").isVisible(), false, "paysage");
    assert.equal(await bouton("Outils d'écriture").isVisible(), true, "paysage");
    assert.equal(await page.locator(".compteur-mots").isVisible(), false, "paysage");
    await page.setViewportSize({ width: 1440, height: 900 });
    assert.equal(await page.locator(".compteur-mots").isVisible(), true, "le compteur reste sur grand écran");
    await page.keyboard.press("Escape");
    assert.equal(await page.getByRole("complementary").count(), 2);
    // Mode sombre : choisi par un bouton, gardé au rechargement, lisible.
    await bouton("Passer en mode sombre").click();
    await page.reload();
    await bouton("Passer en mode clair").waitFor();
    const lum = (c) => { const [r, g, b] = c.match(/\d+/g).map(Number); return (r * 299 + g * 587 + b * 114) / 1000; };
    assert.ok(lum(await page.locator("body").evaluate((e) => getComputedStyle(e).backgroundColor)) < 60);
    assert.ok(lum(await editeur.evaluate((e) => getComputedStyle(e).color)) > 190);
    await capture("12-mode-sombre");
    await page.getByRole("tab", { name: "Rédiger" }).click();
    await capture("12-mode-sombre-rediger");
    await bouton("Passer en mode clair").click();
    await bouton("Exporter").click();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(50);
    assert.equal(await page.evaluate(() => document.activeElement.textContent), "Exporter");
    assert.deepEqual(erreurs, []);

    // Application installable, qui s'ouvre sans réseau : manifeste, icônes, puis rechargement hors connexion.
    etape("hors connexion : livre ouvert et modifié depuis l'appareil, liste gardée, envoi au retour du réseau");
    const manifeste = await page.evaluate(async () => {
      const m = await (await fetch(document.querySelector("link[rel=manifest]").href)).json();
      const icones = await Promise.all(m.icons.map(async (i) => (await fetch(new URL(i.src, document.baseURI))).headers.get("content-type")));
      return { nom: m.name, affichage: m.display, depart: m.start_url, icones };
    });
    assert.deepEqual(manifeste, { nom: "BookAlvo", affichage: "standalone", depart: "/app/", icones: ["image/png", "image/png", "image/png"] });
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    // Sans réseau : le livre s'ouvre depuis la copie de l'appareil, le texte et la bible se modifient.
    await page.goto(`${BASE}/app/`);
    await page.getByRole("link", { name: "Les marées d'Orne" }).click();
    await page.locator(".onglets").getByRole("link", { name: "Bible" }).waitFor();
    await contexte.setOffline(true);
    await page.reload();
    await page.locator(".copie-locale").waitFor();
    const idLivre = /livre\/([0-9a-f-]+)/.exec(page.url())[1];
    await page.locator(".onglets").getByRole("link", { name: "Écrire" }).click();
    await editeur.click();
    await page.keyboard.press("Control+End");
    await page.keyboard.type(" Phrase écrite sans réseau.");
    await page.locator(".onglets").getByRole("link", { name: "Bible" }).click();
    await bouton("Nouveau personnage").click();
    await dialogue.getByLabel("Prénom").fill("Horsligne");
    await bouton("Enregistrer la fiche").click();
    await page.getByText("Horsligne").first().waitFor();
    await page.waitForTimeout(900);
    // Fermer puis rouvrir, toujours sans réseau : rien n'est perdu.
    await page.reload();
    await page.locator(".copie-locale").waitFor();
    await page.getByText("Horsligne").first().waitFor();
    await page.locator(".onglets").getByRole("link", { name: "Écrire" }).click();
    await editeur.getByText("Phrase écrite sans réseau.").waitFor();
    await capture("13-hors-connexion-livre");
    // La liste des livres vient elle aussi de l'appareil.
    await page.goto(`${BASE}/app/`);
    await page.getByText(/Hors connexion : cette liste vient de cet appareil/).waitFor();
    await page.getByText(/Gardé sur cet appareil/).first().waitFor();
    await capture("13-hors-connexion-liste");
    // Retour du réseau : tout part, texte et fiche.
    await page.goto(`${BASE}/app/livre/${idLivre}/ecrire`);
    await editeur.getByText("Phrase écrite sans réseau.").waitFor();
    await contexte.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await enregistre();
    assert.equal(await page.locator(".copie-locale").isVisible(), false);
    const surServeur = await page.evaluate(async (id) => JSON.stringify(await (await fetch(`/api/projets/${id}`, { headers: { Accept: "application/json" } })).json()), idLivre);
    assert.ok(surServeur.includes("Phrase écrite sans réseau.") && surServeur.includes("Horsligne"), "le serveur a reçu le texte et la fiche");
    // Sans copie ni session gardée, l'application dit simplement qu'elle attend le réseau.
    await page.evaluate(() => new Promise((fin) => { const d = indexedDB.deleteDatabase("bookalvo-copies"); d.onsuccess = d.onerror = d.onblocked = () => fin(null); }));
    await contexte.setOffline(true);
    await page.reload();
    await page.getByRole("heading", { name: "Vous êtes hors connexion" }).waitFor();
    await contexte.setOffline(false);
    await bouton("Réessayer").click().catch(() => {});
    await page.locator(".onglets").getByRole("link", { name: "Écrire" }).waitFor();

    // Parties facultatives : un prologue et une conclusion, hors numérotation, rangés à leur place et gardés par le serveur.
    etape("préface, prologue, conclusion : ajout au plan, sans décaler les numéros");
    await page.locator(".onglets").getByRole("link", { name: "Plan" }).click();
    await bouton("Préface, prologue, conclusion…").click();
    await bouton("Ajouter : Conclusion").click();
    await bouton("Préface, prologue, conclusion…").click();
    assert.equal(await bouton("Ajouter : Conclusion").isDisabled(), true);
    await bouton("Ajouter : Prologue").click();
    await enregistre();
    await page.reload();
    await page.locator("ol.chapitres > li a").first().waitFor();
    const auPlan = await page.locator("ol.chapitres > li a").allInnerTexts();
    assert.deepEqual([auPlan[0], auPlan[1], auPlan.at(-1)], ["Prologue", "Le départ", "Conclusion"]);
    // Le numéro affiché devant chaque ligne : aucun pour le prologue, 1 pour le premier chapitre.
    const numeros = await page.locator("ol.chapitres > li").evaluateAll((lis) => lis.map((li) => getComputedStyle(li, "::before").content));
    assert.deepEqual([numeros[0], numeros[1]], ['""', 'counter(c) "."']);
    assert.equal(await page.locator("ol.chapitres > li").nth(1).evaluate((li) => getComputedStyle(li).counterIncrement), "c 1");
    assert.equal(await page.locator("ol.chapitres > li").nth(0).evaluate((li) => getComputedStyle(li).counterIncrement), "none");
    await capture("14-parties");
    await page.locator("ol.chapitres > li a").first().click();
    await page.locator(".feuille .ba-meta", { hasText: /^Prologue · / }).waitFor();
    // Supprimer un chapitre : vide, il quitte le plan ; avec du texte, ses paragraphes restent récupérables chez le voisin.
    etape("suppression d'un chapitre, vide puis avec du texte");
    await editeur.click();
    await page.keyboard.type("Texte du prologue, à retrouver.");
    await enregistre();
    await page.locator(".onglets").getByRole("link", { name: "Plan" }).click();
    await bouton("Supprimer Conclusion").click();
    await dialogue.getByText("Ce chapitre est vide").waitFor();
    await bouton("Supprimer le chapitre").click();
    await bouton("Supprimer Prologue").click();
    await dialogue.getByText(/parmi les paragraphes supprimés/).waitFor();
    await capture("14-suppression-chapitre");
    await bouton("Supprimer le chapitre").click();
    await enregistre();
    await page.reload();
    await page.locator("ol.chapitres > li a").first().waitFor();
    const apres = await page.locator("ol.chapitres > li a").allInnerTexts();
    assert.ok(apres[0] === "Le départ" && !apres.includes("Conclusion") && !apres.includes("Prologue"), apres.join(" | "));
    const garde = await page.evaluate(async () => JSON.stringify((await (await fetch(`/api/projets/${/livre\/([0-9a-f-]+)/.exec(location.href)[1]}`, { headers: { Accept: "application/json" } })).json()).passages.filter((p) => p.texte.includes("Texte du prologue"))));
    assert.match(garde, /"archive":true/, "le texte du chapitre supprimé reste dans le livre, archivé");

    const profil = await page.evaluate(async () => {
      const jeton = decodeURIComponent(/XSRF-TOKEN=([^;]*)/.exec(document.cookie)[1]);
      return (await fetch("/api/moi", { method: "DELETE", headers: { "X-XSRF-TOKEN": jeton, "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ password: "mot-de-passe-de-test" }) })).status;
    });
    assert.equal(profil, 204);
    console.log("Parcours de l'interface réussi.");
  } catch (e) {
    await capture("echec");
    console.error("Erreurs du navigateur :", erreurs);
    throw e;
  } finally {
    await navigateur.close();
  }
})().catch((e) => { console.error(String(e.stack ?? e).slice(0, 1800)); process.exit(1); });
