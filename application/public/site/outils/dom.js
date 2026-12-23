// Petites aides pour le navigateur, communes aux outils.

/**
 * Élément de la page, avec son type vérifié : une faute dans un identifiant se voit tout de suite.
 * @template {HTMLElement} T
 * @param {string} id
 * @param {new () => T} type
 * @returns {T}
 */
export function element(id, type) {
  const trouve = document.getElementById(id);
  if (!(trouve instanceof type)) throw new Error(`Élément « ${id} » absent de la page.`);
  return trouve;
}

/** @param {string} id */
export const saisie = (id) => element(id, HTMLInputElement);
/** @param {string} id */
export const choix = (id) => element(id, HTMLSelectElement);
/** @param {string} id */
export const zone = (id) => element(id, HTMLTextAreaElement);
/** @param {string} id */
export const bloc = (id) => element(id, HTMLElement);

/**
 * @param {string} balise
 * @param {Record<string, string>} [attributs]
 * @param {...(Node | string)} enfants
 */
export function creer(balise, attributs = {}, ...enfants) {
  const noeud = document.createElement(balise);
  for (const [nom, valeur] of Object.entries(attributs)) noeud.setAttribute(nom, valeur);
  noeud.append(...enfants);
  return noeud;
}

/** Nombre saisi à la française : « 60 000 » ou « 1,3 ». @param {string} valeur */
export const lireNombre = (valeur) => Number(valeur.replace(/[\s\u00A0\u202F]/g, "").replace(",", "."));

/** @param {"ok" | "warn" | "error" | "info" | "neutral"} ton @param {string} libelle */
export const statut = (ton, libelle) => creer("span", { class: "ba-status", "data-tone": ton }, libelle);

/**
 * Copie un texte, avec sa version mise en forme si elle est fournie (les italiques survivent au collage dans Word).
 * @param {string} texte
 * @param {string} [html]
 * @returns {Promise<boolean>}
 */
export async function copier(texte, html) {
  try {
    if (html && typeof ClipboardItem !== "undefined") {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/plain": new Blob([texte], { type: "text/plain" }),
          "text/html": new Blob([html], { type: "text/html" }),
        }),
      ]);
    } else {
      await navigator.clipboard.writeText(texte);
    }
    return true;
  } catch {
    return false;
  }
}

/** @param {string} nom @param {string} texte */
export function telecharger(nom, texte) {
  const adresse = URL.createObjectURL(new Blob([texte], { type: "text/plain;charset=utf-8" }));
  const lien = creer("a", { href: adresse, download: nom });
  document.body.append(lien);
  lien.click();
  lien.remove();
  setTimeout(() => URL.revokeObjectURL(adresse), 1000);
}

/** Annonce discrète, lue par les lecteurs d'écran. @param {HTMLElement} ou @param {string} message */
export function annoncer(ou, message) {
  ou.textContent = message;
  setTimeout(() => {
    if (ou.textContent === message) ou.textContent = "";
  }, 4000);
}
