// Une affirmation, son verdict et ce que l'auteur peut en faire.
/** @import { Enonce } from "../../src/index.js?v=cfd4c63791" */
/** @import { Livre } from "../livre/livre.js?v=cfd4c63791" */
import { decrireFait, etatEnonce } from "../livre/etat.js?v=cfd4c63791";
import { champ, formulaire, h, remplir, signaler, statut, tenter } from "../noyau/dom.js?v=cfd4c63791";
import { lien } from "../noyau/routeur.js?v=cfd4c63791";
import { lancerIa } from "./assistance.js?v=cfd4c63791";

/** @param {Livre} livre @param {Enonce} e @param {{ lien?: boolean }} [o] */
export function affirmation(livre, e, { lien: versPassage } = {}) {
  const { moteur } = livre;
  const { ton, libelle } = etatEnonce(livre, e);
  const v = moteur.verdict(e.id);
  const aJour = v && !v.aReexaminer && !e.obsolete ? v : undefined;
  const element = h("li", { class: ton });
  /** @param {Parameters<typeof moteur.decider>[1]} d */
  const decider = (d) => {
    moteur.decider(e.id, d);
    livre.change();
  };

  /** @param {boolean} ecart */
  const rendre = (ecart) => remplir(element,
    statut(ton, libelle),
    h("p", { class: "citation" }, e.texte),
    e.faits.map((f) => h("small", null, decrireFait(f))),
    aJour?.liens.map((l) => {
      const r = moteur.reference(l.referenceId);
      const source = livre.sources.find((s) => s.id === r.sourceId);
      return h("div", { class: "preuve" },
        h("p", null, l.explication.replace(/« /g, "«\u00a0").replace(/ »/g, "\u00a0»")),
        h("small", null, source ? `${source.nom}${r.localisation?.page !== undefined ? `, page ${r.localisation.page}` : ""} : « ${r.contenu} »` : r.contenu),
      );
    }),
    aJour?.valeur === "sans_reference" && h("p", null, livre.fiction
      ? "Aucun élément confirmé de la bible ne porte sur ce sujet et cette caractéristique."
      : "Aucune preuve confirmée ne porte sur ce sujet et cette caractéristique."),
    aJour?.decision?.motif && h("p", null, `Motif : ${aJour.decision.motif}`),
    e.obsolete && h("p", null, "Cette phrase a changé. Supprimez cette affirmation, puis sélectionnez la nouvelle phrase pour la vérifier."),
    ecart
      ? formulaire({ libelle: "Accepter cet écart", annuler: () => rendre(false), envoyer: ({ motif }) => decider({ type: "ecart_accepte", motif: motif ?? "" }) },
          champ({ libelle: "Pourquoi cet écart est-il voulu ?", nom: "motif", requis: true, max: 2000, aide: "Ex. : le narrateur se trompe." }))
      : h("div", { class: "actions" },
          versPassage && lien(`/livre/${livre.id}/ecrire/${moteur.passage(e.passageId).chapitreId}#${e.passageId}`, { class: "lien" }, "Voir le passage"),
          aJour && !aJour.decision && livre.fiction && aJour.valeur === "contradictoire" && lien(`/livre/${livre.id}/references`, { class: "lien" }, "Mettre à jour la fiche"),
          aJour && !aJour.decision && aJour.valeur !== "compatible" && e.controlable
            && h("button", { class: "lien", onclick: () => lancerIa(livre, { type: "verification", etapes: [{ enonceId: e.id }] }) }, "Demander l'avis de l'IA"),
          !e.obsolete && !aJour && h("button", { class: "lien", onclick: () => void livre.controler([e]).catch(signaler) }, "Vérifier"),
          aJour && !aJour.decision && aJour.valeur === "incertain" && h("button", { class: "lien", onclick: () => tenter(() => decider({ type: "valide" })) }, "Valider"),
          aJour && !aJour.decision && ["contradictoire", "sans_reference", "incertain"].includes(aJour.valeur)
            && h("button", { class: "lien", onclick: () => { rendre(true); element.querySelector("input")?.focus(); } }, "Accepter cet écart"),
          h("button", { class: "lien danger", onclick: () => tenter(() => { moteur.supprimerEnonce(e.id); livre.change(); }) }, "Supprimer l'affirmation"),
        ),
  );
  rendre(false);
  return element;
}
