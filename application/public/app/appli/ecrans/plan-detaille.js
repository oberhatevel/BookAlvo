// Plan détaillé d'un chapitre : des sections, des options proposées par l'IA, et le choix de l'auteur.
// Un choix ajoute ses éléments à la bible ; en changer les retire, sauf ceux que l'auteur a retouchés.
/** @import { PlanDetaille, SectionDetaillee } from "../types.d.ts" */
/** @import { Livre } from "../livre/livre.js?v=77346ee7af" */
import { dire, h, pluriel, signaler } from "../noyau/dom.js?v=77346ee7af";
import { lancerIa } from "./assistance.js?v=77346ee7af";

/** @param {Livre} livre @param {string} chapitreId @returns {PlanDetaille | undefined} */
export const planDetaille = (livre, chapitreId) => livre.projet.plansDetailles[chapitreId];

/** @param {Livre} livre @param {string} chapitreId @param {PlanDetaille | null} plan */
const enregistrer = (livre, chapitreId, plan) => {
  const { [chapitreId]: _ancien, ...autres } = livre.projet.plansDetailles;
  return livre.modifierProjet({ plansDetailles: plan ? { ...autres, [chapitreId]: plan } : autres });
};

/**
 * Garde la proposition de l'IA comme plan détaillé du chapitre. Les fiches déjà créées restent dans la bible.
 * @param {Livre} livre @param {string} chapitreId
 * @param {import("../types.d.ts").Resultats["sections"]["sections"]} sections
 */
export function garderPlan(livre, chapitreId, sections) {
  const id = () => crypto.randomUUID();
  return enregistrer(livre, chapitreId, {
    creeLe: new Date().toISOString(),
    sections: sections.map((s) => ({ id: id(), titre: s.titre, choix: null, fiches: [], options: s.options.map((o) => ({ id: id(), ...o })) })),
  });
}

/**
 * Applique un choix, ou le retire (null). Met la bible à jour en conséquence.
 * @param {Livre} livre @param {string} chapitreId @param {string} sectionId @param {string | null} optionId
 */
export async function choisir(livre, chapitreId, sectionId, optionId) {
  const actuel = planDetaille(livre, chapitreId);
  const section = actuel?.sections.find((s) => s.id === sectionId);
  if (!actuel || !section || section.choix === optionId) return;
  livre.vider();
  const { moteur } = livre;
  const connues = new Map(moteur.references(livre.id).map((r) => [r.id, r]));
  let retirees = 0;
  let gardees = 0;
  for (const fiche of section.fiches) {
    const reference = connues.get(fiche.id);
    if (!reference || reference.statut === "retiree") continue;
    // Une fiche retouchée par l'auteur est devenue la sienne : elle reste.
    if (reference.contenu !== fiche.contenu) gardees++;
    else {
      moteur.retirerReference(fiche.id);
      retirees++;
    }
  }
  const option = section.options.find((o) => o.id === optionId);
  const presentes = new Set(moteur.references(livre.id).filter((r) => r.statut !== "retiree").map((r) => r.contenu));
  const fiches = (option?.elements ?? []).filter((e) => !presentes.has(e.contenu)).map((e) => {
    const proposee = moteur.ajouterReference(livre.id, { type: e.type, contenu: e.contenu, faits: [], statut: "proposee" });
    // Le choix de l'auteur vaut confirmation : la fiche peut servir à la rédaction.
    moteur.confirmerReference(proposee.id);
    return { id: proposee.id, contenu: e.contenu };
  });
  if (retirees || fiches.length) livre.change();
  /** @type {PlanDetaille} */
  const plan = { ...actuel, sections: actuel.sections.map((s) => (s.id === sectionId ? { ...s, choix: option?.id ?? null, fiches } : s)) };
  await enregistrer(livre, chapitreId, plan);
  dire([
    option ? `Choix retenu : ${option.titre}.` : "Choix retiré.",
    fiches.length ? `${pluriel(fiches.length, "fiche ajoutée", "fiches ajoutées")} à la bible.` : "",
    retirees ? `${pluriel(retirees, "fiche retirée", "fiches retirées")} : ce qui s'y appuyait est à revoir.` : "",
    gardees ? `${pluriel(gardees, "fiche modifiée par vous a été gardée", "fiches modifiées par vous ont été gardées")}.` : "",
  ].filter(Boolean).join(" "));
}

/** Ce qui change l'affichage du bloc. @param {Livre} livre @param {string} chapitreId */
export const clePlan = (livre, chapitreId) => JSON.stringify([planDetaille(livre, chapitreId) ?? null, !!livre.projet.planValideLe, livre.moteur.references(livre.id).map((r) => [r.id, r.statut])]);

/** Le bloc affiché dans « Rédiger ». @param {Livre} livre @param {string} chapitreId */
export function blocPlanDetaille(livre, chapitreId) {
  const plan = planDetaille(livre, chapitreId);
  const demander = () => {
    if (plan?.sections.some((s) => s.choix) && !confirm("Un nouveau plan détaillé remplacera celui-ci et vos choix. Les fiches déjà ajoutées à la bible seront gardées. Continuer ?")) return;
    livre.vider();
    lancerIa(livre, { type: "sections", etapes: [{ chapitreId }] });
  };
  const confirmees = new Set(livre.moteur.references(livre.id).filter((r) => r.statut === "confirmee").map((r) => r.id));
  /** @param {SectionDetaillee} s @param {number} i */
  const section = (s, i) => {
    const retenue = s.options.find((o) => o.id === s.choix);
    /** @param {string | null} id */
    const changer = (id) => void choisir(livre, chapitreId, s.id, id).catch(signaler);
    return h("li", null,
      h("fieldset", { class: "cases options-section" },
        h("legend", null, `${i + 1}. ${s.titre}`),
        s.options.map((o) => h("label", null,
          h("input", { type: "radio", name: `section-${s.id}`, checked: o.id === s.choix, onchange: () => changer(o.id) }),
          h("span", null, h("strong", null, o.titre), " ", o.resume,
            o.elements.length > 0 && h("small", null, `Ajoute à la bible : ${o.elements.map((e) => e.contenu).join(" ; ")}`)))),
        h("label", null, h("input", { type: "radio", name: `section-${s.id}`, checked: !retenue, onchange: () => changer(null) }), h("span", null, "Pas encore choisi")),
      ),
      retenue && h("p", { class: "actions" }, h("button", {
        class: "discret",
        onclick: () => {
          livre.vider();
          lancerIa(livre, {
            type: livre.projet.planValideLe ? "chapitre" : "extrait",
            etapes: [{ chapitreId, section: `${s.titre} : ${retenue.titre}. ${retenue.resume}`.slice(0, 2000), referenceIds: s.fiches.map((f) => f.id).filter((id) => confirmees.has(id)) }],
          });
        },
      }, `Rédiger la section ${i + 1}`)),
    );
  };
  return h("section", { class: "plan-detaille" },
    h("h2", null, "Plan détaillé du chapitre"),
    !plan && h("p", { class: "note" }, "L'IA propose des sections, avec plusieurs options pour chacune. Vous choisissez, puis vous rédigez section par section."),
    plan && h("ol", { class: "fiches" }, plan.sections.map(section)),
    h("p", { class: "actions" },
      h("button", { class: plan ? "discret" : "", onclick: demander }, plan ? "Proposer un autre plan détaillé" : "Proposer un plan détaillé"),
      plan && h("button", { class: "lien", onclick: () => { if (confirm("Supprimer ce plan détaillé ? Les fiches ajoutées à la bible seront gardées.")) void enregistrer(livre, chapitreId, null).catch(signaler); } }, "Supprimer ce plan")),
  );
}
