// Service worker de BookAlvo, écrit par appli/assembler.py : l'application s'ouvre sans réseau après une première visite.
// Il ne garde que les fichiers de l'application. Les livres, le compte et l'IA passent toujours par le réseau.
const VERSION = "34066081f7";
const BASE = "/app/";
const CACHE = `bookalvo-${VERSION}`;
const FICHIERS = ["v/34066081f7/appli/api.js", "v/34066081f7/appli/app.js", "v/34066081f7/appli/bibliotheques/docx.js", "v/34066081f7/appli/bibliotheques/lamejs.js", "v/34066081f7/appli/bibliotheques/mammoth.js", "v/34066081f7/appli/bibliotheques/pdf.js", "v/34066081f7/appli/bibliotheques/pdf.worker.js", "v/34066081f7/appli/bibliotheques/tiptap.js", "v/34066081f7/appli/ecrans/acces.js", "v/34066081f7/appli/ecrans/affirmation.js", "v/34066081f7/appli/ecrans/assistance.js", "v/34066081f7/appli/ecrans/audio.js", "v/34066081f7/appli/ecrans/bibliotheque.js", "v/34066081f7/appli/ecrans/bloc-notes.js", "v/34066081f7/appli/ecrans/champs-fait.js", "v/34066081f7/appli/ecrans/changement.js", "v/34066081f7/appli/ecrans/compte.js", "v/34066081f7/appli/ecrans/correcteur.js", "v/34066081f7/appli/ecrans/ecrire.js", "v/34066081f7/appli/ecrans/intensite.js", "v/34066081f7/appli/ecrans/interactions.js", "v/34066081f7/appli/ecrans/livre.js", "v/34066081f7/appli/ecrans/personnages.js", "v/34066081f7/appli/ecrans/plan-detaille.js", "v/34066081f7/appli/ecrans/plan.js", "v/34066081f7/appli/ecrans/references.js", "v/34066081f7/appli/ecrans/reglages.js", "v/34066081f7/appli/ecrans/resultat-ia.js", "v/34066081f7/appli/ecrans/roue.js", "v/34066081f7/appli/ecrans/soulignement.js", "v/34066081f7/appli/ecrans/verifier.js", "v/34066081f7/appli/ecrans/voix.js", "v/34066081f7/appli/editeur/editeur.js", "v/34066081f7/appli/editeur/reconcilier.js", "v/34066081f7/appli/editeur/schema.js", "v/34066081f7/appli/livre/brouillon.js", "v/34066081f7/appli/livre/copies.js", "v/34066081f7/appli/livre/correcteur.js", "v/34066081f7/appli/livre/enneagramme.js", "v/34066081f7/appli/livre/epub.js", "v/34066081f7/appli/livre/etat.js", "v/34066081f7/appli/livre/exporter.js", "v/34066081f7/appli/livre/generation.js", "v/34066081f7/appli/livre/images.js", "v/34066081f7/appli/livre/importer.js", "v/34066081f7/appli/livre/intensite.js", "v/34066081f7/appli/livre/interactions.js", "v/34066081f7/appli/livre/isbn.js", "v/34066081f7/appli/livre/livre.js", "v/34066081f7/appli/livre/parties.js", "v/34066081f7/appli/livre/recherche.js", "v/34066081f7/appli/livre/sections.js", "v/34066081f7/appli/noyau/dom.js", "v/34066081f7/appli/noyau/installation.js", "v/34066081f7/appli/noyau/routeur.js", "v/34066081f7/appli/noyau/theme.js", "v/34066081f7/appli/styles.css", "v/34066081f7/appli/voix/moteur.js", "v/34066081f7/appli/voix/ouvrier.js", "v/34066081f7/charte/bookalvo.css", "v/34066081f7/charte/icone.svg", "v/34066081f7/charte/inverse.svg", "v/34066081f7/charte/logo.svg", "v/34066081f7/src/documentaire/citation.js", "v/34066081f7/src/documentaire/mode.js", "v/34066081f7/src/fiction/mode.js", "v/34066081f7/src/index.js", "v/34066081f7/src/moteur/erreur.js", "v/34066081f7/src/moteur/moteur.js", "v/34066081f7/src/moteur/texte.js", "icones/icone-180.png", "icones/icone-192.png", "icones/icone-512.png", "icones/icone-masquable-512.png"];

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
