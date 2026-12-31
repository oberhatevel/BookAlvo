// Service worker de BookAlvo, écrit par appli/assembler.py : l'application s'ouvre sans réseau après une première visite.
// Il ne garde que les fichiers de l'application. Les livres, le compte et l'IA passent toujours par le réseau.
const VERSION = "d521ad7b3e";
const BASE = "/app/";
const CACHE = `bookalvo-${VERSION}`;
const FICHIERS = ["v/d521ad7b3e/appli/api.js", "v/d521ad7b3e/appli/app.js", "v/d521ad7b3e/appli/bibliotheques/docx.js", "v/d521ad7b3e/appli/bibliotheques/lamejs.js", "v/d521ad7b3e/appli/bibliotheques/mammoth.js", "v/d521ad7b3e/appli/bibliotheques/pdf.js", "v/d521ad7b3e/appli/bibliotheques/pdf.worker.js", "v/d521ad7b3e/appli/bibliotheques/tiptap.js", "v/d521ad7b3e/appli/ecrans/acces.js", "v/d521ad7b3e/appli/ecrans/affirmation.js", "v/d521ad7b3e/appli/ecrans/assistance.js", "v/d521ad7b3e/appli/ecrans/audio.js", "v/d521ad7b3e/appli/ecrans/bibliotheque.js", "v/d521ad7b3e/appli/ecrans/bloc-notes.js", "v/d521ad7b3e/appli/ecrans/champs-fait.js", "v/d521ad7b3e/appli/ecrans/changement.js", "v/d521ad7b3e/appli/ecrans/compte.js", "v/d521ad7b3e/appli/ecrans/correcteur.js", "v/d521ad7b3e/appli/ecrans/ecrire.js", "v/d521ad7b3e/appli/ecrans/intensite.js", "v/d521ad7b3e/appli/ecrans/interactions.js", "v/d521ad7b3e/appli/ecrans/livre.js", "v/d521ad7b3e/appli/ecrans/personnages.js", "v/d521ad7b3e/appli/ecrans/plan-detaille.js", "v/d521ad7b3e/appli/ecrans/plan.js", "v/d521ad7b3e/appli/ecrans/references.js", "v/d521ad7b3e/appli/ecrans/reglages.js", "v/d521ad7b3e/appli/ecrans/resultat-ia.js", "v/d521ad7b3e/appli/ecrans/roue.js", "v/d521ad7b3e/appli/ecrans/soulignement.js", "v/d521ad7b3e/appli/ecrans/verifier.js", "v/d521ad7b3e/appli/ecrans/voix.js", "v/d521ad7b3e/appli/editeur/editeur.js", "v/d521ad7b3e/appli/editeur/reconcilier.js", "v/d521ad7b3e/appli/editeur/schema.js", "v/d521ad7b3e/appli/livre/brouillon.js", "v/d521ad7b3e/appli/livre/copies.js", "v/d521ad7b3e/appli/livre/correcteur.js", "v/d521ad7b3e/appli/livre/enneagramme.js", "v/d521ad7b3e/appli/livre/epub.js", "v/d521ad7b3e/appli/livre/etat.js", "v/d521ad7b3e/appli/livre/exporter.js", "v/d521ad7b3e/appli/livre/generation.js", "v/d521ad7b3e/appli/livre/images.js", "v/d521ad7b3e/appli/livre/importer.js", "v/d521ad7b3e/appli/livre/intensite.js", "v/d521ad7b3e/appli/livre/interactions.js", "v/d521ad7b3e/appli/livre/isbn.js", "v/d521ad7b3e/appli/livre/livre.js", "v/d521ad7b3e/appli/livre/recherche.js", "v/d521ad7b3e/appli/livre/sections.js", "v/d521ad7b3e/appli/noyau/dom.js", "v/d521ad7b3e/appli/noyau/installation.js", "v/d521ad7b3e/appli/noyau/routeur.js", "v/d521ad7b3e/appli/noyau/theme.js", "v/d521ad7b3e/appli/styles.css", "v/d521ad7b3e/appli/voix/moteur.js", "v/d521ad7b3e/appli/voix/ouvrier.js", "v/d521ad7b3e/charte/bookalvo.css", "v/d521ad7b3e/charte/icone.svg", "v/d521ad7b3e/charte/inverse.svg", "v/d521ad7b3e/charte/logo.svg", "v/d521ad7b3e/src/documentaire/citation.js", "v/d521ad7b3e/src/documentaire/mode.js", "v/d521ad7b3e/src/fiction/mode.js", "v/d521ad7b3e/src/index.js", "v/d521ad7b3e/src/moteur/erreur.js", "v/d521ad7b3e/src/moteur/moteur.js", "v/d521ad7b3e/src/moteur/texte.js", "icones/icone-180.png", "icones/icone-192.png", "icones/icone-512.png", "icones/icone-masquable-512.png"];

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
