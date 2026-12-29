// Application installable et utilisable sans réseau : enregistrement du service worker, invite d'installation.
import { dire } from "./dom.js";

/** L'invite du navigateur, quand il propose l'installation. @type {(Event & { prompt: () => Promise<unknown> }) | undefined} */
let invite;
/** @type {Set<() => void>} */
const ecouteurs = new Set();

/** Vrai quand le navigateur accepte d'installer l'application maintenant. */
export const installable = () => !!invite;

/** Prévient quand l'installation devient possible, ou cesse de l'être. @param {() => void} ecouteur @returns {() => void} pour ne plus écouter */
export function surInstallable(ecouteur) {
  ecouteurs.add(ecouteur);
  return () => ecouteurs.delete(ecouteur);
}

export async function installer() {
  const i = invite;
  if (!i) return;
  invite = undefined;
  ecouteurs.forEach((e) => e());
  await i.prompt();
}

export function preparerHorsLigne() {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    invite = /** @type {any} */ (e);
    ecouteurs.forEach((x) => x());
  });
  window.addEventListener("appinstalled", () => {
    invite = undefined;
    ecouteurs.forEach((x) => x());
    dire("BookAlvo est installé sur cet appareil.");
  });
  if (!("serviceWorker" in navigator)) return;
  // Une page déjà servie par un service worker qui en reçoit un autre : une nouvelle version vient d'arriver.
  const dejaServie = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (dejaServie) dire("Une nouvelle version de BookAlvo est prête : rechargez la page pour l'utiliser.");
  });
  window.addEventListener("load", () => void navigator.serviceWorker.register(new URL("sw.js", document.baseURI)).catch(() => {}));
}
