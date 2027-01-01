// Service worker de BookAlvo, écrit par appli/assembler.py : l'application s'ouvre sans réseau après une première visite.
// Il ne garde que les fichiers de l'application. Les livres, le compte et l'IA passent toujours par le réseau.
const VERSION = "a20aaca67d";
const BASE = "/app/";
const CACHE = `bookalvo-${VERSION}`;
const FICHIERS = ["v/a20aaca67d/appli/api.js", "v/a20aaca67d/appli/app.js", "v/a20aaca67d/appli/bibliotheques/docx.js", "v/a20aaca67d/appli/bibliotheques/lamejs.js", "v/a20aaca67d/appli/bibliotheques/mammoth.js", "v/a20aaca67d/appli/bibliotheques/pdf.js", "v/a20aaca67d/appli/bibliotheques/pdf.worker.js", "v/a20aaca67d/appli/bibliotheques/tiptap.js", "v/a20aaca67d/appli/ecrans/acces.js", "v/a20aaca67d/appli/ecrans/affirmation.js", "v/a20aaca67d/appli/ecrans/assistance.js", "v/a20aaca67d/appli/ecrans/audio.js", "v/a20aaca67d/appli/ecrans/bibliotheque.js", "v/a20aaca67d/appli/ecrans/bloc-notes.js", "v/a20aaca67d/appli/ecrans/champs-fait.js", "v/a20aaca67d/appli/ecrans/changement.js", "v/a20aaca67d/appli/ecrans/compte.js", "v/a20aaca67d/appli/ecrans/correcteur.js", "v/a20aaca67d/appli/ecrans/ecrire.js", "v/a20aaca67d/appli/ecrans/intensite.js", "v/a20aaca67d/appli/ecrans/interactions.js", "v/a20aaca67d/appli/ecrans/livre.js", "v/a20aaca67d/appli/ecrans/personnages.js", "v/a20aaca67d/appli/ecrans/plan-detaille.js", "v/a20aaca67d/appli/ecrans/plan.js", "v/a20aaca67d/appli/ecrans/references.js", "v/a20aaca67d/appli/ecrans/reglages.js", "v/a20aaca67d/appli/ecrans/resultat-ia.js", "v/a20aaca67d/appli/ecrans/roue.js", "v/a20aaca67d/appli/ecrans/soulignement.js", "v/a20aaca67d/appli/ecrans/verifier.js", "v/a20aaca67d/appli/ecrans/voix.js", "v/a20aaca67d/appli/editeur/editeur.js", "v/a20aaca67d/appli/editeur/reconcilier.js", "v/a20aaca67d/appli/editeur/schema.js", "v/a20aaca67d/appli/livre/brouillon.js", "v/a20aaca67d/appli/livre/copies.js", "v/a20aaca67d/appli/livre/correcteur.js", "v/a20aaca67d/appli/livre/enneagramme.js", "v/a20aaca67d/appli/livre/epub.js", "v/a20aaca67d/appli/livre/etat.js", "v/a20aaca67d/appli/livre/exporter.js", "v/a20aaca67d/appli/livre/generation.js", "v/a20aaca67d/appli/livre/images.js", "v/a20aaca67d/appli/livre/importer.js", "v/a20aaca67d/appli/livre/intensite.js", "v/a20aaca67d/appli/livre/interactions.js", "v/a20aaca67d/appli/livre/isbn.js", "v/a20aaca67d/appli/livre/livre.js", "v/a20aaca67d/appli/livre/parties.js", "v/a20aaca67d/appli/livre/recherche.js", "v/a20aaca67d/appli/livre/sections.js", "v/a20aaca67d/appli/noyau/dom.js", "v/a20aaca67d/appli/noyau/installation.js", "v/a20aaca67d/appli/noyau/routeur.js", "v/a20aaca67d/appli/noyau/theme.js", "v/a20aaca67d/appli/styles.css", "v/a20aaca67d/appli/voix/moteur.js", "v/a20aaca67d/appli/voix/ouvrier.js", "v/a20aaca67d/charte/bookalvo.css", "v/a20aaca67d/charte/icone.svg", "v/a20aaca67d/charte/inverse.svg", "v/a20aaca67d/charte/logo.svg", "v/a20aaca67d/src/documentaire/citation.js", "v/a20aaca67d/src/documentaire/mode.js", "v/a20aaca67d/src/fiction/mode.js", "v/a20aaca67d/src/index.js", "v/a20aaca67d/src/moteur/erreur.js", "v/a20aaca67d/src/moteur/moteur.js", "v/a20aaca67d/src/moteur/texte.js", "icones/icone-180.png", "icones/icone-192.png", "icones/icone-512.png", "icones/icone-masquable-512.png"];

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
