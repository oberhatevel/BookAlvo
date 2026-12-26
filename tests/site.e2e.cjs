// Parcours du site public dans un vrai navigateur : pages, outils, largeurs d'écran, clavier.
// Lancer le serveur (php artisan serve) après « python3 site/generer.py », puis : npm run test:site
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { mkdirSync } = require("node:fs");

const BASE = process.env.BOOKALVO_URL ?? "http://127.0.0.1:8000";
const CAPTURES = process.env.CAPTURES;
const OUTILS = "/outils-gratuits/";
const PAGES = ["/", OUTILS, `${OUTILS}verificateur-de-citations/`, `${OUTILS}calculateur-pages-livre/`, `${OUTILS}compteur-de-mots/`,
  `${OUTILS}generateur-plan-de-livre/`, `${OUTILS}generateur-bibliographie/`, `${OUTILS}calculateur-dos-couverture/`,
  `${OUTILS}verificateur-isbn-code-barres/`, `${OUTILS}analyseur-de-style/`, `${OUTILS}detecteur-style-artificiel/`, `${OUTILS}fiche-personnage/`];

(async () => {
  const navigateur = await chromium.launch();
  const contexte = await navigateur.newContext({ viewport: { width: 1280, height: 900 }, permissions: ["clipboard-read", "clipboard-write"] });
  const page = await contexte.newPage();
  page.setDefaultTimeout(8000);
  /** @type {string[]} */
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(`${page.url()} : ${e.message}`));
  page.on("console", (m) => m.type() === "error" && !/introuvable|\/app\//.test(page.url()) && erreurs.push(`${page.url()} : ${m.text()}`));
  page.on("response", (r) => r.status() >= 400 && !/introuvable|\/api\//.test(r.url()) && erreurs.push(`${r.status()} ${r.url()}`));
  const texte = (/** @type {string} */ id) => page.locator(`#${id}`).innerText();
  const capture = async (/** @type {string} */ nom) => {
    if (!CAPTURES) return;
    mkdirSync(CAPTURES, { recursive: true });
    await page.screenshot({ path: `${CAPTURES}/${nom}.png`, fullPage: true });
  };

  try {
    // --- Chaque page : un titre, une description, pas de débordement ni de petite cible ---
    for (const adresse of PAGES) {
      for (const largeur of [320, 390, 768, 1024, 1440]) {
        await page.setViewportSize({ width: largeur, height: 900 });
        await page.goto(BASE + adresse);
        const mesure = await page.evaluate(() => ({
          deborde: document.documentElement.scrollWidth > window.innerWidth,
          petites: [...document.querySelectorAll("a, button, input, select, textarea")]
            .filter((e) => {
              if (!(e instanceof HTMLElement) || !e.offsetParent || e.closest(".texte, .evitement, .carte, .faq p")) return false;
              const r = e.getBoundingClientRect();
              return r.height < 44 || r.width < 44;
            })
            .map((e) => `${e.tagName} « ${(e.textContent ?? "").trim().slice(0, 30)} »`),
          h1: document.querySelectorAll("h1").length,
          description: document.querySelector('meta[name="description"]')?.getAttribute("content") ?? "",
          canonique: document.querySelector('link[rel="canonical"]')?.getAttribute("href") ?? "",
        }));
        assert.equal(mesure.deborde, false, `${adresse} déborde à ${largeur} px`);
        assert.deepEqual(mesure.petites, [], `${adresse} à ${largeur} px : cibles de moins de 44 px`);
        assert.equal(mesure.h1, 1, adresse);
        assert.ok(mesure.description.length >= 70, adresse);
        assert.ok(mesure.canonique.endsWith(adresse), adresse);
        if (largeur === 390 || largeur === 1440) await capture(`${adresse.replace(/\W+/g, "-") || "-"}${largeur}`);
      }
    }
    console.log(`- ${PAGES.length} pages, de 320 à 1440 px : ni débordement ni petite cible`);
    await page.setViewportSize({ width: 1280, height: 900 });

    // --- Accueil : deux parcours, puis l'application ---
    await page.goto(BASE);
    const visible = (/** @type {string} */ t) => page.getByText(t, { exact: true }).first().isVisible();
    assert.equal(await visible("Enquête 2025.pdf · page 4"), true, "la démonstration montre le livre professionnel par défaut");
    assert.equal(await visible("Affirmation partiellement étayée") || await page.getByText("Affirmation partiellement étayée").isVisible(), true);
    assert.equal(await page.getByText("Incohérence narrative potentielle").isVisible(), false, "sans choix, la démonstration documentaire est affichée");
    await page.getByRole("button", { name: "Roman et fiction" }).first().click();
    assert.equal(await page.getByText("Léa Morel · 32 ans à cette date").isVisible(), true);
    assert.equal(await page.getByText("Enquête 2025.pdf · page 4").isVisible(), false);
    assert.equal(await page.getByText("Affirmation partiellement étayée").isVisible(), false, "la page s'adapte au roman");
    assert.equal(await page.getByRole("heading", { name: "Donnez vie à votre histoire" }).isVisible(), true);
    assert.equal(await page.getByText("Comment les sources sont-elles vérifiées ?").isVisible(), false);
    assert.equal(await page.getByText("Mon style sera-t-il uniformisé ?").isVisible(), true);
    await page.reload();
    assert.equal(await page.getByText("Léa Morel · 32 ans à cette date").isVisible(), true, "le choix est retenu");
    await page.getByRole("button", { name: "Tout afficher" }).click();
    assert.equal(await page.getByText("Affirmation partiellement étayée").isVisible(), true);
    await page.locator(".parcours-carte[data-carte=pro]").click({ position: { x: 60, y: 60 } }); // un clic n'importe où sur la carte la choisit
    assert.equal(await page.getByRole("heading", { name: "Transformez votre expertise en livre", exact: true }).isVisible(), true);
    await page.getByText("BookAlvo écrit-il le livre à ma place ?").click();
    await page.getByText("Vous pouvez écrire sans aucune IA.").waitFor();
    await page.getByRole("link", { name: "Commencer mon roman" }).first().click();
    await page.getByRole("button", { name: "Essayer sur un chapitre" }).waitFor();
    assert.ok(new URL(page.url()).pathname.startsWith("/app"));
    assert.equal(await page.evaluate(() => localStorage.getItem("bookalvo.parcours")), "fiction");
    await page.evaluate(() => localStorage.clear());
    console.log("- accueil : démonstration à onglets, page adaptée au parcours, choix retenu jusqu'à l'application");

    await page.goto(`${BASE}/`);
    for (const [mode, titre, photo] of [["pro", "Retrouvez l’origine de chaque affirmation", "04-sources"], ["fiction", "Gardez le fil de votre récit", "05-bureau"]]) {
      await page.locator(`.demo-choix [data-choisir=${mode}]`).click();
      assert.equal(await page.locator(".demo-mode:visible").count(), 1, "une seule démonstration à la fois");
      assert.equal(await page.locator(".demo-mode:visible h3").textContent(), titre);
      assert.match(await page.locator(".demo-mode:visible img").getAttribute("src"), new RegExp(photo));
    }
    await page.getByRole("button", { name: "Tout afficher" }).click();
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 500) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 50)); }
    });
    await page.waitForLoadState("networkidle");
    const photos = await page.evaluate(() => [...document.querySelectorAll("img.photo")].filter((i) => i.offsetParent).map((i) => ({ src: i.currentSrc, charge: i.naturalWidth > 0, alt: i.alt })));
    assert.equal(photos.length, 7, "sept photos visibles : une seule des deux démonstrations");
    assert.deepEqual(photos.filter((p) => !p.charge), [], "aucune image cassée");
    assert.ok(photos.every((p) => p.src.endsWith(".webp")));
    assert.equal(await page.locator(".bandeau a.ba-btn:visible").getAttribute("href"), "/app/");
    // Toute la page suit le choix : haut de page, étapes, exemples, tarifs et boutons.
    const ordre = await page.evaluate(() => [...document.querySelectorAll("main > *")].slice(0, 3).map((e) => e.id || e.className));
    assert.deepEqual(ordre.slice(1), ["parcours", "demonstration"], "la question et les photos précèdent la démonstration");
    for (const [mode, bouton, exemple] of [["pro", "Créer mon livre professionnel", "06-guides"], ["fiction", "Commencer mon roman", "07-romans"]]) {
      await page.locator(`.parcours [data-choisir=${mode}]`).click();
      const etat = await page.evaluate(() => {
        const visible = (e) => !!e.offsetParent;
        const choix = document.documentElement.dataset.parcours;
        return {
          etrangers: [...document.querySelectorAll("main [data-pour]")].filter(visible).filter((e) => !e.dataset.pour.split(" ").includes(choix)).length,
          boutons: [...new Set([...document.querySelectorAll("a.ba-btn[data-pour]")].filter(visible).map((e) => e.textContent.trim()))],
          exemples: [...document.querySelectorAll(".collections img")].filter(visible).map((i) => i.getAttribute("src")),
        };
      });
      assert.equal(etat.etrangers, 0, `aucun texte de l'autre parcours en mode ${mode}`);
      assert.deepEqual(etat.boutons, [bouton]);
      assert.equal(etat.exemples.length, 1);
      assert.match(etat.exemples[0], new RegExp(exemple));
    }
    await page.evaluate(() => localStorage.clear());
    console.log("- accueil : photos chargées, démonstration illustrée selon le mode, page entière adaptée au choix");

    // --- Vérificateur de citations ---
    await page.goto(`${BASE}${OUTILS}verificateur-de-citations/`);
    await page.getByRole("button", { name: "Essayer avec un exemple" }).click();
    assert.match(await texte("bilan"), /^1 citation sur 2 retrouvée/);
    assert.match(await texte("resultats"), /Trouvée mot pour mot[\s\S]*Introuvable/);
    assert.equal(await page.locator("#resultats mark").innerText(), "62 % des répondants déclarent lire au moins un livre par mois");
    await page.getByLabel("Votre texte ou vos citations").fill("1 200 adultes\n200 adultes\n62% des répondants");
    assert.match(await texte("bilan"), /^2 citations sur 3 retrouvées/);
    await capture("outil-citations");
    console.log("- vérificateur : citation exacte trouvée, chiffre tronqué et citation déformée refusés");

    // --- Calculateur de pages ---
    await page.goto(`${BASE}${OUTILS}calculateur-pages-livre/`);
    assert.match(await texte("resultat-pages"), /^Environ \d{3} pages$/);
    const avant = await texte("resultat-pages");
    await page.getByLabel("Nombre de mots").fill("120 000");
    assert.notEqual(await texte("resultat-pages"), avant);
    await page.getByLabel("Format").selectOption("poche");
    const poche = Number((await texte("resultat-pages")).replace(/\D/g, ""));
    assert.ok(poche > 400 && poche % 2 === 0, String(poche));
    assert.match(await texte("resultat-dos"), /^\d+(,\d)? mm$/);
    await page.getByLabel("Nombre de mots").fill("");
    assert.equal(await texte("resultat-pages"), "Indiquez un nombre de mots");
    console.log("- calculateur : pages et dos recalculés à chaque changement");

    // --- Compteur de mots ---
    await page.goto(`${BASE}${OUTILS}compteur-de-mots/`);
    await page.getByLabel("Votre texte").fill("L'auteur écrit. L'auteur relit.\n\nPuis il publie son livre.");
    assert.equal(await texte("mots"), "9");
    assert.equal(await texte("phrases"), "3");
    assert.equal(await texte("paragraphes"), "2");
    assert.match(await texte("repetitions"), /auteur · 2/);
    await page.getByRole("button", { name: "Effacer le texte" }).click();
    assert.equal(await texte("mots"), "0");
    console.log("- compteur : mots, phrases, paragraphes et répétitions");

    // --- Dos et couverture à plat ---
    await page.goto(`${BASE}${OUTILS}calculateur-dos-couverture/`);
    assert.equal(await texte("resultat-dos"), "Dos de 12,6 mm");
    assert.equal(await texte("resultat-plat"), "314,6 × 216 mm");
    assert.match(await texte("resultat-pixels"), /^3\s716 × 2\s551 px$/);
    assert.equal(await page.locator("#schema svg rect").count(), 4);
    await page.getByLabel("Nombre de pages").fill("80");
    assert.equal(await texte("resultat-dos"), "Dos de 4,6 mm");
    assert.match(await texte("resultat-titre"), /Sous 8 mm/);
    await page.getByLabel("Fonds perdus").selectOption("5");
    assert.equal(await texte("resultat-plat"), "310,6 × 220 mm");
    await page.getByLabel("Nombre de pages").fill("");
    assert.equal(await texte("resultat-dos"), "Indiquez un nombre de pages");
    console.log("- couverture à plat : dos, cotes, pixels et schéma");

    // --- ISBN et code-barres ---
    await page.goto(`${BASE}${OUTILS}verificateur-isbn-code-barres/`);
    assert.equal(await page.locator("#code").isVisible(), false);
    await page.getByRole("textbox", { name: "ISBN" }).fill("978-2-07-036822-9");
    assert.match(await texte("etat"), /ISBN incohérent/);
    assert.match(await texte("message"), /devrait être 8/);
    assert.equal(await page.locator("#actions").isVisible(), false);
    await page.getByRole("textbox", { name: "ISBN" }).fill("978-2-07-036822-8");
    assert.match(await texte("etat"), /ISBN valide/);
    assert.equal(await page.locator("#code svg rect").count() > 30, true);
    assert.match(await page.locator("#code svg").innerHTML(), /ISBN 978-2-07-036822-8/);
    const [barres] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Télécharger le code-barres (SVG)" }).click()]);
    assert.equal(barres.suggestedFilename(), "code-barres-9782070368228.svg");
    await page.getByRole("textbox", { name: "ISBN" }).fill("2-07-036822-X");
    assert.match(await texte("message"), /978-2070368228/);
    await page.getByRole("button", { name: "Copier l’ISBN" }).click();
    await page.getByText("ISBN copié.").waitFor();
    console.log("- ISBN : clé fausse signalée, code-barres dessiné et téléchargé, ancien ISBN converti");

    // --- Analyseur de style ---
    await page.goto(`${BASE}${OUTILS}analyseur-de-style/`);
    assert.equal(await page.locator("#resultats").isVisible(), false);
    await page.getByRole("button", { name: "Essayer avec un exemple" }).click();
    assert.equal(await page.locator("#jauges meter").count(), 6);
    assert.match(await texte("style"), /^Style médian : \p{L}+\./u);
    assert.match(await texte("regularite"), /^Style /);
    const place = await page.locator("#point").evaluate((e) => [e.style.left, e.style.top]);
    assert.ok(place.every((v) => /%$/.test(v)), String(place));
    await page.getByLabel("Votre texte").fill("Il courut, sauta le mur, frappa à la porte et cria. Elle ouvrit. Il bondit dans le couloir et claqua la porte.");
    const action = Number(await page.locator("#jauge-action").getAttribute("value"));
    const description = Number(await page.locator("#jauge-description").getAttribute("value"));
    assert.ok(action > description + 2, `${action} / ${description}`);
    await page.getByRole("button", { name: "Effacer le texte" }).click();
    assert.equal(await page.locator("#resultats").isVisible(), false);
    console.log("- analyseur de style : six jauges, roue Alvo, régularité");

    // --- Naturel du style ---
    await page.goto(`${BASE}${OUTILS}detecteur-style-artificiel/`);
    await page.getByLabel("Votre texte").fill("Trop court.");
    assert.equal(await page.locator("#resultats").isVisible(), false);
    const convenu = "Il est important de noter que ce lieu est un mélange de calme, de beauté et de sérénité. Il convient de souligner que le jardin témoigne de soin, de patience et de passion. En somme, il est essentiel de comprendre que la maison est à la fois simple, élégante et chaleureuse.";
    const vivant = "Marthe avait vendu la Renault en 1987, un mardi. Depuis ? Elle prenait le car de 7 h 12 pour Guéret, celui qui sentait le chien mouillé, et elle comptait les poteaux jusqu'au pont parce que son frère Lucien, autrefois, pariait toujours sur quarante-trois. Il perdait.";
    await page.getByLabel("Votre texte").fill(convenu);
    const bas = Number(await page.locator("#jauge").getAttribute("value"));
    assert.equal(await page.locator("#passages li").count(), 1);
    await page.getByLabel("Votre texte").fill(vivant);
    const haut = Number(await page.locator("#jauge").getAttribute("value"));
    assert.ok(bas <= 30 && haut >= 70, `${bas} / ${haut}`);
    assert.equal(await page.locator("#passages li").count(), 0);
    await page.getByLabel("Votre texte").fill(`${vivant}\n\n— Tu viens ?\n— Non.`);
    assert.match(await texte("lecture"), /1 autre, trop court ou en dialogue, n.est pas jugé/);
    console.log("- naturel du style : texte convenu signalé, texte vivant non, dialogues écartés");

    // --- Fiche de personnage ---
    await page.goto(`${BASE}${OUTILS}fiche-personnage/`);
    assert.equal(await texte("avancement"), "0 rubrique sur 8");
    await page.getByLabel("Prénom").fill("Léa");
    await page.getByLabel("Nom", { exact: true }).fill("Morel");
    await page.getByLabel("Âge").fill("32 ans");
    await page.getByLabel("Personnalité (ennéagramme)").selectOption("4");
    assert.equal(await texte("avancement"), "3 rubriques sur 8");
    assert.match(await texte("fiche"), /Léa Morel[\s\S]*32 ans[\s\S]*Type 4 · Le romantique[\s\S]*Sous stress[\s\S]*Quand il va bien/);
    await page.getByRole("button", { name: "Copier la fiche" }).click();
    await page.getByText("Fiche copiée.").waitFor();
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /^Léa Morel\n=+\nÂge : 32 ans\nPersonnalité : type 4, le romantique\./);
    await page.reload();
    assert.equal(await page.getByLabel("Prénom").inputValue(), "Léa");
    const [ficheTxt] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Télécharger en .txt" }).click()]);
    assert.equal(ficheTxt.suggestedFilename(), "fiche-lea.txt");
    await page.getByRole("button", { name: "Nouvelle fiche" }).click();
    assert.equal(await texte("avancement"), "0 rubrique sur 8");
    console.log("- fiche de personnage : ennéagramme, copie, conservation sur l'appareil");

    // --- Générateur de plan ---
    await page.goto(`${BASE}${OUTILS}generateur-plan-de-livre/`);
    assert.equal(await page.locator("#plan > li").count(), 8);
    await page.getByLabel("Chapitres centraux").fill("6");
    assert.equal(await page.locator("#plan > li").count(), 10);
    await page.getByLabel("Modèle").selectOption("heros");
    assert.equal(await page.locator("#plan > li").count(), 12);
    assert.equal(await page.locator("#champ-repetitions").isVisible(), false);
    await page.getByLabel("Titre provisoire").fill("Le Chant des marées");
    await page.getByRole("button", { name: "Copier le plan" }).click();
    await page.getByText("Plan copié.").waitFor();
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /^Le Chant des marées\n12 chapitres/);
    const [fichier] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Télécharger en .txt" }).click()]);
    assert.equal(fichier.suggestedFilename(), "plan-de-livre.txt");
    console.log("- plan : modèles, nombre de chapitres, copie et téléchargement");

    // --- Bibliographie ---
    await page.goto(`${BASE}${OUTILS}generateur-bibliographie/`);
    assert.equal(await page.getByRole("button", { name: "Ajouter à la liste" }).isDisabled(), true);
    assert.equal(await page.getByLabel("Volume").isVisible(), false);
    await page.getByLabel("Auteurs").fill("Zola, Émile");
    await page.getByLabel("Titre", { exact: true }).fill("Germinal");
    await page.getByLabel("Lieu d’édition").fill("Paris");
    await page.getByLabel("Éditeur").fill("Charpentier");
    await page.getByLabel("Année").fill("1885");
    assert.equal(await texte("apercu"), "ZOLA, Émile. Germinal. Paris\u00A0: Charpentier, 1885.");
    assert.equal(await page.locator("#apercu i").innerText(), "Germinal");
    await page.getByRole("button", { name: "Ajouter à la liste" }).click();
    await page.getByLabel("Type de document").selectOption("article");
    assert.equal(await page.getByLabel("Volume").isVisible(), true);
    assert.equal(await page.getByLabel("Éditeur").isVisible(), false);
    await page.getByLabel("Auteurs").fill("Petit, Anne");
    await page.getByLabel("Titre", { exact: true }).fill("Lire à l'écran");
    await page.getByLabel("Titre de la revue").fill("Revue du livre");
    await page.getByLabel("Année").fill("2023");
    await page.keyboard.press("Enter");
    assert.equal(await page.locator("#liste > li").count(), 2);
    assert.match(await page.locator("#liste > li").first().innerText(), /^PETIT, Anne/);
    await page.getByLabel("Présentation").selectOption("apa");
    assert.match(await page.locator("#liste > li").last().innerText(), /^Zola, É\. \(1885\)\. Germinal\. Charpentier\./);
    await page.getByRole("button", { name: "Copier la liste" }).click();
    await page.getByText("Liste copiée").waitFor();
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /^Petit, A\. \(2023\)[^\n]*\nZola, É\. \(1885\)\. Germinal\./);
    await page.getByRole("button", { name: "Retirer « Germinal »" }).click();
    assert.equal(await page.locator("#liste > li").count(), 1);
    await page.getByLabel("Présentation").selectOption("note");
    assert.equal(await page.getByLabel("Page citée").isVisible(), true);
    await page.getByLabel("Type de document").selectOption("web");
    assert.equal(await page.getByLabel("Page citée").isVisible(), false);
    assert.equal(await page.getByLabel("Nom du site").isVisible(), true);
    await capture("outil-bibliographie");
    console.log("- bibliographie : aperçu, liste triée, changement de style, copie, retrait");

    // --- Adresse inconnue et clavier ---
    const reponse = await page.goto(`${BASE}/page-introuvable-de-test`);
    assert.equal(reponse?.status(), 404);
    await page.getByRole("heading", { name: "Page introuvable" }).waitFor();
    await page.goto(BASE);
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement?.textContent), "Aller au contenu");
    console.log("- adresse inconnue : page 404 ; lien d'évitement au clavier");

    assert.deepEqual(erreurs, []);
    console.log("Parcours du site public réussi.");
  } finally {
    await navigateur.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
