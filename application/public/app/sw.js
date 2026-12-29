// Service worker de BookAlvo, écrit par appli/assembler.py : l'application s'ouvre sans réseau après une première visite.
// Il ne garde que les fichiers de l'application. Les livres, le compte et l'IA passent toujours par le réseau.
const VERSION = "7a7dae75cd";
const BASE = "/app/";
const CACHE = `bookalvo-${VERSION}`;
const FICHIERS = ["v/7a7dae75cd/appli/api.js", "v/7a7dae75cd/appli/app.js", "v/7a7dae75cd/appli/bibliotheques/docx.js", "v/7a7dae75cd/appli/bibliotheques/lamejs.js", "v/7a7dae75cd/appli/bibliotheques/mammoth.js", "v/7a7dae75cd/appli/bibliotheques/pdf.js", "v/7a7dae75cd/appli/bibliotheques/pdf.worker.js", "v/7a7dae75cd/appli/bibliotheques/tiptap.js", "v/7a7dae75cd/appli/ecrans/acces.js", "v/7a7dae75cd/appli/ecrans/affirmation.js", "v/7a7dae75cd/appli/ecrans/assistance.js", "v/7a7dae75cd/appli/ecrans/audio.js", "v/7a7dae75cd/appli/ecrans/bibliotheque.js", "v/7a7dae75cd/appli/ecrans/bloc-notes.js", "v/7a7dae75cd/appli/ecrans/champs-fait.js", "v/7a7dae75cd/appli/ecrans/changement.js", "v/7a7dae75cd/appli/ecrans/compte.js", "v/7a7dae75cd/appli/ecrans/correcteur.js", "v/7a7dae75cd/appli/ecrans/ecrire.js", "v/7a7dae75cd/appli/ecrans/intensite.js", "v/7a7dae75cd/appli/ecrans/interactions.js", "v/7a7dae75cd/appli/ecrans/livre.js", "v/7a7dae75cd/appli/ecrans/personnages.js", "v/7a7dae75cd/appli/ecrans/plan-detaille.js", "v/7a7dae75cd/appli/ecrans/plan.js", "v/7a7dae75cd/appli/ecrans/references.js", "v/7a7dae75cd/appli/ecrans/reglages.js", "v/7a7dae75cd/appli/ecrans/resultat-ia.js", "v/7a7dae75cd/appli/ecrans/roue.js", "v/7a7dae75cd/appli/ecrans/soulignement.js", "v/7a7dae75cd/appli/ecrans/verifier.js", "v/7a7dae75cd/appli/ecrans/voix.js", "v/7a7dae75cd/appli/editeur/editeur.js", "v/7a7dae75cd/appli/editeur/reconcilier.js", "v/7a7dae75cd/appli/editeur/schema.js", "v/7a7dae75cd/appli/livre/brouillon.js", "v/7a7dae75cd/appli/livre/correcteur.js", "v/7a7dae75cd/appli/livre/enneagramme.js", "v/7a7dae75cd/appli/livre/epub.js", "v/7a7dae75cd/appli/livre/etat.js", "v/7a7dae75cd/appli/livre/exporter.js", "v/7a7dae75cd/appli/livre/generation.js", "v/7a7dae75cd/appli/livre/images.js", "v/7a7dae75cd/appli/livre/importer.js", "v/7a7dae75cd/appli/livre/intensite.js", "v/7a7dae75cd/appli/livre/interactions.js", "v/7a7dae75cd/appli/livre/isbn.js", "v/7a7dae75cd/appli/livre/livre.js", "v/7a7dae75cd/appli/livre/recherche.js", "v/7a7dae75cd/appli/livre/sections.js", "v/7a7dae75cd/appli/noyau/dom.js", "v/7a7dae75cd/appli/noyau/installation.js", "v/7a7dae75cd/appli/noyau/routeur.js", "v/7a7dae75cd/appli/noyau/theme.js", "v/7a7dae75cd/appli/styles.css", "v/7a7dae75cd/appli/voix/moteur.js", "v/7a7dae75cd/appli/voix/ouvrier.js", "v/7a7dae75cd/charte/bookalvo.css", "v/7a7dae75cd/charte/icone.svg", "v/7a7dae75cd/charte/inverse.svg", "v/7a7dae75cd/charte/logo.svg", "v/7a7dae75cd/src/documentaire/citation.js", "v/7a7dae75cd/src/documentaire/mode.js", "v/7a7dae75cd/src/fiction/mode.js", "v/7a7dae75cd/src/index.js", "v/7a7dae75cd/src/moteur/erreur.js", "v/7a7dae75cd/src/moteur/moteur.js", "v/7a7dae75cd/src/moteur/texte.js", "icones/icone-180.png", "icones/icone-192.png", "icones/icone-512.png", "icones/icone-masquable-512.png"];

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
