/** @import { Ouvrage } from "./calculs.js?v=d109d88a84" */
import { cleDeTri, formater, morceaux } from "./calculs.js?v=d109d88a84";
import { annoncer, bloc, choix, copier, creer, element, saisie, zone } from "./dom.js?v=d109d88a84";

const formulaire = element("formulaire", HTMLFormElement);
const type = choix("type");
const style = choix("style");
/** @type {Ouvrage[]} */
const ouvrages = [];

/** @param {string} cle */
const estType = (cle) => /** @type {Ouvrage["type"]} */ (["livre", "chapitre", "article", "web"].includes(cle) ? cle : "livre");
/** @param {string} cle */
const estStyle = (cle) => /** @type {"iso690" | "apa" | "note"} */ (["iso690", "apa", "note"].includes(cle) ? cle : "iso690");

/** @returns {Ouvrage} */
function lire() {
  return {
    type: estType(type.value),
    auteurs: zone("auteurs").value,
    titre: saisie("titre").value,
    annee: saisie("annee").value,
    editeur: saisie("editeur").value,
    lieu: saisie("lieu").value,
    edition: saisie("edition").value,
    conteneur: saisie("conteneur").value,
    directeurs: saisie("directeurs").value,
    volume: saisie("volume").value,
    numero: saisie("numero").value,
    pages: saisie("pages").value,
    url: saisie("url").value,
    consulte: saisie("consulte").value,
    page: saisie("page").value,
  };
}

/** Affiche une référence, italiques compris. @param {string} reference */
const miseEnForme = (reference) => morceaux(reference).map((m) => (m.italique ? creer("i", {}, m.texte) : m.texte));

const NOMS_CONTENEUR = { livre: "", chapitre: "Titre de l’ouvrage collectif", article: "Titre de la revue", web: "Nom du site" };

function adapter() {
  const courant = estType(type.value);
  const note = estStyle(style.value) === "note";
  for (const champ of formulaire.querySelectorAll("[data-types]")) {
    if (!(champ instanceof HTMLElement)) continue;
    const pourNote = champ.dataset["style"] === "note";
    champ.hidden = !(champ.dataset["types"] ?? "").split(" ").includes(courant) || (pourNote && !note);
  }
  bloc("libelle-conteneur").textContent = NOMS_CONTENEUR[courant];
  apercu();
}

function apercu() {
  const ouvrage = lire();
  const pret = ouvrage.titre.trim() !== "";
  bloc("apercu").replaceChildren(...(pret ? miseEnForme(formater(ouvrage, estStyle(style.value))) : ["Renseignez au moins le titre."]));
  element("ajouter", HTMLButtonElement).disabled = !pret;
}

function trier() {
  // Une bibliographie se classe par auteur ; des notes gardent l'ordre de saisie.
  return estStyle(style.value) === "note" ? ouvrages : [...ouvrages].sort((a, b) => cleDeTri(a).localeCompare(cleDeTri(b), "fr"));
}

function afficherListe() {
  const liste = bloc("liste");
  liste.replaceChildren(
    ...trier().map((o) => {
      const retirer = creer("button", { type: "button", class: "lien" }, "Retirer");
      retirer.setAttribute("aria-label", `Retirer « ${o.titre} »`);
      retirer.addEventListener("click", () => {
        ouvrages.splice(ouvrages.indexOf(o), 1);
        afficherListe();
      });
      return creer("li", {}, creer("p", { class: "reference" }, ...miseEnForme(formater(o, estStyle(style.value)))), retirer);
    }),
  );
  bloc("liste-vide").hidden = ouvrages.length > 0;
  bloc("actions-liste").hidden = ouvrages.length === 0;
  bloc("compte").textContent = ouvrages.length > 1 ? `${ouvrages.length} références` : ouvrages.length ? "1 référence" : "";
}

formulaire.addEventListener("input", apercu);
type.addEventListener("change", adapter);
style.addEventListener("change", () => {
  adapter();
  afficherListe();
});
formulaire.addEventListener("submit", (evenement) => {
  evenement.preventDefault();
  ouvrages.push(lire());
  for (const champ of formulaire.querySelectorAll("input, textarea")) {
    if (champ instanceof HTMLInputElement || champ instanceof HTMLTextAreaElement) champ.value = "";
  }
  apercu();
  afficherListe();
  annoncer(bloc("annonce"), "Référence ajoutée à la liste.");
  zone("auteurs").focus();
});
bloc("copier").addEventListener("click", async () => {
  const references = trier().map((o) => formater(o, estStyle(style.value)));
  const html = references
    .map((r) => `<p>${morceaux(r).map((m) => { const t = m.texte.replace(/&/g, "&amp;").replace(/</g, "&lt;"); return m.italique ? `<i>${t}</i>` : t; }).join("")}</p>`)
    .join("");
  const reussi = await copier(references.map((r) => r.replace(/\*/g, "")).join("\n"), html);
  annoncer(bloc("annonce"), reussi ? "Liste copiée, italiques compris." : "Copie impossible : sélectionnez la liste à la main.");
});
bloc("vider").addEventListener("click", () => {
  ouvrages.length = 0;
  afficherListe();
});

adapter();
afficherListe();
