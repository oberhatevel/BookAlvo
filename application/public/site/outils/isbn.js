import { codeBarres, isbnLisible } from "../moteur/isbn.js?v=6545e3d240";
import { examinerIsbn } from "./calculs.js?v=6545e3d240";
import { annoncer, bloc, copier, element, saisie, statut, telecharger } from "./dom.js?v=6545e3d240";

const champ = saisie("isbn");
let svg = "";
let isbn13 = "";

function controler() {
  const r = examinerIsbn(champ.value);
  const tons = /** @type {const} */ ({ vide: ["neutral", "En attente"], valide: ["ok", "ISBN valide"], converti: ["info", "ISBN converti"], invalide: ["error", "ISBN incohérent"] });
  const [ton, libelle] = tons[r.etat];
  bloc("etat").replaceChildren(statut(ton, libelle));
  isbn13 = r.isbn13 ?? "";
  bloc("message").textContent = r.etat === "converti" ? `${r.message} ISBN à 13 chiffres : ${isbnLisible(isbn13)}.` : r.message;
  // Les tirets saisis sont gardés sous le code-barres quand l'ISBN à 13 chiffres a été tapé tel quel.
  svg = isbn13 ? codeBarres(r.etat === "valide" ? champ.value.replace(/^\s*isbn(?:-13)?\s*:?\s*/i, "").trim() : isbn13) ?? "" : "";
  const code = bloc("code");
  code.hidden = bloc("actions").hidden = !svg;
  // Le dessin vient de notre propre code, à partir de treize chiffres vérifiés.
  if (svg) code.replaceChildren(document.importNode(new DOMParser().parseFromString(svg, "image/svg+xml").documentElement, true));
  else code.replaceChildren();
}

champ.addEventListener("input", controler);
bloc("formulaire").addEventListener("submit", (e) => e.preventDefault());
element("telecharger", HTMLButtonElement).addEventListener("click", () => {
  telecharger(`code-barres-${isbn13}.svg`, svg);
  annoncer(bloc("annonce"), "Code-barres téléchargé.");
});
element("copier", HTMLButtonElement).addEventListener("click", async () => {
  annoncer(bloc("annonce"), (await copier(isbnLisible(isbn13))) ? "ISBN copié." : "Copie impossible dans ce navigateur.");
});
controler();
