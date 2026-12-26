import { ENNEAGRAMME } from "../moteur/enneagramme.js?v=6545e3d240";
import { ficheEnTexte } from "./calculs.js?v=6545e3d240";
import { annoncer, bloc, choix, copier, creer, element, telecharger } from "./dom.js?v=6545e3d240";

/** @type {[string, string][]} */
const RUBRIQUES = [["prenom", "Prénom"], ["nom", "Nom"], ["age", "Âge"], ["lieu", "Lieu d'habitation"], ["physique", "Description physique"],
  ["qualites", "Qualités"], ["defauts", "Défauts"], ["gouts", "Aime faire"], ["enneagramme", "Personnalité"]];
const CLE = "bookalvo-fiche-personnage";
const type = choix("enneagramme");
for (const [numero, t] of Object.entries(ENNEAGRAMME)) type.append(creer("option", { value: numero }, `${numero} · ${t.nom}`));

/** @param {string} id */
const champ = (id) => /** @type {HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement} */ (bloc(id));
const saisies = () => Object.fromEntries(RUBRIQUES.map(([cle]) => [cle, champ(cle).value]));

/** Valeurs prêtes à lire : le type d'ennéagramme y est développé. */
function lisibles() {
  const v = saisies();
  const t = ENNEAGRAMME[Number(v.enneagramme)];
  return { ...v, enneagramme: t ? `type ${v.enneagramme}, ${t.nom.toLowerCase()}. ${t.portrait} Sous stress : ${t.stress} Quand il va bien : ${t.bienEtre}` : "" };
}

function afficher() {
  const v = saisies();
  try {
    localStorage.setItem(CLE, JSON.stringify(v));
  } catch { /* stockage refusé : la fiche reste à l'écran */ }
  const remplies = RUBRIQUES.filter(([cle]) => cle !== "prenom" && cle !== "nom" && (v[cle] ?? "").trim()).length + ((v.prenom ?? "").trim() || (v.nom ?? "").trim() ? 1 : 0);
  bloc("avancement").textContent = `${remplies} rubrique${remplies > 1 ? "s" : ""} sur 8`;
  const nom = [v.prenom, v.nom].map((x) => (x ?? "").trim()).filter(Boolean).join(" ") || "Personnage sans nom";
  const t = ENNEAGRAMME[Number(v.enneagramme)];
  const lignes = RUBRIQUES.filter(([cle]) => !["prenom", "nom", "enneagramme"].includes(cle) && (v[cle] ?? "").trim())
    .map(([cle, libelle]) => creer("div", {}, creer("dt", {}, libelle), creer("dd", {}, (v[cle] ?? "").trim())));
  if (t) {
    lignes.push(creer("div", {}, creer("dt", {}, `Type ${v.enneagramme} · ${t.nom}`), creer("dd", {}, t.portrait)),
      creer("div", {}, creer("dt", {}, "Sous stress"), creer("dd", {}, t.stress)),
      creer("div", {}, creer("dt", {}, "Quand il va bien"), creer("dd", {}, t.bienEtre)));
  }
  bloc("fiche").replaceChildren(creer("h3", {}, nom), lignes.length ? creer("dl", {}, ...lignes) : creer("p", { class: "aide" }, "La fiche se remplit à mesure que vous saisissez."));
}

try {
  const garde = JSON.parse(localStorage.getItem(CLE) ?? "{}");
  for (const [cle] of RUBRIQUES) if (typeof garde[cle] === "string") champ(cle).value = garde[cle];
} catch { /* rien de gardé */ }

const texte = () => ficheEnTexte(lisibles(), RUBRIQUES);
bloc("formulaire").addEventListener("input", afficher);
bloc("formulaire").addEventListener("submit", (e) => e.preventDefault());
element("vider", HTMLButtonElement).addEventListener("click", () => {
  for (const [cle] of RUBRIQUES) champ(cle).value = "";
  afficher();
  champ("prenom").focus();
});
element("copier", HTMLButtonElement).addEventListener("click", async () => {
  annoncer(bloc("annonce"), (await copier(texte())) ? "Fiche copiée." : "Copie impossible dans ce navigateur.");
});
element("telecharger", HTMLButtonElement).addEventListener("click", () => {
  // Nom de fichier sans accent ni espace : il passe partout.
  const nom = (saisies().prenom ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  telecharger(`fiche-${nom || "personnage"}.txt`, texte());
});
element("imprimer", HTMLButtonElement).addEventListener("click", () => print());
afficher();
