// Construction de la page sans bibliothèque : éléments, formulaires, dialogues, messages.

/** @typedef {Node | string | number | false | null | undefined | Enfant[]} Enfant */
/** @typedef {Record<string, string | number | boolean | null | undefined | ((e: any) => void)>} Attributs */

/**
 * Crée un élément. Un attribut « onclick », « oninput »… reçoit une fonction ; false, null et undefined sont ignorés.
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} balise
 * @param {Attributs | null} [attributs]
 * @param {...Enfant} enfants
 * @returns {HTMLElementTagNameMap[K]}
 */
export function h(balise, attributs, ...enfants) {
  const noeud = document.createElement(balise);
  for (const [nom, valeur] of Object.entries(attributs ?? {})) {
    if (valeur === false || valeur === null || valeur === undefined) continue;
    if (typeof valeur === "function") noeud.addEventListener(nom.slice(2), valeur);
    else noeud.setAttribute(nom, valeur === true ? "" : String(valeur));
  }
  ajouter(noeud, enfants);
  return noeud;
}

/** @param {Node} parent @param {Enfant[]} enfants */
function ajouter(parent, enfants) {
  for (const enfant of enfants) {
    if (Array.isArray(enfant)) ajouter(parent, enfant);
    else if (enfant instanceof Node) parent.appendChild(enfant);
    else if (enfant !== false && enfant !== null && enfant !== undefined) parent.appendChild(document.createTextNode(String(enfant)));
  }
}

/** Remplace le contenu d'un élément. @param {Element} parent @param {...Enfant} enfants */
export function remplir(parent, ...enfants) {
  const fragment = document.createDocumentFragment();
  ajouter(fragment, enfants);
  parent.replaceChildren(fragment);
}

// --- Zones redessinées ---------------------------------------------------------

const CHAMPS = "input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea, select";
const FOCUS = "a[href], button, input, select, textarea, summary";
/** Zones dont le dessin attend la fin d'un clic. @type {Set<() => void>} */
const reportees = new Set();
let pointeur = false;
let geste = false;

if (typeof addEventListener === "function") {
  addEventListener("pointerdown", () => (pointeur = true), true);
  const relacher = () => {
    pointeur = false;
    for (const dessiner of [...reportees]) dessiner();
  };
  // Après les gestionnaires du clic ; à défaut de clic (glissement), juste après le relâchement.
  addEventListener("click", relacher);
  addEventListener("pointerup", () => setTimeout(relacher), true);
  addEventListener("pointercancel", relacher, true);
  for (const type of ["keydown", "click", "change", "submit"]) {
    addEventListener(type, () => {
      geste = true;
      setTimeout(() => (geste = false));
    }, true);
  }
}

/**
 * Partie d'écran redessinée à la demande, sans gêner l'auteur :
 * un clic en cours se termine d'abord, et une saisie en cours n'est pas effacée par un changement venu d'ailleurs.
 * @param {HTMLElement} element
 * @param {() => Enfant} dessiner
 * @param {() => unknown} [cle] si elle est fournie, la zone n'est redessinée que lorsque sa valeur change
 * @returns {() => void} la fonction qui redessine
 */
export function zone(element, dessiner, cle) {
  let attendu = false;
  let derniere = cle?.();
  const saisie = () => {
    const actif = document.activeElement;
    return actif instanceof HTMLElement && element.contains(actif) && actif.matches(CHAMPS);
  };
  const faire = () => {
    attendu = false;
    reportees.delete(faire);
    if (!element.isConnected && element.hasChildNodes()) return;
    const actif = document.activeElement;
    const rang = actif && element.contains(actif) ? [...element.querySelectorAll(FOCUS)].indexOf(actif) : -1;
    remplir(element, dessiner());
    const suivant = rang >= 0 ? element.querySelectorAll(FOCUS)[rang] : undefined;
    if (suivant instanceof HTMLElement && suivant.tagName === actif?.tagName) suivant.focus({ preventScroll: true });
  };
  element.addEventListener("focusout", () => {
    if (attendu) setTimeout(() => attendu && !saisie() && faire());
  });
  remplir(element, dessiner());
  return () => {
    if (cle) {
      const nouvelle = cle();
      if (nouvelle === derniere) return;
      derniere = nouvelle;
    }
    if (pointeur) reportees.add(faire);
    else if (!geste && saisie()) attendu = true;
    else faire();
  };
}

// --- Messages ----------------------------------------------------------------

/** @param {string} texte @param {boolean} erreur */
function message(texte, erreur) {
  const zone = document.getElementById("messages");
  if (!zone) return;
  const ligne = h("p", { class: erreur && "erreur" }, texte, h("button", { type: "button", class: "lien", onclick: () => ligne.remove() }, "Fermer"));
  while (zone.children.length > 2) zone.firstElementChild?.remove();
  zone.append(ligne);
  if (!erreur) setTimeout(() => ligne.remove(), 5000);
}

/** @param {string} texte */
export const dire = (texte) => message(texte, false);
/** @param {unknown} e */
export const signaler = (e) => message(e instanceof Error ? e.message : String(e), true);

/**
 * Exécute une action du moteur et affiche son refus éventuel.
 * @template T
 * @param {() => T} action
 * @returns {T | undefined}
 */
export function tenter(action) {
  try {
    return action();
  } catch (e) {
    signaler(e);
    return undefined;
  }
}

// --- Formulaires -------------------------------------------------------------

let compteur = 0;
export const identifiant = () => `c${++compteur}`;

/**
 * @param {{ libelle: string, nom: string, aide?: string | undefined, type?: string, valeur?: string | number | undefined, requis?: boolean,
 *   lignes?: number, suggestions?: string[], max?: number, min?: number, autoComplete?: string }} o
 */
export function champ({ libelle, nom, aide, type = "text", valeur, requis, lignes, suggestions, max, min, autoComplete }) {
  const id = identifiant();
  const commun = { id, name: nom, required: requis, "aria-describedby": aide && `${id}-aide`, maxlength: max, minlength: min };
  const saisie = lignes
    ? h("textarea", { ...commun, rows: lignes }, String(valeur ?? ""))
    : h("input", { ...commun, type, value: valeur ?? "", step: type === "number" && "any", list: suggestions && `${id}-liste`, autocomplete: autoComplete });
  return h("div", { class: "champ" },
    h("label", { for: id }, libelle),
    saisie,
    suggestions && h("datalist", { id: `${id}-liste` }, suggestions.map((s) => h("option", { value: s }))),
    aide && h("small", { id: `${id}-aide` }, aide),
  );
}

/**
 * Formulaire qui bloque les doubles envois et affiche l'erreur sur place.
 * @param {{ envoyer: (d: Record<string, string>) => unknown, libelle: string, annuler?: () => void, secondaire?: boolean, danger?: boolean }} o
 *   secondaire : une autre action de l'écran est la principale.
 * @param {...Enfant} enfants
 */
export function formulaire({ envoyer, libelle, annuler, secondaire, danger }, ...enfants) {
  const erreur = h("p", { class: "erreur", role: "alert", hidden: true });
  const bouton = h("button", { class: danger ? "detruire" : secondaire && "discret" }, libelle);
  const form = h("form", {
    onsubmit: async (/** @type {SubmitEvent} */ e) => {
      e.preventDefault();
      e.stopPropagation();
      if (bouton.disabled) return;
      const donnees = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, String(v)]));
      erreur.hidden = true;
      bouton.disabled = true;
      bouton.textContent = "Un instant…";
      try {
        await envoyer(donnees);
      } catch (x) {
        erreur.textContent = x instanceof Error ? x.message : String(x);
        erreur.hidden = false;
      } finally {
        bouton.disabled = false;
        bouton.textContent = libelle;
      }
    },
  }, enfants, erreur, h("div", { class: "actions" }, bouton, annuler && h("button", { type: "button", class: "discret", onclick: annuler }, "Annuler")));
  return form;
}

/**
 * Ouvre une fenêtre modale. Le contenu reçoit la fonction qui la ferme ; le focus revient ensuite à l'élément d'origine.
 * @param {{ titre: string, large?: boolean, alaFermeture?: () => void }} o
 * @param {(fermer: () => void) => Enfant} contenu
 * @returns {() => void} la fonction qui ferme le dialogue
 */
export function ouvrirDialogue({ titre, large, alaFermeture }, contenu) {
  const origine = document.activeElement;
  const id = identifiant();
  const fermer = () => {
    if (!dialogue.isConnected) return;
    dialogue.remove();
    alaFermeture?.();
    if (origine instanceof HTMLElement && origine.isConnected) origine.focus({ preventScroll: true });
  };
  const dialogue = h("dialog", {
    "aria-labelledby": id,
    class: large && "large",
    oncancel: (/** @type {Event} */ e) => {
      if (e.target !== dialogue) return;
      e.preventDefault();
      fermer();
    },
  }, h("header", null, h("h2", { id }, titre), h("button", { type: "button", class: "discret", onclick: () => fermer() }, "Fermer")));
  ajouter(dialogue, [contenu(fermer)]);
  document.body.append(dialogue);
  dialogue.showModal();
  return fermer;
}

const TONS = /** @type {const} */ ({ bon: ["ok", "✓"], doute: ["warn", "△"], mauvais: ["error", "!"], info: ["info", "↻"], neutre: ["neutral", "–"] });
/** @typedef {keyof typeof TONS} Ton */

/** @param {Ton} ton @param {...Enfant} enfants */
export function statut(ton, ...enfants) {
  const [data, icone] = TONS[ton];
  return h("span", { class: "ba-status", "data-tone": data }, h("span", { "aria-hidden": "true" }, icone), " ", enfants);
}

/** Bouton de choix d'un fichier. @param {{ libelle: string, accepte: string, choisir: (f: File) => Promise<void> }} o */
export function fichier({ libelle, accepte, choisir }) {
  const texte = document.createTextNode(libelle);
  const saisie = h("input", {
    type: "file",
    accept: accepte,
    onchange: () => {
      const choisi = saisie.files?.[0];
      if (!choisi) return;
      saisie.disabled = true;
      etiquette.classList.add("occupe");
      texte.data = "Lecture du fichier…";
      void choisir(choisi).catch(signaler).finally(() => {
        saisie.disabled = false;
        saisie.value = "";
        etiquette.classList.remove("occupe");
        texte.data = libelle;
      });
    },
  });
  const etiquette = h("label", { class: "bouton" }, texte, saisie);
  return etiquette;
}

/** @param {string} iso */
export const date = (iso) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
/** @param {number} n */
export const nombre = (n) => n.toLocaleString("fr-FR");
/** Montant en micro-euros. @param {number} n */
export const euros = (n) => (n > 0 && n < 5000 ? "moins de 0,01\u00a0€" : (n / 1e6).toLocaleString("fr-FR", { style: "currency", currency: "EUR" }));
/** @param {number} n @param {string} mot @param {string} [s] */
export const pluriel = (n, mot, s = `${mot}s`) => `${nombre(n)} ${n > 1 ? s : mot}`;

/**
 * Menu d'actions à l'endroit indiqué. Flèches pour parcourir, Entrée pour choisir, Échap pour fermer.
 * Les entrées ne prennent pas le focus de l'éditeur à la souris : la sélection du texte est gardée.
 * @param {{ x: number, y: number, libelle: string, clavier?: boolean, alaFermeture?: () => void }} o `clavier` : le menu prend le focus.
 * @param {({ libelle: Enfant, action: () => void, inactif?: boolean | undefined, coche?: boolean | undefined, aide?: string | undefined } | "separateur" | false | null | undefined)[]} entrees
 * @returns {() => void} la fonction qui ferme le menu
 */
export function ouvrirMenu({ x, y, libelle, clavier, alaFermeture }, entrees) {
  document.querySelector(".menu-actions")?.dispatchEvent(new Event("fermer"));
  /** @type {HTMLButtonElement[]} */
  const boutons = [];
  let choisi = false;
  const fermer = () => {
    if (!menu.isConnected) return;
    menu.remove();
    removeEventListener("pointerdown", dehors, true);
    removeEventListener("scroll", defilement, true);
    removeEventListener("resize", fermer);
    if (!choisi) alaFermeture?.();
  };
  // Le menu défile sur lui-même quand l'écran est bas ; seul un défilement de la page le ferme.
  const defilement = (/** @type {Event} */ e) => { if (e.target !== menu) fermer(); };
  const dehors = (/** @type {Event} */ e) => {
    if (!(e.target instanceof globalThis.Node && menu.contains(e.target))) fermer();
  };
  const menu = h("ul", {
    class: "menu-actions", role: "menu", "aria-label": libelle, tabindex: "-1",
    onkeydown: (/** @type {KeyboardEvent} */ e) => {
      const actifs = boutons.filter((b) => !b.disabled);
      const i = actifs.indexOf(/** @type {HTMLButtonElement} */ (document.activeElement));
      const vers = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: actifs.length - 1 }[e.key];
      if (vers !== undefined) {
        e.preventDefault();
        actifs[(vers + actifs.length) % actifs.length]?.focus();
      } else if (e.key === "Escape" || e.key === "Tab") {
        e.preventDefault();
        e.stopPropagation();
        fermer();
      }
    },
  }, entrees.filter(Boolean).map((entree) => {
    if (entree === "separateur" || !entree) return h("li", { role: "separator" });
    const bouton = h("button", {
      type: "button", role: entree.coche === undefined ? "menuitem" : "menuitemcheckbox", disabled: entree.inactif, title: entree.aide,
      "aria-checked": entree.coche === undefined ? undefined : String(entree.coche),
      onmousedown: (/** @type {Event} */ e) => e.preventDefault(),
      onclick: () => {
        choisi = true;
        fermer();
        entree.action();
      },
    }, entree.libelle);
    boutons.push(bouton);
    return h("li", { role: "none" }, bouton);
  }));
  menu.addEventListener("fermer", fermer);
  document.body.append(menu);
  const { width, height } = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(8, Math.min(x, innerWidth - width - 8))}px`;
  menu.style.top = `${Math.max(8, Math.min(y, innerHeight - height - 8))}px`;
  if (clavier) boutons.find((b) => !b.disabled)?.focus();
  addEventListener("pointerdown", dehors, true);
  addEventListener("scroll", defilement, true);
  addEventListener("resize", fermer);
  return fermer;
}
