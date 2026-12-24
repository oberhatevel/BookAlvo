// Contrôle : toutes les affirmations du livre, par état et par chapitre.
/** @import { Enonce } from "../../src/index.js?v=4e52a31260" */
/** @import { Ton } from "../noyau/dom.js?v=4e52a31260" */
/** @import { Vue } from "../types.d.ts" */
/** @import { Livre } from "../livre/livre.js?v=4e52a31260" */
import { etatEnonce } from "../livre/etat.js?v=4e52a31260";
import { h, pluriel, signaler, zone } from "../noyau/dom.js?v=4e52a31260";
import { affirmation } from "./affirmation.js?v=4e52a31260";

/** @type {Ton[]} */
const ORDRE = ["mauvais", "doute", "info", "neutre", "bon"];

/** @param {Livre} livre @returns {Vue} */
export function verifier(livre) {
  let filtre = "attention";
  const element = h("main", { class: "page" });
  const actualiser = zone(element, () => {
    const actifs = livre.moteur.enonces(livre.id).filter((e) => !livre.moteur.passage(e.passageId).archive);
    const aTraiter = new Set(livre.moteur.aTraiter(livre.id).map((e) => e.id));
    const libelle = (/** @type {Enonce} */ e) => etatEnonce(livre, e).libelle;
    const rang = (/** @type {Enonce} */ e) => ORDRE.indexOf(etatEnonce(livre, e).ton);
    /** @type {Map<string, number>} */
    const comptes = new Map();
    for (const e of [...actifs].sort((a, b) => rang(a) - rang(b))) comptes.set(libelle(e), (comptes.get(libelle(e)) ?? 0) + 1);
    const affiches = actifs.filter((e) => (filtre === "tout" ? true : filtre === "attention" ? aTraiter.has(e.id) : libelle(e) === filtre));
    /** @type {[string, string, number][]} */
    const filtres = [["attention", "À traiter", aTraiter.size], ["tout", "Tout", actifs.length], ...[...comptes].map(([l, n]) => /** @type {[string, string, number]} */ ([l, l, n]))];
    return [
      h("div", { class: "entete" },
        h("h1", null, "Contrôle"),
        actifs.length > 0 && h("button", { onclick: () => void livre.toutControler().catch(signaler) }, "Tout revérifier"),
      ),
      !actifs.length
        ? h("div", { class: "vide" }, h("p", null, "Aucune affirmation à vérifier. Dans un chapitre, sélectionnez une phrase puis choisissez « Vérifier la sélection »."))
        : [
            h("div", { class: "filtres", role: "group", "aria-label": "Filtrer par état" },
              filtres.map(([v, l, n]) => h("button", { class: "discret", "aria-pressed": String(filtre === v), onclick: () => { filtre = v; actualiser(); } }, `${l} (${n})`))),
            h("p", { role: "status" }, affiches.length ? pluriel(affiches.length, "affirmation affichée", "affirmations affichées")
              : filtre === "attention" ? "Rien n'attend votre attention." : "Aucune affirmation dans cet état."),
            livre.chapitres.map((c) => {
              const siennes = affiches.filter((e) => livre.moteur.passage(e.passageId).chapitreId === c.id).sort((a, b) => rang(a) - rang(b));
              return siennes.length > 0 && h("section", null,
                h("h2", null, c.titre),
                h("ul", { class: "affirmations" }, siennes.map((e) => affirmation(livre, e, { lien: true }))),
              );
            }),
          ],
    ];
  });
  return { element, actualiser: (contenu) => contenu && actualiser() };
}
