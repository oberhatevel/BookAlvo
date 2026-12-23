import { FORMATS, PAPIERS, estimerLivre, motsParPage, nombre } from "./calculs.js?v=5f6de5fb26";
import { bloc, choix, creer, lireNombre, saisie } from "./dom.js?v=5f6de5fb26";

const format = choix("format");
const papier = choix("papier");
for (const [cle, f] of Object.entries(FORMATS)) format.append(creer("option", { value: cle }, f.nom));
for (const [cle, p] of Object.entries(PAPIERS)) papier.append(creer("option", { value: cle }, p.nom));
format.value = "6x9";
papier.value = "creme";

/** @param {string} cle */
const estFormat = (cle) => /** @type {keyof typeof FORMATS} */ (cle in FORMATS ? cle : "6x9");
/** @param {string} cle */
const estPapier = (cle) => /** @type {keyof typeof PAPIERS} */ (cle in PAPIERS ? cle : "creme");

function calculer() {
  const f = FORMATS[estFormat(format.value)];
  const parPage = motsParPage({ ...f, corps: lireNombre(choix("corps").value), interligne: lireNombre(choix("interligne").value) });
  const livre = estimerLivre({
    mots: lireNombre(saisie("mots").value),
    motsParPage: parPage,
    remplissage: lireNombre(choix("densite").value),
    liminaires: lireNombre(saisie("liminaires").value) || 0,
    epaisseurPage: PAPIERS[estPapier(papier.value)].page,
  });
  const valide = livre.pages > 0;
  bloc("resultat-pages").textContent = valide ? `Environ ${nombre(livre.pages)} pages` : "Indiquez un nombre de mots";
  bloc("resultat-dos").textContent = valide ? `${livre.dos.toLocaleString("fr-FR")} mm` : "–";
  bloc("resultat-mots").textContent = valide ? `${nombre(Math.round(parPage * lireNombre(choix("densite").value)))} mots` : "–";
  bloc("resultat-texte").textContent = valide ? `${nombre(livre.pagesTexte)} pages` : "–";
}

bloc("formulaire").addEventListener("input", calculer);
calculer();

