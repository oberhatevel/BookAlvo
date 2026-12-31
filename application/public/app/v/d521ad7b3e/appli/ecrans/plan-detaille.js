// Plan détaillé d'un chapitre : des sections, des options proposées par l'IA, et le choix de l'auteur.
// Un choix ajoute ses éléments à la bible ; en changer les retire, sauf ceux que l'auteur a retouchés.
// Les paragraphes rédigés pour une section lui restent rattachés : même couleur dans le texte et dans les listes.
/** @import { PlanDetaille, SectionDetaillee } from "../types.d.ts" */
/** @import { Livre } from "../livre/livre.js" */
import { champ, dire, formulaire, h, ouvrirDialogue, pluriel, signaler } from "../noyau/dom.js";
import { couperSection, deplacerSection as rangerSections } from "../livre/sections.js";
import { lancerIa } from "./assistance.js";
import { conseilsPourRedaction } from "./intensite.js";

/** Nombre de couleurs de section ; au-delà, elles reviennent. */
const COULEURS = 6;

/** @param {Livre} livre @param {string} chapitreId @returns {PlanDetaille | undefined} */
export const planDetaille = (livre, chapitreId) => livre.projet.plansDetailles[chapitreId];

/** @param {Livre} livre @param {string} chapitreId @param {PlanDetaille | null} plan */
const enregistrer = (livre, chapitreId, plan) => {
  const { [chapitreId]: _ancien, ...autres } = livre.projet.plansDetailles;
  return livre.modifierProjet({ plansDetailles: plan ? { ...autres, [chapitreId]: plan } : autres });
};

/**
 * Les sections d'un chapitre, avec leur couleur et leurs paragraphes encore présents, dans l'ordre du texte.
 * @param {Livre} livre @param {string} chapitreId
 */
export function sectionsDuChapitre(livre, chapitreId) {
  const rang = new Map(livre.moteur.passagesDuChapitre(livre.id, chapitreId).map((p, i) => [p.id, i]));
  return (planDetaille(livre, chapitreId)?.sections ?? []).map((section, i) => {
    const passageIds = (section.passageIds ?? []).filter((id) => rang.has(id)).sort((a, b) => (rang.get(a) ?? 0) - (rang.get(b) ?? 0));
    return { section, numero: i + 1, couleur: (i % COULEURS) + 1, passageIds, redigee: passageIds.length > 0 };
  });
}

/** Pour l'éditeur : la couleur de chaque paragraphe rattaché. @param {Livre} livre @param {string} chapitreId */
export const couleursDesPassages = (livre, chapitreId) =>
  new Map(sectionsDuChapitre(livre, chapitreId).flatMap((s) => s.passageIds.map((id) => /** @type {[string, number]} */ ([id, s.couleur]))));

/**
 * Garde la proposition de l'IA comme plan détaillé du chapitre. Les fiches déjà créées restent dans la bible.
 * @param {Livre} livre @param {string} chapitreId
 * @param {import("../types.d.ts").Resultats["sections"]["sections"]} sections
 */
export function garderPlan(livre, chapitreId, sections) {
  const id = () => crypto.randomUUID();
  return enregistrer(livre, chapitreId, {
    creeLe: new Date().toISOString(),
    sections: sections.map((s) => ({ id: id(), titre: s.titre, choix: null, fiches: [], passageIds: [], options: s.options.map((o) => ({ id: id(), ...o })) })),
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

/**
 * Rattache des paragraphes à une section, et à elle seule.
 * @param {Livre} livre @param {string} chapitreId @param {string} sectionId @param {string[]} passageIds
 */
export function rattacher(livre, chapitreId, sectionId, passageIds) {
  const actuel = planDetaille(livre, chapitreId);
  if (!actuel?.sections.some((s) => s.id === sectionId)) return Promise.resolve();
  const deplaces = new Set(passageIds);
  return enregistrer(livre, chapitreId, { ...actuel, sections: actuel.sections.map((s) => {
    const restants = (s.passageIds ?? []).filter((id) => !deplaces.has(id));
    return { ...s, passageIds: s.id === sectionId ? [...restants, ...passageIds] : restants };
  }) });
}

/**
 * Ajoute au chapitre le texte rédigé pour une section, à sa place dans l'ordre des sections, et le lui rattache.
 * @param {Livre} livre @param {string} chapitreId @param {string | undefined} sectionId @param {{ texte: string }[]} blocs
 * @returns {Promise<boolean>} vrai si le texte a été rangé dans sa section
 */
export async function ajouterASection(livre, chapitreId, sectionId, blocs) {
  const sections = sectionsDuChapitre(livre, chapitreId);
  const cible = sections.findIndex((s) => s.section.id === sectionId);
  if (cible < 0) {
    livre.ajouterBlocs(chapitreId, blocs);
    return false;
  }
  const rang = new Map(livre.moteur.passagesDuChapitre(livre.id, chapitreId).map((p, i) => [p.id, i]));
  // Après le dernier paragraphe de cette section ou d'une section précédente ; sinon avant la première section suivante déjà rédigée.
  const avant = sections.slice(0, cible + 1).flatMap((s) => s.passageIds).map((id) => rang.get(id) ?? -1);
  const suivant = sections.slice(cible + 1).flatMap((s) => s.passageIds).map((id) => rang.get(id) ?? Infinity);
  const position = avant.length ? Math.max(...avant) + 1 : suivant.length ? Math.min(...suivant) : undefined;
  const ids = livre.ajouterBlocs(chapitreId, blocs, position);
  await rattacher(livre, chapitreId, /** @type {string} */ (sectionId), ids);
  return true;
}

/**
 * Déplace une section dans le plan, et son texte dans le chapitre.
 * @param {Livre} livre @param {string} chapitreId @param {string} sectionId @param {number} versRang
 */
export async function deplacerSection(livre, chapitreId, sectionId, versRang) {
  livre.vider();
  const actuel = planDetaille(livre, chapitreId);
  const range = actuel && rangerSections(actuel.sections, livre.moteur.passagesDuChapitre(livre.id, chapitreId).map((p) => p.id), sectionId, versRang);
  if (!actuel || !range) return;
  range.ordre.forEach((id, position) => livre.moteur.deplacerPassage(id, chapitreId, position));
  livre.texteModifie();
  await enregistrer(livre, chapitreId, { ...actuel, sections: range.sections });
  const titre = actuel.sections.find((s) => s.id === sectionId)?.titre ?? "";
  dire(`Section « ${titre} » déplacée en position ${range.sections.findIndex((s) => s.id === sectionId) + 1}${range.sections.find((s) => s.id === sectionId)?.passageIds?.length ? ", avec son texte" : ""}.`);
}

/**
 * « *** » puis Entrée dans le texte : une section s'ouvre à ce paragraphe, à renommer ensuite dans le plan.
 * @param {Livre} livre @param {string} chapitreId @param {string} passageId
 */
export async function sectionDepuis(livre, chapitreId, passageId) {
  livre.vider();
  const actuel = planDetaille(livre, chapitreId) ?? { creeLe: new Date().toISOString(), sections: [] };
  const option = { id: crypto.randomUUID(), titre: "Votre idée", resume: "", elements: [] };
  /** @type {SectionDetaillee} */
  const nouvelle = { id: crypto.randomUUID(), titre: "Nouvelle section", options: [option], choix: option.id, fiches: [], passageIds: [] };
  const sections = couperSection(actuel.sections, livre.moteur.passagesDuChapitre(livre.id, chapitreId).map((p) => p.id), passageId, nouvelle);
  if (!sections) return;
  await enregistrer(livre, chapitreId, { ...actuel, sections });
  dire(`Section ${sections.findIndex((s) => s.id === nouvelle.id) + 1} créée ici. Son titre se change dans le plan détaillé, à droite.`);
}

/** @param {Livre} livre @param {string} chapitreId @param {string} sectionId @param {string} titre */
export async function renommerSection(livre, chapitreId, sectionId, titre) {
  const actuel = planDetaille(livre, chapitreId);
  const propre = titre.trim().slice(0, 255);
  if (!actuel || !propre || actuel.sections.find((s) => s.id === sectionId)?.titre === propre) return;
  await enregistrer(livre, chapitreId, { ...actuel, sections: actuel.sections.map((s) => (s.id === sectionId ? { ...s, titre: propre } : s)) });
}

/** @param {Livre} livre @param {string} chapitreId @param {string | null} apresId la section après laquelle insérer ; à la fin sinon */
export function insererSection(livre, chapitreId, apresId) {
  ouvrirDialogue({ titre: "Nouvelle section" }, (fermer) => formulaire({
    libelle: "Ajouter la section",
    annuler: fermer,
    envoyer: async (d) => {
      const titre = (d["titre"] ?? "").trim();
      const resume = (d["resume"] ?? "").trim();
      const option = { id: crypto.randomUUID(), titre: "Votre idée", resume: resume || titre, elements: [] };
      /** @type {SectionDetaillee} */
      const section = { id: crypto.randomUUID(), titre, options: [option], choix: option.id, fiches: [], passageIds: [] };
      const actuel = planDetaille(livre, chapitreId) ?? { creeLe: new Date().toISOString(), sections: [] };
      const rang = actuel.sections.findIndex((s) => s.id === apresId);
      const sections = [...actuel.sections];
      sections.splice(rang < 0 ? sections.length : rang + 1, 0, section);
      await enregistrer(livre, chapitreId, { ...actuel, sections });
      fermer();
    },
  },
    champ({ libelle: "Titre de la section", nom: "titre", requis: true, max: 255 }),
    champ({ libelle: "Ce qui s'y passe", nom: "resume", lignes: 3, max: 1500, aide: "Facultatif. Sert de consigne si vous demandez à l'IA de rédiger cette section." }),
  ));
}

/** @param {Livre} livre @param {string} chapitreId @param {SectionDetaillee} section @param {boolean} redigee */
function supprimerSection(livre, chapitreId, section, redigee) {
  const actuel = planDetaille(livre, chapitreId);
  if (!actuel) return;
  const suite = redigee ? " Son texte reste dans le chapitre, sans couleur de section." : "";
  if (!confirm(`Supprimer la section « ${section.titre} » ?${suite} Les fiches ajoutées à la bible sont gardées.`)) return;
  void enregistrer(livre, chapitreId, { ...actuel, sections: actuel.sections.filter((s) => s.id !== section.id) }).catch(signaler);
}

/** Ce qui change l'affichage des sections. @param {Livre} livre @param {string} chapitreId */
export const clePlan = (livre, chapitreId) => JSON.stringify([
  planDetaille(livre, chapitreId) ?? null, !!livre.projet.planValideLe, livre.moteur.references(livre.id).map((r) => [r.id, r.statut]),
  sectionsDuChapitre(livre, chapitreId).map((s) => s.passageIds),
]);

/** Pastille de la couleur d'une section. @param {number} couleur */
export const pastilleSection = (couleur) => h("span", { class: `pastille-section couleur-${couleur}`, "aria-hidden": "true" });

/**
 * Le bloc affiché dans « Rédiger ».
 * @param {Livre} livre @param {string} chapitreId @param {(passageId: string) => void} montrer
 */
export function blocPlanDetaille(livre, chapitreId, montrer) {
  const plan = planDetaille(livre, chapitreId);
  const demander = () => {
    if (plan?.sections.length && !confirm("Un nouveau plan détaillé remplacera celui-ci, vos choix et les couleurs du texte. Les fiches déjà ajoutées à la bible et le texte écrit seront gardés. Continuer ?")) return;
    livre.vider();
    lancerIa(livre, { type: "sections", etapes: [{ chapitreId }] });
  };
  const confirmees = new Set(livre.moteur.references(livre.id).filter((r) => r.statut === "confirmee").map((r) => r.id));
  const sections = sectionsDuChapitre(livre, chapitreId);
  const deplacer = (/** @type {string} */ id, /** @type {number} */ rang) => void deplacerSection(livre, chapitreId, id, rang).catch(signaler);
  // Glisser-déposer : la poignée rend la section saisissable ; on la lâche sur une autre, au-dessus ou au-dessous de son milieu.
  /** @type {string | undefined} */
  let saisie;
  const nettoyer = (/** @type {Element | null | undefined} */ liste) => liste?.querySelectorAll(".depot-avant, .depot-apres").forEach((x) => x.classList.remove("depot-avant", "depot-apres"));
  return h("section", { class: "plan-detaille" },
    h("h2", null, "Plan détaillé du chapitre"),
    !plan && h("p", { class: "note" }, "L'IA propose des sections, avec plusieurs options pour chacune. Vous choisissez, puis vous rédigez section par section."),
    plan && h("ol", { class: "sections-detaillees" }, sections.map(({ section: s, numero, couleur, passageIds, redigee }) => {
      const retenue = s.options.find((o) => o.id === s.choix);
      /** @param {string | null} id */
      const changer = (id) => void choisir(livre, chapitreId, s.id, id).catch(signaler);
      const premier = passageIds[0];
      // Une section rédigée se replie : le travail est fait, il reste à le retrouver dans le texte.
      const rang = numero - 1;
      // Le titre se modifie sur place : un clic sur le crayon, Entrée pour valider, Échap pour renoncer.
      const titreSection = (/** @type {SectionDetaillee} */ section, /** @type {number} */ n) => {
        let titre = section.titre;
        const texte = h("span", { class: "titre-section" }, `${n}. ${titre}`);
        const crayon = h("button", { class: "lien renommer", type: "button", "aria-label": `Renommer la section ${n}`, title: "Renommer la section", onclick: (/** @type {Event} */ e) => {
          e.preventDefault();
          const champ = /** @type {HTMLInputElement} */ (h("input", { type: "text", value: titre, maxlength: 255, "aria-label": `Titre de la section ${n}` }));
          let fini = false;
          const finir = (/** @type {boolean} */ garder) => {
            if (fini) return;
            fini = true;
            const saisi = champ.value.trim();
            if (garder && saisi && saisi !== titre) {
              titre = saisi.slice(0, 255);
              texte.textContent = `${n}. ${titre}`;
              void renommerSection(livre, chapitreId, section.id, titre).catch(signaler);
            }
            zone.replaceChildren(texte, crayon);
            if (garder) crayon.focus();
          };
          champ.onclick = (x) => x.preventDefault();
          champ.onkeydown = (x) => {
            // L'espace et Entrée ne doivent pas replier la section.
            x.stopPropagation();
            if (x.key === "Enter") { x.preventDefault(); finir(true); }
            if (x.key === "Escape") { x.preventDefault(); finir(false); }
          };
          champ.onkeyup = (x) => x.preventDefault();
          champ.onblur = () => finir(true);
          zone.replaceChildren(champ);
          champ.focus();
          champ.select();
        } }, "✎");
        const zone = h("span", { class: "zone-titre" }, texte, crayon);
        return zone;
      };
      const li = h("li", {
        class: `couleur-${couleur}`,
        ondragstart: (/** @type {DragEvent} */ e) => {
          saisie = s.id;
          e.dataTransfer?.setData("text/plain", s.titre);
          if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
          li.classList.add("saisie");
        },
        ondragend: () => { saisie = undefined; li.draggable = false; li.classList.remove("saisie"); nettoyer(li.parentElement); },
        ondragover: (/** @type {DragEvent} */ e) => {
          if (!saisie || saisie === s.id) return;
          e.preventDefault();
          const bas = e.clientY > li.getBoundingClientRect().top + li.offsetHeight / 2;
          nettoyer(li.parentElement);
          li.classList.add(bas ? "depot-apres" : "depot-avant");
        },
        ondrop: (/** @type {DragEvent} */ e) => {
          e.preventDefault();
          const depart = sections.findIndex((x) => x.section.id === saisie);
          if (!saisie || depart < 0 || saisie === s.id) return;
          const bas = li.classList.contains("depot-apres");
          nettoyer(li.parentElement);
          // La section saisie quitte d'abord sa place : les rangs qui la suivent reculent d'un cran.
          const cible = (bas ? rang + 1 : rang) - (depart < rang ? 1 : 0);
          deplacer(saisie, cible);
        },
      }, h("details", { open: !redigee },
        h("summary", null,
          sections.length > 1 && h("span", { class: "poignee", title: "Glisser pour déplacer la section", "aria-hidden": "true",
            onpointerdown: () => { li.draggable = true; }, onpointerup: () => { li.draggable = false; }, onclick: (/** @type {Event} */ e) => e.preventDefault() }, "⠿"),
          pastilleSection(couleur), titreSection(s, numero), redigee && h("small", null, "Rédigée")),
        h("fieldset", { class: "cases options-section" },
          h("legend", { class: "masque" }, `Options de la section ${numero}`),
          s.options.map((o) => h("label", null,
            h("input", { type: "radio", name: `section-${s.id}`, checked: o.id === s.choix, onchange: () => changer(o.id) }),
            h("span", null, h("strong", null, o.titre), " ", o.resume,
              o.elements.length > 0 && h("small", null, `Ajoute à la bible : ${o.elements.map((e) => e.contenu).join(" ; ")}`)))),
          h("label", null, h("input", { type: "radio", name: `section-${s.id}`, checked: !retenue, onchange: () => changer(null) }), h("span", null, "Pas encore choisi")),
        ),
        h("p", { class: "actions" },
          retenue && !redigee && h("button", {
            class: "discret",
            onclick: () => {
              livre.vider();
              lancerIa(livre, {
                type: livre.projet.planValideLe ? "chapitre" : "extrait",
                // Lancée depuis le plan, la rédaction rejoint sa section dès qu'elle est prête.
                aussitot: async (g) => {
                  const resultats = g.etapes.map((e) => /** @type {import("../types.d.ts").Resultats["redaction"] | undefined} */ (e.resultat));
                  const manques = resultats.flatMap((r) => r?.manques ?? []).length;
                  const rangee = await ajouterASection(livre, chapitreId, s.id, resultats.flatMap((r) => r?.paragraphes ?? []).map(({ texte }) => ({ texte })));
                  return `${rangee ? "Texte ajouté à sa place, dans la couleur de sa section." : "Texte ajouté à la fin du chapitre."}${manques ? ` ${pluriel(manques, "information manquante", "informations manquantes")} : voir « Assistance IA ».` : ""} Vérifiez les affirmations.`;
                },
                etapes: [{ chapitreId, sectionId: s.id, conseils: conseilsPourRedaction(livre, chapitreId), section: `${s.titre} : ${retenue.titre}. ${retenue.resume}`.slice(0, 2000), referenceIds: s.fiches.map((f) => f.id).filter((id) => confirmees.has(id)) }],
              });
            },
          }, `Rédiger la section ${numero}`),
          // À la main : un paragraphe vide, rangé à la place de la section et dans sa couleur, où le curseur se pose.
          !redigee && h("button", {
            class: "discret", "aria-label": `Écrire moi-même la section ${numero}`,
            onclick: () => void ajouterASection(livre, chapitreId, s.id, [{ texte: "" }]).then(() => {
              const id = sectionsDuChapitre(livre, chapitreId).find((x) => x.section.id === s.id)?.passageIds.at(-1);
              if (id) requestAnimationFrame(() => montrer(id));
              dire("Écrivez : ce paragraphe et ceux que vous ajouterez à sa suite appartiennent à cette section.");
            }, signaler),
          }, "Écrire moi-même"),
          premier && h("button", { class: "lien", onclick: () => montrer(premier) }, "Voir dans le texte"),
          h("button", { class: "lien", onclick: () => insererSection(livre, chapitreId, s.id) }, "Insérer une section après"),
          sections.length > 1 && h("button", { class: "lien", disabled: rang === 0, "aria-label": `Monter la section ${numero}`, onclick: () => deplacer(s.id, rang - 1) }, "Monter"),
          sections.length > 1 && h("button", { class: "lien", disabled: rang === sections.length - 1, "aria-label": `Descendre la section ${numero}`, onclick: () => deplacer(s.id, rang + 1) }, "Descendre"),
          h("button", { class: "lien danger", onclick: () => supprimerSection(livre, chapitreId, s, redigee) }, "Supprimer la section")),
      ));
      return li;
    })),
    h("p", { class: "actions" },
      h("button", { class: plan ? "discret" : "", onclick: demander }, plan ? "Proposer un autre plan détaillé" : "Proposer un plan détaillé"),
      h("button", { class: "discret", onclick: () => insererSection(livre, chapitreId, null) }, "Ajouter une section")),
  );
}
