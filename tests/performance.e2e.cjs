/**
 * Mesures sur un roman de 60 000 mots (20 chapitres), dans Chromium.
 * BOOKALVO_APP désigne une autre adresse, pour comparer deux versions de l'application.
 * Lancer : npm run test:performance
 */
const { mkdirSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { chromium } = require("playwright");

const BASE = process.env.BOOKALVO_URL ?? "http://127.0.0.1:8000";
const APP = process.env.BOOKALVO_APP ?? "/app/";
const DOSSIER = join(tmpdir(), "bookalvo-performance");
mkdirSync(DOSSIER, { recursive: true });

(async () => {
  const roman = join(DOSSIER, "roman.txt");
  writeFileSync(roman, Array.from({ length: 20 }, (_, c) =>
    `# Chapitre ${c + 1}\n` + Array.from({ length: 50 }, (_, i) => `Paragraphe ${c}-${i} ` + "mot ".repeat(58)).join("\n")).join("\n"));

  const navigateur = await chromium.launch();
  const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 }, locale: "fr-FR" });
  page.setDefaultTimeout(30000);
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  const bouton = (nom) => page.getByRole("button", { name: nom, exact: true });
  const mesures = {};
  const chrono = async (nom, action) => {
    const debut = Date.now();
    await action();
    mesures[nom] = Date.now() - debut;
  };
  /** Octets transférés pour afficher l'écran courant. */
  const poids = () => page.evaluate(() => Math.round(performance.getEntriesByType("resource").reduce((n, r) => n + r.transferSize, 0) / 1024));

  try {
    await chrono("ouverture de l'application, ms", async () => {
      await page.goto(`${BASE}${APP}`);
      await bouton("Essayer sur un chapitre").waitFor();
    });
    mesures["poids de l'écran d'accès, Ko"] = await poids();
    await bouton("Essayer sur un chapitre").click();
    await page.getByLabel("Nom").fill("Mesure");
    await page.getByLabel("Adresse e-mail").fill(`${crypto.randomUUID()}@exemple.fr`);
    await page.getByLabel("Mot de passe").fill("mot-de-passe-de-test");
    await bouton("Créer mon compte").click();
    await bouton("Créer un livre").click();
    await page.getByLabel("Titre provisoire").fill("Roman de mesure");
    await page.getByRole("radio", { name: /^Fiction/ }).check();
    await bouton("Créer le livre").click();
    await page.getByRole("heading", { name: "Plan" }).waitFor();

    await chrono("import et enregistrement, ms", async () => {
      await page.locator("input[type=file]").setInputFiles(roman);
      await page.getByRole("link", { name: "Chapitre 20" }).waitFor();
      await page.locator(".sauvegarde.enregistre").waitFor();
    });
    await page.getByRole("link", { name: "Chapitre 20" }).click();
    await page.locator(".manuscrit p").nth(49).waitFor();
    await chrono("réouverture du livre sur un chapitre, ms", async () => {
      await page.reload();
      await page.locator(".manuscrit p").nth(49).waitFor();
    });
    mesures["poids du livre ouvert, Ko"] = await poids();

    await page.evaluate(() => {
      window.longues = [];
      window.touches = [];
      new PerformanceObserver((l) => l.getEntries().forEach((e) => window.longues.push(Math.round(e.duration)))).observe({ entryTypes: ["longtask"] });
      new PerformanceObserver((l) => l.getEntries().forEach((e) => e.name === "keydown" && window.touches.push(Math.round(e.duration))))
        .observe({ type: "event", durationThreshold: 16, buffered: false });
    });
    await page.locator(".manuscrit p").nth(10).click();
    await page.keyboard.type("Une phrase tapée au milieu du roman, assez longue pour compter. ", { delay: 40 });
    await page.keyboard.press("Enter");
    await page.keyboard.type("Puis un nouveau paragraphe.", { delay: 40 });
    await page.waitForTimeout(4500);
    await page.locator(".sauvegarde.enregistre").waitFor();
    const { longues, touches } = await page.evaluate(() => ({ longues: window.longues, touches: window.touches }));
    mesures["frappe : tâches de plus de 50 ms"] = longues.length;
    mesures["frappe : plus longue tâche, ms"] = Math.max(0, ...longues);
    mesures["frappe : touche la plus lente, ms"] = Math.max(0, ...touches);

    await chrono("passage au plan, ms", async () => {
      await page.getByRole("link", { name: "Plan", exact: true }).click();
      await page.getByRole("link", { name: "Chapitre 20" }).waitFor();
    });
    await chrono("changement de chapitre, ms", async () => {
      await page.getByRole("link", { name: "Chapitre 1", exact: true }).click();
      await page.locator(".manuscrit p").nth(49).waitFor();
    });
    if (erreurs.length) throw new Error(`Erreurs du navigateur : ${erreurs.join(" | ")}`);
    console.log(JSON.stringify({ application: APP, ...mesures }, null, 1));
  } catch (e) {
    console.error(e);
    process.exitCode = 1;
  } finally {
    await navigateur.close();
  }
})();
