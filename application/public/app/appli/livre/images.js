// Images du livre : réduites dans le navigateur, puis gardées sur le serveur avec le livre.
import { api } from "../api.js?v=952ab780d0";

/** @typedef {{ id: string, largeur: number, hauteur: number }} ImageDuLivre */

const POIDS_MAX = 850 * 1024;

/**
 * Convertit en JPEG et réduit : au plus `largeurMax` × `hauteurMax`, et un poids que le serveur accepte.
 * @param {Blob} fichier @param {number} largeurMax @param {number} hauteurMax
 * @returns {Promise<Blob>}
 */
export async function reduire(fichier, largeurMax, hauteurMax) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(fichier.type)) throw new Error("L'image doit être au format JPEG, PNG ou WebP.");
  if (fichier.size > 25 * 1024 * 1024) throw new Error("Cette image dépasse 25 Mo.");
  const adresse = URL.createObjectURL(fichier);
  try {
    /** @type {HTMLImageElement} */
    const image = await new Promise((ok, echec) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => echec(new Error("Cette image ne peut pas être lue."));
      i.src = adresse;
    });
    let echelle = Math.min(1, largeurMax / image.naturalWidth, hauteurMax / image.naturalHeight);
    for (let essai = 0; essai < 6; essai++) {
      const toile = Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.round(image.naturalWidth * echelle)), height: Math.max(1, Math.round(image.naturalHeight * echelle)) });
      const c = /** @type {CanvasRenderingContext2D} */ (toile.getContext("2d"));
      // Fond blanc : un PNG transparent ne devient pas noir en JPEG.
      c.fillStyle = "#fff";
      c.fillRect(0, 0, toile.width, toile.height);
      c.drawImage(image, 0, 0, toile.width, toile.height);
      for (const qualite of [0.86, 0.72]) {
        /** @type {Blob | null} */
        const blob = await new Promise((ok) => toile.toBlob(ok, "image/jpeg", qualite));
        if (blob && blob.size <= POIDS_MAX) return blob;
      }
      echelle *= 0.8;
    }
    throw new Error("Cette image reste trop lourde une fois réduite.");
  } finally {
    URL.revokeObjectURL(adresse);
  }
}

/** @param {string} projetId @param {string} id */
export const adresseImage = (projetId, id) => `/api/projets/${projetId}/images/${id}`;

/**
 * @param {string} projetId @param {"couverture" | "illustration"} role @param {Blob} blob
 * @returns {Promise<ImageDuLivre>}
 */
export function envoyerImage(projetId, role, blob) {
  const corps = new FormData();
  corps.set("role", role);
  corps.set("image", blob, "image.jpg");
  return api("POST", `projets/${projetId}/images`, corps);
}

/** @param {string} projetId @param {string} id */
export const supprimerImage = (projetId, id) => api("DELETE", `projets/${projetId}/images/${id}`);

/** @param {string} projetId @param {string} id @returns {Promise<Blob>} */
export async function lireImage(projetId, id) {
  const reponse = await fetch(adresseImage(projetId, id));
  if (!reponse.ok) throw new Error("Une image du livre est introuvable.");
  return reponse.blob();
}
