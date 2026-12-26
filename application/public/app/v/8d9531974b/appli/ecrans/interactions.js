// Rubrique « Interactions » de la bible : qui interagit avec qui, où, et où en est chaque relation.
// Le relevé est fait par l'IA, à la demande et chapitre par chapitre ; l'auteur le garde ou non.
/** @import { Livre } from "../livre/livre.js" */
/** @import { Personnage } from "../types.d.ts" */
import { champ, date, dire, formulaire, h, ouvrirDialogue, pluriel, remplir, signaler } from "../noyau/dom.js";
import { lien as lienInterne } from "../noyau/routeur.js";
import { lancerIa } from "./assistance.js";

const nomDe = (/** @type {Personnage} */ p) => [p.prenom, p.nom].filter(Boolean).join(" ");

/** @param {Livre} livre */
export function sectionInteractions(livre) {
  const fiches = new Map(livre.projet.personnages.map((p) => [p.id, p]));
  if (fiches.size < 2) return null;
  const releves = livre.projet.interactions ?? {};
  const numero = (/** @type {string} */ chapitreId) => livre.chapitres.findIndex((c) => c.id === chapitreId) + 1;
  const ecrits = livre.chapitres.filter((c) => livre.mots(c.id) > 0);
  const aRelever = ecrits.filter((c) => !releves[c.id]);

  // Une carte par paire, sur tout le livre : ses échanges dans l'ordre du texte, et l'état de la relation chapitre après chapitre.
  /** @type {Map<string, { a: Personnage, b: Personnage, echanges: { chapitreId: string, passageId: string, resume: string, ligne: { resume: string } }[], relations: { chapitreId: string, resume: string, ligne: { resume: string } }[] }>} */
  const paires = new Map();
  const paire = (/** @type {string} */ idA, /** @type {string} */ idB) => {
    const [a, b] = [fiches.get(idA), fiches.get(idB)];
    if (!a || !b) return undefined;
    const cle = `${idA}|${idB}`;
    if (!paires.has(cle)) paires.set(cle, { a, b, echanges: [], relations: [] });
    return paires.get(cle);
  };
  for (const chapitre of livre.chapitres) {
    const releve = releves[chapitre.id];
    if (!releve) continue;
    const rang = new Map(livre.moteur.passagesDuChapitre(livre.id, chapitre.id).map((p, i) => [p.id, i]));
    // Un paragraphe supprimé depuis le relevé n'a plus d'échange à montrer.
    for (const e of releve.echanges.filter((x) => rang.has(x.passageId)).sort((x, y) => (rang.get(x.passageId) ?? 0) - (rang.get(y.passageId) ?? 0))) {
      paire(e.a, e.b)?.echanges.push({ chapitreId: chapitre.id, passageId: e.passageId, resume: e.resume, ligne: e });
    }
    for (const r of releve.relations) paire(r.a, r.b)?.relations.push({ chapitreId: chapitre.id, resume: r.resume, ligne: r });
  }
  /** L'auteur corrige un résumé de l'IA ; vide, la ligne est retirée. @param {string} chapitreId @param {"echanges" | "relations"} sorte @param {{ resume: string }} ligne @param {string} titre */
  const corriger = (chapitreId, sorte, ligne, titre) => ouvrirDialogue({ titre }, (fermer) => formulaire({
    libelle: "Enregistrer",
    annuler: fermer,
    envoyer: async ({ resume = "" }) => {
      const releve = releves[chapitreId];
      if (!releve) return fermer();
      const texte = resume.trim();
      const lignes = /** @type {{ resume: string }[]} */ (releve[sorte]).flatMap((x) => (x !== ligne ? [x] : texte ? [{ ...x, resume: texte }] : []));
      await livre.modifierProjet({ interactions: { ...releves, [chapitreId]: { ...releve, [sorte]: lignes } } }).catch(signaler);
      dire(texte ? "Résumé modifié." : "Ligne retirée du relevé.");
      fermer();
    },
  },
    champ({ libelle: "Résumé", nom: "resume", lignes: 4, max: sorte === "relations" ? 2000 : 1000, valeur: ligne.resume, aide: "Videz le champ pour retirer cette ligne. Un nouveau relevé par l'IA remplace vos corrections dans ce chapitre." })));

  const liste = [...paires.values()].filter((p) => p.echanges.length > 0 || p.relations.length > 0).sort((x, y) => y.echanges.length - x.echanges.length);
  const dernier = Object.values(releves).map((r) => r.analyseLe).sort().at(-1);
  const relever = (/** @type {typeof ecrits} */ chapitres) => lancerIa(livre, { type: "interactions", etapes: chapitres.map((c) => ({ chapitreId: c.id })) });

  return h("section", { class: "interactions" },
    h("div", { class: "entete" },
      h("h2", null, "Interactions"),
      h("div", { class: "actions" },
        aRelever.length > 0 && aRelever.length < ecrits.length && h("button", { class: "discret", onclick: () => relever(aRelever) }, `Relever ${pluriel(aRelever.length, "nouveau chapitre", "nouveaux chapitres")}`),
        h("button", { class: "discret", disabled: ecrits.length === 0, onclick: () => relever(ecrits) }, dernier ? "Refaire le relevé du livre" : "Relever avec l'IA"))),
    h("p", { class: "note" }, dernier
      ? `Relevé par l'IA dans ${pluriel(Object.keys(releves).filter((id) => numero(id) > 0).length, "chapitre")}, le dernier le ${date(dernier)}. Il ne suit pas vos modifications : refaites-le après avoir retravaillé un chapitre.`
      : "L'IA relit vos chapitres, relève qui interagit avec qui, même désigné par un pronom ou un surnom, et résume chaque relation. Le coût s'affiche avant l'envoi."),
    dernier && !liste.length && h("p", { class: "note" }, "Aucune interaction relevée entre vos personnages."),
    h("ul", { class: "fiches" }, liste.map(({ a, b, echanges, relations }) => {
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
          h("p", null, h("strong", null, e.resume), " ", h("button", { type: "button", class: "lien", "aria-label": "Modifier le résumé de cet échange", onclick: () => corriger(e.chapitreId, "echanges", e.ligne, `Échange entre ${nomDe(a)} et ${nomDe(b)}`) }, "Modifier")),
          h("blockquote", null, texte.length > 320 ? `${texte.slice(0, 320).trimEnd()}…` : texte),
          h("p", { class: "actions" },
            h("button", { type: "button", class: "discret", disabled: rang === 0, "aria-label": `Échange précédent entre ${nomDe(a)} et ${nomDe(b)}`, onclick: () => { rang--; montrer(); } }, "‹ Précédent"),
            h("button", { type: "button", class: "discret", disabled: rang === echanges.length - 1, "aria-label": `Échange suivant entre ${nomDe(a)} et ${nomDe(b)}`, onclick: () => { rang++; montrer(); } }, "Suivant ›"),
            lienInterne(`/livre/${livre.id}/ecrire/${e.chapitreId}#${e.passageId}`, { class: "bouton discret" }, "Ouvrir ce paragraphe")));
      };
      montrer();
      return h("li", null,
        h("h3", null, nomDe(a), h("span", { "aria-label": "et" }, " ↔ "), nomDe(b)),
        relations.length > 0 && h("dl", { class: "relation" }, relations.map((r) => h("div", null, h("dt", null, `Chapitre ${numero(r.chapitreId)}`), h("dd", null, r.resume, " ", h("button", { type: "button", class: "lien", "aria-label": `Modifier le résumé du chapitre ${numero(r.chapitreId)} entre ${nomDe(a)} et ${nomDe(b)}`, onclick: () => corriger(r.chapitreId, "relations", r.ligne, `${nomDe(a)} ↔ ${nomDe(b)}, chapitre ${numero(r.chapitreId)}`) }, "Modifier"))))),
        echanges.length > 0 && vue);
    })));
}
