import { FORMATS, PAPIERS, couvertureAPlat, nombre } from "./calculs.js?v=6545e3d240";
import { bloc, choix, creer, lireNombre, saisie } from "./dom.js?v=6545e3d240";

const format = choix("format");
const papier = choix("papier");
for (const [cle, f] of Object.entries(FORMATS)) format.append(creer("option", { value: cle }, f.nom));
for (const [cle, p] of Object.entries(PAPIERS)) papier.append(creer("option", { value: cle }, p.nom));
format.value = "a5";
papier.value = "blanc";

const mm = (/** @type {number} */ v) => v.toLocaleString("fr-FR");
const SVG = "http://www.w3.org/2000/svg";
/** @param {string} balise @param {Record<string, string | number>} attributs @param {string} [texte] */
function forme(balise, attributs, texte) {
  const noeud = document.createElementNS(SVG, balise);
  for (const [nom, valeur] of Object.entries(attributs)) noeud.setAttribute(nom, String(valeur));
  if (texte) noeud.textContent = texte;
  return noeud;
}

function calculer() {
  const f = FORMATS[/** @type {keyof typeof FORMATS} */ (format.value in FORMATS ? format.value : "a5")];
  const p = PAPIERS[/** @type {keyof typeof PAPIERS} */ (papier.value in PAPIERS ? papier.value : "blanc")];
  const fond = lireNombre(choix("fond").value) || 0;
  const c = couvertureAPlat({ largeur: f.largeur, hauteur: f.hauteur, pages: Math.round(lireNombre(saisie("pages").value)), epaisseurPage: p.page, fondPerdu: fond });
  const schema = bloc("schema");
  schema.replaceChildren();
  if (!c) {
    bloc("resultat-dos").textContent = "Indiquez un nombre de pages";
    for (const id of ["resultat-plat", "resultat-pixels"]) bloc(id).textContent = "–";
    bloc("resultat-titre").textContent = "";
    return;
  }
  bloc("resultat-dos").textContent = `Dos de ${mm(c.dos)} mm`;
  bloc("resultat-plat").textContent = `${mm(c.largeur)} × ${mm(c.hauteur)} mm`;
  bloc("resultat-pixels").textContent = `${nombre(c.pixels[0])} × ${nombre(c.pixels[1])} px`;
  bloc("resultat-titre").textContent = c.titreAuDos
    ? "Le dos est assez large pour porter le titre et le nom de l'auteur."
    : "Sous 8 mm, mieux vaut laisser le dos sans texte : un titre y serait illisible et se décalerait au pliage.";

  // Schéma à l'échelle : fonds perdus en pointillé, quatrième, dos, première.
  const dessin = forme("svg", { viewBox: `-2 -2 ${c.largeur + 4} ${c.hauteur + 4 + c.largeur / 13}`, role: "img", "aria-label": `Couverture à plat de ${mm(c.largeur)} sur ${mm(c.hauteur)} millimètres, avec un dos de ${mm(c.dos)} millimètres` });
  const trait = Math.max(0.6, c.largeur / 400);
  dessin.append(
    forme("rect", { x: 0, y: 0, width: c.largeur, height: c.hauteur, fill: "none", stroke: "currentColor", "stroke-width": trait, "stroke-dasharray": `${trait * 4} ${trait * 3}`, opacity: 0.5 }),
    forme("rect", { x: fond, y: fond, width: f.largeur, height: f.hauteur, class: "plat" }),
    forme("rect", { x: fond + f.largeur, y: fond, width: c.dos, height: f.hauteur, class: "dos" }),
    forme("rect", { x: fond + f.largeur + c.dos, y: fond, width: f.largeur, height: f.hauteur, class: "plat" }),
  );
  const taille = c.largeur / 26;
  /** @param {number} x @param {string} t */
  const legende = (x, t) => forme("text", { x, y: c.hauteur + taille * 1.5, "font-size": taille, "text-anchor": "middle" }, t);
  dessin.append(legende(fond + f.largeur / 2, "Quatrième"), legende(fond + f.largeur + c.dos / 2, "Dos"), legende(fond + f.largeur * 1.5 + c.dos, "Première"));
  schema.append(dessin);
}

bloc("formulaire").addEventListener("input", calculer);
calculer();
