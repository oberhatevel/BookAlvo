// Nouvelle application sans compilation, écran par écran. Le parcours complet (interface.e2e.cjs) la reprendra une fois tous les écrans réécrits.
// Lancer le serveur après « npm run appli », puis : npm run test:appli
const { chromium } = require("playwright");
const assert = require("node:assert/strict");

const BASE = process.env.BOOKALVO_URL ?? "http://127.0.0.1:8000";
const APP = `${BASE}${process.env.BOOKALVO_APP ?? "/app2/"}`;

(async () => {
  const navigateur = await chromium.launch();
  const page = await (await navigateur.newContext({ viewport: { width: 1280, height: 900 }, locale: "fr-FR" })).newPage();
  page.setDefaultTimeout(8000);
  /** @type {string[]} */
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  page.on("console", (m) => m.type() === "error" && !/status of (401|422)/.test(m.text()) && erreurs.push(m.text()));
  const bouton = (/** @type {string} */ nom, /** @type {import("playwright").Page | import("playwright").Locator} */ racine = page) => racine.getByRole("button", { name: nom, exact: true });
  const adresse = `essai-${Date.now()}@exemple.test`;
  const secret = "un mot de passe long";

  try {
    // --- Accès ---
    await page.goto(APP);
    await bouton("Essayer sur un chapitre").click();
    await page.getByRole("heading", { name: "Créer un compte" }).waitFor();
    await bouton("J'ai déjà un compte").click();
    await page.getByLabel("Adresse e-mail").fill(adresse);
    await page.getByLabel("Mot de passe").fill(secret);
    await page.keyboard.press("Enter");
    await page.getByRole("alert").waitFor();
    assert.equal(await page.getByLabel("Adresse e-mail").inputValue(), adresse, "la saisie survit à un refus");
    await bouton("Mot de passe oublié").click();
    await bouton("Annuler").click();
    await bouton("Créer un compte").click();
    await page.getByLabel("Nom").fill("Camille Essai");
    await page.getByLabel("Adresse e-mail").fill(adresse);
    await page.getByLabel("Mot de passe").fill(secret);
    await bouton("Créer mon compte").click();
    await page.getByRole("heading", { name: "Vos livres" }).waitFor();
    console.log("- accès : refus affiché sur place, inscription, entrée dans l'application");

    // --- Liste des livres ---
    await page.getByText("Aucun livre pour l'instant").waitFor();
    await bouton("Créer un livre").click();
    const dialogue = page.getByRole("dialog");
    await page.keyboard.press("Escape");
    await dialogue.waitFor({ state: "detached" });
    assert.equal(await page.evaluate(() => document.activeElement?.textContent), "Créer un livre", "Échap rend le focus");
    for (const [titre, type] of [["Guide du télétravail", "Documentaire"], ["Le Chant des marées", "Fiction"]]) {
      await bouton("Créer un livre").click();
      await page.getByLabel("Titre provisoire").fill(titre);
      await page.getByRole("radio", { name: new RegExp(`^${type}`) }).check();
      await bouton("Créer le livre").click();
      await page.waitForURL(/\/livre\/[0-9a-f-]+\/plan$/);
      // L'écran du livre n'est pas encore réécrit : retour à la liste.
      await page.goto(APP);
      await page.getByRole("link", { name: titre }).waitFor();
    }
    assert.equal(await page.locator(".livres > li").count(), 2);
    assert.equal(await page.getByRole("link", { name: "Reprendre" }).count(), 1);
    const guide = page.locator(".livres > li", { hasText: "Guide du télétravail" });
    assert.match(await guide.innerText(), /Documentaire · Modifié le \d+ \S+ \d{4} · Plan en préparation/);
    await bouton("Archiver", guide).click();
    await bouton("Voir 1 livre archivé").click();
    await page.getByRole("heading", { name: "Livres archivés" }).waitFor();
    await bouton("Remettre").click();
    await page.getByText("Aucun livre archivé.").waitFor();
    await bouton("Revenir aux livres").click();
    await bouton("Supprimer", page.locator(".livres > li", { hasText: "Le Chant des marées" })).click();
    await bouton("Supprimer définitivement").click();
    await dialogue.waitFor({ state: "detached" });
    assert.equal(await page.locator(".livres > li").count(), 1);
    console.log("- livres : création, archivage, suppression confirmée");

    // --- Compte, navigation, session ---
    await page.getByRole("link", { name: "Camille Essai" }).click();
    await page.getByRole("heading", { name: "Votre compte" }).waitFor();
    assert.match(await page.locator("main").innerText(), new RegExp(`Camille Essai, ${adresse}`));
    await page.goBack();
    await page.getByRole("heading", { name: "Vos livres" }).waitFor();
    await page.goForward();
    await page.reload();
    await page.getByRole("heading", { name: "Votre compte" }).waitFor();
    await bouton("Se déconnecter").click();
    await bouton("Essayer sur un chapitre").waitFor();
    await bouton("Se connecter").click();
    await page.getByLabel("Adresse e-mail").fill(adresse);
    await page.getByLabel("Mot de passe").fill(secret);
    await bouton("Se connecter").click();
    await page.getByRole("link", { name: "Camille Essai" }).click();
    await page.getByText("Supprimer le compte").click();
    await page.getByLabel("Mot de passe").fill(secret);
    await bouton("Supprimer mon compte").click();
    await bouton("Essayer sur un chapitre").waitFor();
    console.log("- compte : retour arrière, rechargement, déconnexion, suppression");

    // --- Largeurs d'écran ---
    for (const largeur of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width: largeur, height: 800 });
      await page.goto(APP);
      await bouton("Essayer sur un chapitre").waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, `débordement à ${largeur} px`);
    }
    assert.deepEqual(erreurs, []);
    console.log("Nouvelle application : écrans réécrits validés.");
  } finally {
    await navigateur.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
