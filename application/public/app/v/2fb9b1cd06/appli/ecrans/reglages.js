// Réglages de l'écriture sans distraction : mode, couleurs, police, taille du texte, largeur des lignes.
// Ils restent sur l'appareil et ne s'appliquent qu'en concentration.
import { h } from "../noyau/dom.js";
import { changerTheme, theme } from "../noyau/theme.js";

const CLE = "bookalvo.concentration";
const DEFAUT = { teinte: "papier", police: "serif", taille: 1.5, largeur: 54, sections: false };
const TEINTES = { papier: "Papier", sepia: "Sépia", contraste: "Contraste" };
const POLICES = { serif: "Avec empattements", sans: "Sans empattements", mono: "Machine à écrire" };

/** @returns {typeof DEFAUT} */
function lire() {
  try {
    const r = JSON.parse(localStorage.getItem(CLE) ?? "{}");
    return {
      teinte: r.teinte in TEINTES ? r.teinte : DEFAUT.teinte,
      police: r.police in POLICES ? r.police : DEFAUT.police,
      taille: Math.min(2.4, Math.max(1, Number(r.taille) || DEFAUT.taille)),
      largeur: Math.min(90, Math.max(30, Number(r.largeur) || DEFAUT.largeur)),
      sections: r.sections === true,
    };
  } catch {
    return { ...DEFAUT };
  }
}

/**
 * @param {HTMLElement} atelier L'écran d'écriture, qui reçoit les réglages.
 * @returns {{ declencheur: HTMLButtonElement, panneau: HTMLElement, ouvert: () => boolean, fermer: () => void, quitter: () => void }}
 */
export function reglagesConcentration(atelier) {
  let regle = lire();

  function appliquer() {
    atelier.dataset["teinte"] = regle.teinte;
    atelier.dataset["police"] = regle.police;
    atelier.dataset["sections"] = regle.sections ? "oui" : "non";
    atelier.style.setProperty("--ecrit-taille", `${regle.taille}rem`);
    atelier.style.setProperty("--ecrit-largeur", `${regle.largeur}rem`);
    // La teinte couvre toute la page, pas seulement la feuille.
    document.body.dataset["teinte"] = regle.teinte;
  }
  function garder() {
    try {
      localStorage.setItem(CLE, JSON.stringify(regle));
    } catch { /* réglage non gardé */ }
    appliquer();
  }

  /** @param {string} legende @param {string} groupe @param {Record<string, string>} valeurs @param {() => string} actuelle @param {(v: string) => void} choisir */
  const boutons = (legende, groupe, valeurs, actuelle, choisir) => h("fieldset", null, h("legend", null, legende),
    h("div", { class: "segments" }, Object.entries(valeurs).map(([valeur, nom]) => h("label", { class: `segment de-${groupe}-${valeur}` },
      h("input", { type: "radio", name: `reglage-${groupe}`, value: valeur, checked: actuelle() === valeur, onchange: () => { choisir(valeur); garder(); } }), h("span", null, nom)))));
  /** @param {string} nom @param {number} min @param {number} max @param {number} pas @param {() => number} actuelle @param {(v: number) => void} choisir @param {(v: number) => string} lisible */
  const curseur = (nom, min, max, pas, actuelle, choisir, lisible) => {
    const valeur = h("output", null, lisible(actuelle()));
    return h("div", { class: "curseur" }, h("span", { "aria-hidden": "true" }, nom, " ", valeur),
      h("input", { type: "range", min, max, step: pas, value: actuelle(), "aria-label": nom, "aria-valuetext": lisible(actuelle()),
        oninput: (/** @type {Event} */ e) => {
          const champ = /** @type {HTMLInputElement} */ (e.target);
          choisir(Number(champ.value));
          valeur.textContent = lisible(actuelle());
          champ.setAttribute("aria-valuetext", lisible(actuelle()));
          garder();
        } }));
  };

  const panneau = h("section", { class: "reglages-ecriture", hidden: true, role: "dialog", "aria-label": "Réglages de l'écriture" });
  function rendre() {
    garder();
    panneau.replaceChildren(
      h("header", null, h("h2", null, "Réglages"),
        h("button", { type: "button", class: "icone discret", "aria-label": "Fermer les réglages", onclick: () => fermer() }, "✕")),
      boutons("Mode", "mode", { clair: "Clair", sombre: "Sombre" }, theme, (v) => changerTheme(/** @type {"clair" | "sombre"} */ (v))),
      boutons("Couleurs", "teinte", TEINTES, () => regle.teinte, (v) => { regle.teinte = v; }),
      boutons("Police", "police", POLICES, () => regle.police, (v) => { regle.police = v; }),
      curseur("Taille du texte", 1, 2.4, 0.1, () => regle.taille, (v) => { regle.taille = v; }, (v) => `${Math.round(v * 16)} px`),
      curseur("Largeur des lignes", 30, 90, 2, () => regle.largeur, (v) => { regle.largeur = v; }, (v) => `environ ${Math.round((v * 16) / (regle.taille * 16 * 0.47))} caractères`),
      h("label", { class: "option-reglage" },
        h("input", { type: "checkbox", checked: regle.sections, onchange: (/** @type {Event} */ e) => { regle.sections = /** @type {HTMLInputElement} */ (e.target).checked; garder(); } }),
        h("span", null, "Afficher la couleur des sections")),
      h("p", { class: "boutons" }, h("button", { type: "button", class: "discret", onclick: () => { regle = { ...DEFAUT }; rendre(); } }, "Rétablir les réglages d'origine")));
  }

  const declencheur = h("button", { type: "button", class: "discret pour-reglages", "aria-label": "Réglages de l'écriture", title: "Réglages de l'écriture", "aria-expanded": "false", onclick: () => (panneau.hidden ? ouvrir() : fermer()) }, "⚙");
  function ouvrir() {
    rendre();
    panneau.hidden = false;
    declencheur.setAttribute("aria-expanded", "true");
    /** @type {HTMLElement | null} */ (panneau.querySelector("input:checked"))?.focus();
  }
  function fermer() {
    if (panneau.hidden) return;
    panneau.hidden = true;
    declencheur.setAttribute("aria-expanded", "false");
    declencheur.focus();
  }

  appliquer();
  return {
    declencheur, panneau, fermer,
    ouvert: () => !panneau.hidden,
    /** Hors concentration, la page reprend ses couleurs d'origine. */
    quitter: () => { panneau.hidden = true; declencheur.setAttribute("aria-expanded", "false"); delete document.body.dataset["teinte"]; },
  };
}
