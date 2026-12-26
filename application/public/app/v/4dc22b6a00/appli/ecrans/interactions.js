// Rubrique « Interactions » de la bible : qui croise qui, combien de fois, et où. Calculé sur le texte, sans IA.
/** @import { Livre } from "../livre/livre.js" */
import { interactions } from "../livre/interactions.js";
import { h, pluriel, remplir } from "../noyau/dom.js";
import { lien as lienInterne } from "../noyau/routeur.js";

const nomDe = (/** @type {import("../types.d.ts").Personnage} */ p) => [p.prenom, p.nom].filter(Boolean).join(" ");

/** @param {Livre} livre */
export function paragraphesDuLivre(livre) {
  return livre.chapitres.flatMap((c) => livre.moteur.passagesDuChapitre(livre.id, c.id)
    .filter((p) => p.forme?.style !== "image" && p.texte.trim()).map((p) => ({ id: p.id, chapitreId: c.id, texte: p.texte })));
}

/** @param {Livre} livre */
export function sectionInteractions(livre) {
  if (livre.projet.personnages.length < 2) return null;
  const liste = interactions(livre.projet.personnages, paragraphesDuLivre(livre));
  const numero = (/** @type {string} */ chapitreId) => livre.chapitres.findIndex((c) => c.id === chapitreId) + 1;
  return h("section", { class: "interactions" },
    h("h2", null, "Interactions"),
    h("p", { class: "note" }, "Les personnages cités dans un même paragraphe, relevés dans votre texte par leur prénom ou leur nom. Un pronom ou un surnom n'est pas reconnu."),
    !liste.length && h("p", { class: "note" }, "Aucun paragraphe ne cite encore deux personnages ensemble."),
    h("ul", { class: "fiches" }, liste.map(({ a, b, echanges }) => {
      const chapitres = [...new Set(echanges.map((e) => e.chapitreId))];
      const [premier, dernier] = [echanges[0], echanges.at(-1)];
      // Le dernier échange d'abord ; les flèches remontent ou redescendent le fil du livre.
      let rang = echanges.length - 1;
      const vue = h("div", { class: "echange" });
      const montrer = () => {
        const e = echanges[rang];
        if (!e) return;
        const texte = livre.moteur.passage(e.passageId).texte;
        const chapitre = livre.chapitres.find((c) => c.id === e.chapitreId);
        remplir(vue,
          h("p", { class: "position", role: "status" }, rang === echanges.length - 1 ? "Dernier échange" : rang === 0 ? "Premier échange" : `Échange ${rang + 1}`,
            ` sur ${echanges.length} · chapitre ${numero(e.chapitreId)}${chapitre ? ` « ${chapitre.titre} »` : ""}`),
          h("blockquote", null, texte.length > 320 ? `${texte.slice(0, 320).trimEnd()}…` : texte),
          h("p", { class: "actions" },
            h("button", { type: "button", class: "discret", disabled: rang === 0, "aria-label": `Échange précédent entre ${nomDe(a)} et ${nomDe(b)}`, onclick: () => { rang--; montrer(); } }, "‹ Précédent"),
            h("button", { type: "button", class: "discret", disabled: rang === echanges.length - 1, "aria-label": `Échange suivant entre ${nomDe(a)} et ${nomDe(b)}`, onclick: () => { rang++; montrer(); } }, "Suivant ›"),
            lienInterne(`/livre/${livre.id}/ecrire/${e.chapitreId}#${e.passageId}`, { class: "bouton discret" }, "Ouvrir ce paragraphe")));
      };
      montrer();
      return h("li", null,
        h("h3", null, nomDe(a), h("span", { "aria-label": "et" }, " ↔ "), nomDe(b)),
        h("p", null, `${pluriel(echanges.length, "paragraphe")} en commun, dans ${pluriel(chapitres.length, "chapitre")}`,
          premier && dernier && chapitres.length > 1 ? ` : du chapitre ${numero(premier.chapitreId)} au chapitre ${numero(dernier.chapitreId)}.` : "."),
        vue);
    })));
}
