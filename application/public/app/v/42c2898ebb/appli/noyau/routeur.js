// Navigation sans rechargement, sous l'adresse où l'application est servie (« /app/ »).
import { h } from "./dom.js";

/** @import { Attributs, Enfant } from "./dom.js" */

/** Adresse de l'application, avec la barre finale : celle de la balise <base>. */
export const BASE = new URL(document.baseURI).pathname;
/** Dossier des fichiers de cette version (images, feuilles de style), avec la barre finale. */
export const FICHIERS = new URL("../..", import.meta.url).pathname;

/** @type {Set<() => void>} */
const ecouteurs = new Set();

/** Adresse courante, relative à l'application : « / », « /compte », « /livre/… ». */
export const chemin = () => `/${location.pathname.slice(BASE.length)}`.replace(/(.)\/$/, "$1");
export const parametres = () => new URLSearchParams(location.search);

/** @param {string} vers @param {{ remplacer?: boolean }} [options] */
export function naviguer(vers, { remplacer = false } = {}) {
  const adresse = BASE + vers.replace(/^\//, "");
  if (adresse !== location.pathname + location.search) history[remplacer ? "replaceState" : "pushState"](null, "", adresse);
  for (const ecouteur of ecouteurs) ecouteur();
}

/** @param {() => void} ecouteur */
export function surNavigation(ecouteur) {
  ecouteurs.add(ecouteur);
  addEventListener("popstate", ecouteur);
}

/**
 * Lien interne : un clic simple ne recharge pas la page ; Ctrl+clic ouvre un onglet comme partout.
 * @param {string} vers
 * @param {Attributs | null} attributs
 * @param {...Enfant} enfants
 */
export function lien(vers, attributs, ...enfants) {
  return h("a", {
    ...attributs,
    href: BASE + vers.replace(/^\//, ""),
    onclick: (/** @type {MouseEvent} */ e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      naviguer(vers);
    },
  }, enfants);
}

/** Logo qui ramène à la liste des livres. */
export function accueil() {
  return lien("/", { class: "accueil", "aria-label": "BookAlvo" },
    h("img", { class: "complet", src: `${FICHIERS}charte/logo.svg`, alt: "", width: 136, height: 33 }),
    h("img", { class: "compact", src: `${FICHIERS}charte/icone.svg`, alt: "", width: 36, height: 36 }),
  );
}
