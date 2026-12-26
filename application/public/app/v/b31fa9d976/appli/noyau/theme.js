// Mode clair ou sombre, au choix de l'auteur. Le choix reste sur l'appareil ; le clair est le mode d'origine.
import { h } from "./dom.js";

const CLE = "bookalvo.theme";
/** @type {Set<() => void>} */
const boutons = new Set();

/** @returns {"clair" | "sombre"} */
export function theme() {
  try {
    return localStorage.getItem(CLE) === "sombre" ? "sombre" : "clair";
  } catch {
    return "clair";
  }
}

function appliquer() {
  const sombre = theme() === "sombre";
  document.documentElement.dataset["theme"] = sombre ? "sombre" : "clair";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", sombre ? "#0C1118" : "#151F31");
  for (const maj of boutons) maj();
}

/** @param {"clair" | "sombre"} valeur */
export function changerTheme(valeur) {
  try {
    localStorage.setItem(CLE, valeur);
  } catch { /* stockage refusé : le mode ne change pas */ }
  appliquer();
}

/** Bouton qui passe d'un mode à l'autre. */
export function boutonTheme() {
  const lune = h("span", { "aria-hidden": "true" });
  const b = h("button", {
    class: "discret pour-theme", type: "button",
    onclick: () => {
      try {
        localStorage.setItem(CLE, theme() === "sombre" ? "clair" : "sombre");
      } catch { /* stockage refusé : le mode ne change pas */ }
      appliquer();
    },
  }, lune);
  const maj = () => {
    if (!b.isConnected && boutons.size > 8) boutons.delete(maj);
    const sombre = theme() === "sombre";
    lune.textContent = sombre ? "☀" : "☾";
    const nom = sombre ? "Passer en mode clair" : "Passer en mode sombre";
    b.setAttribute("aria-label", nom);
    b.title = nom;
  };
  boutons.add(maj);
  maj();
  return b;
}

appliquer();
// Le choix fait dans un autre onglet s'applique ici aussi.
addEventListener("storage", (e) => e.key === CLE && appliquer());
