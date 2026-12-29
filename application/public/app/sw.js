// Service worker de BookAlvo, écrit par appli/assembler.py : l'application s'ouvre sans réseau après une première visite.
// Il ne garde que les fichiers de l'application. Les livres, le compte et l'IA passent toujours par le réseau.
const VERSION = "5f3dd25efa";
const BASE = "/app/";
const CACHE = `bookalvo-${VERSION}`;
const FICHIERS = ["v/5f3dd25efa/appli/api.js", "v/5f3dd25efa/appli/app.js", "v/5f3dd25efa/appli/bibliotheques/docx.js", "v/5f3dd25efa/appli/bibliotheques/lamejs.js", "v/5f3dd25efa/appli/bibliotheques/mammoth.js", "v/5f3dd25efa/appli/bibliotheques/pdf.js", "v/5f3dd25efa/appli/bibliotheques/pdf.worker.js", "v/5f3dd25efa/appli/bibliotheques/tiptap.js", "v/5f3dd25efa/appli/ecrans/acces.js", "v/5f3dd25efa/appli/ecrans/affirmation.js", "v/5f3dd25efa/appli/ecrans/assistance.js", "v/5f3dd25efa/appli/ecrans/audio.js", "v/5f3dd25efa/appli/ecrans/bibliotheque.js", "v/5f3dd25efa/appli/ecrans/bloc-notes.js", "v/5f3dd25efa/appli/ecrans/champs-fait.js", "v/5f3dd25efa/appli/ecrans/changement.js", "v/5f3dd25efa/appli/ecrans/compte.js", "v/5f3dd25efa/appli/ecrans/correcteur.js", "v/5f3dd25efa/appli/ecrans/ecrire.js", "v/5f3dd25efa/appli/ecrans/intensite.js", "v/5f3dd25efa/appli/ecrans/interactions.js", "v/5f3dd25efa/appli/ecrans/livre.js", "v/5f3dd25efa/appli/ecrans/personnages.js", "v/5f3dd25efa/appli/ecrans/plan-detaille.js", "v/5f3dd25efa/appli/ecrans/plan.js", "v/5f3dd25efa/appli/ecrans/references.js", "v/5f3dd25efa/appli/ecrans/reglages.js", "v/5f3dd25efa/appli/ecrans/resultat-ia.js", "v/5f3dd25efa/appli/ecrans/roue.js", "v/5f3dd25efa/appli/ecrans/soulignement.js", "v/5f3dd25efa/appli/ecrans/verifier.js", "v/5f3dd25efa/appli/ecrans/voix.js", "v/5f3dd25efa/appli/editeur/editeur.js", "v/5f3dd25efa/appli/editeur/reconcilier.js", "v/5f3dd25efa/appli/editeur/schema.js", "v/5f3dd25efa/appli/livre/brouillon.js", "v/5f3dd25efa/appli/livre/copies.js", "v/5f3dd25efa/appli/livre/correcteur.js", "v/5f3dd25efa/appli/livre/enneagramme.js", "v/5f3dd25efa/appli/livre/epub.js", "v/5f3dd25efa/appli/livre/etat.js", "v/5f3dd25efa/appli/livre/exporter.js", "v/5f3dd25efa/appli/livre/generation.js", "v/5f3dd25efa/appli/livre/images.js", "v/5f3dd25efa/appli/livre/importer.js", "v/5f3dd25efa/appli/livre/intensite.js", "v/5f3dd25efa/appli/livre/interactions.js", "v/5f3dd25efa/appli/livre/isbn.js", "v/5f3dd25efa/appli/livre/livre.js", "v/5f3dd25efa/appli/livre/recherche.js", "v/5f3dd25efa/appli/livre/sections.js", "v/5f3dd25efa/appli/noyau/dom.js", "v/5f3dd25efa/appli/noyau/installation.js", "v/5f3dd25efa/appli/noyau/routeur.js", "v/5f3dd25efa/appli/noyau/theme.js", "v/5f3dd25efa/appli/styles.css", "v/5f3dd25efa/appli/voix/moteur.js", "v/5f3dd25efa/appli/voix/ouvrier.js", "v/5f3dd25efa/charte/bookalvo.css", "v/5f3dd25efa/charte/icone.svg", "v/5f3dd25efa/charte/inverse.svg", "v/5f3dd25efa/charte/logo.svg", "v/5f3dd25efa/src/documentaire/citation.js", "v/5f3dd25efa/src/documentaire/mode.js", "v/5f3dd25efa/src/fiction/mode.js", "v/5f3dd25efa/src/index.js", "v/5f3dd25efa/src/moteur/erreur.js", "v/5f3dd25efa/src/moteur/moteur.js", "v/5f3dd25efa/src/moteur/texte.js", "icones/icone-180.png", "icones/icone-192.png", "icones/icone-512.png", "icones/icone-masquable-512.png"];

self.addEventListener("install", (evenement) => evenement.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  // La page d'entrée gardée doit désigner cette version : pendant une mise en ligne, mieux vaut échouer et réessayer plus tard.
  const entree = await fetch(BASE, { cache: "reload", credentials: "same-origin" });
  const page = entree.ok ? await entree.clone().text() : "";
  if (!page.includes(`v/${VERSION}/`)) throw new Error("La page d'entrée n'est pas encore à cette version.");
  await cache.put(BASE, entree);
  await cache.addAll(FICHIERS.map((f) => new Request(BASE + f, { cache: "reload" })));
  await self.skipWaiting();
})()));

self.addEventListener("activate", (evenement) => evenement.waitUntil((async () => {
  for (const nom of await caches.keys()) if (nom.startsWith("bookalvo-") && nom !== CACHE) await caches.delete(nom);
  await self.clients.claim();
})()));

self.addEventListener("fetch", (evenement) => {
  const requete = evenement.request;
  if (requete.method !== "GET") return;
  const adresse = new URL(requete.url);
  if (adresse.origin !== self.location.origin || !adresse.pathname.startsWith(BASE)) return;
  // Une page : le réseau d'abord, pour recevoir les mises à jour ; sans réponse en cinq secondes, la page gardée.
  if (requete.mode === "navigate") {
    evenement.respondWith((async () => {
      const gardee = await caches.match(BASE, { cacheName: CACHE });
      if (!gardee) return fetch(requete);
      try {
        return await Promise.race([fetch(requete), new Promise((_, refus) => setTimeout(() => refus(new Error("délai")), 5000))]);
      } catch {
        return gardee;
      }
    })());
    return;
  }
  // Un fichier de l'application : son adresse change avec son contenu, la copie gardée est donc toujours bonne.
  if (adresse.pathname.startsWith(`${BASE}v/`) || adresse.pathname.startsWith(`${BASE}icones/`)) {
    evenement.respondWith(caches.match(requete).then((garde) => garde ?? fetch(requete)));
  }
});
