// Écrire : le chapitre, son éditeur, et le panneau de contrôle, de rédaction et d'historique.
/** @import { Fait } from "../../src/index.js?v=4e52a31260" */
/** @import { Enfant } from "../noyau/dom.js?v=4e52a31260" */
/** @import { Selection, VersionPassage, Vue } from "../types.d.ts" */
/** @import { Livre } from "../livre/livre.js?v=4e52a31260" */
import { api } from "../api.js?v=4e52a31260";
import { creerEditeur } from "../editeur/editeur.js?v=4e52a31260";
import { decrireFait } from "../livre/etat.js?v=4e52a31260";
import { champ, date, dire, formulaire, h, nombre, ouvrirDialogue, ouvrirMenu, pluriel, remplir, signaler, tenter, zone } from "../noyau/dom.js?v=4e52a31260";
import { lien, naviguer } from "../noyau/routeur.js?v=4e52a31260";
import { affirmation } from "./affirmation.js?v=4e52a31260";
import { lancerIa } from "./assistance.js?v=4e52a31260";
import { champsFait, lireFait } from "./champs-fait.js?v=4e52a31260";
import { ETATS } from "./plan.js?v=4e52a31260";
import { blocPlanDetaille, clePlan, couleursDesPassages, pastilleSection, rattacher, sectionsDuChapitre } from "./plan-detaille.js?v=4e52a31260";
import { ouvrirRoue, pictoAlvo } from "./roue.js?v=4e52a31260";
import { panneauIntensite } from "./intensite.js?v=4e52a31260";

const INTENTIONS = { plus_clair: "Plus clair", plus_court: "Plus court", plus_vivant: "Plus vivant", plus_soutenu: "Plus soutenu" };
const PANNEAUX = /** @type {const} */ ({ verifier: "Vérifier", rediger: "Rédiger", historique: "Historique", notes: "Bloc-notes", intensite: "Intensité" });
const sansDialogue = () => !document.querySelector("dialog[open]");

/** @param {Livre} livre @returns {Vue} */
export function ecrire(livre) {
  const element = h("main");
  /** @type {keyof typeof PANNEAUX} */
  let panneau = "verifier";
  let concentration = false;
  /** @type {ReturnType<typeof atelier> | undefined} */
  let courant;

  const touche = (/** @type {KeyboardEvent} */ e) => {
    if (e.key !== "Escape" || !sansDialogue() || !courant) return;
    courant.fermerVolets();
    if (concentration) courant.concentrer(false);
  };
  addEventListener("keydown", touche);

  /** @param {string | undefined} chapitreId */
  function aller(chapitreId) {
    const premier = livre.chapitres[0];
    if (!premier) {
      courant?.fermer();
      courant = undefined;
      element.className = "page";
      return remplir(element, h("h1", null, "Écrire"),
        h("div", { class: "vide" }, h("p", null, "Votre livre n'a pas encore de chapitre. ", lien(`/livre/${livre.id}/plan`, null, "Commencer par le plan"))));
    }
    if (!livre.chapitres.some((c) => c.id === chapitreId)) return naviguer(`/livre/${livre.id}/ecrire/${premier.id}`, { remplacer: true });
    if (courant?.chapitreId !== chapitreId) courant?.fermer();
    const ouvert = /** @type {NonNullable<typeof courant>} */ (courant?.chapitreId === chapitreId ? courant : atelier(/** @type {string} */ (chapitreId)));
    courant = ouvert;
    ouvert.montrer(decodeURIComponent(location.hash.slice(1)));
  }

  /** @param {string} chapitreId */
  function atelier(chapitreId) {
    /** @type {Selection} */
    let selection = { passageId: null, texte: "", debut: 0 };
    /** @type {string | null} paragraphe du curseur, s'il est bien dans ce chapitre */
    let passageId = null;
    let cibleMontree = "";
    /** @type {(() => void) | undefined} */
    let fermerPanneau;
    /** @type {((contenu: boolean) => void) | undefined} */
    let actualiserPanneau;
    /** @type {HTMLButtonElement | undefined} */
    let boutonSelection;

    // --- Volets : colonnes sur grand écran, panneaux refermables sur petit écran ---
    /** @param {string} nom @param {"gauche" | "droite"} cote @param {HTMLElement} declencheur @param {...Enfant} enfants */
    const volet = (nom, cote, declencheur, ...enfants) => {
      const voile = h("div", { class: `voile ${cote}`, onclick: () => basculer(false) });
      const aside = h("aside", { class: `colonne ${cote}`, "aria-label": nom },
        h("header", null, h("h2", null, nom), h("button", { class: "discret fermer", onclick: () => basculer(false) }, "Fermer")), enfants);
      /** @param {boolean} ouvert */
      const basculer = (ouvert) => {
        if (ouvert === aside.classList.contains("ouvert")) return;
        aside.classList.toggle("ouvert", ouvert);
        declencheur.setAttribute("aria-expanded", String(ouvert));
        if (ouvert) {
          aside.before(voile);
          /** @type {HTMLElement | null} */ (aside.querySelector(".fermer"))?.focus({ preventScroll: true });
        } else {
          voile.remove();
          if (declencheur.isConnected) declencheur.focus({ preventScroll: true });
        }
      };
      declencheur.addEventListener("click", () => basculer(true));
      return { aside, basculer };
    };

    // --- Feuille ---
    const nomContexte = livre.fiction ? "Bible et contrôle" : "Preuves et contrôle";
    const pourPlan = h("button", { class: "discret pour-plan", "aria-expanded": "false" }, "Chapitres");
    const pourContexte = h("button", { class: "discret pour-contexte", "aria-expanded": "false" }, nomContexte);
    const pourConcentration = h("button", { class: "discret pour-concentration", onclick: () => concentrer(!concentration) });
    const meta = h("p", { class: "ba-meta" });
    const titre = h("h1", { class: "ba-title" });
    const menu = h("ol", { class: "menu" });
    const zonePanneau = h("div", { style: "display: contents" });
    const bascule = h("div", { class: "bascule", role: "tablist" });

    /** @param {boolean} actif */
    function concentrer(actif) {
      concentration = actif;
      element.className = `atelier ${concentration ? "concentration" : ""}`;
      pourConcentration.setAttribute("aria-pressed", String(concentration));
      pourConcentration.textContent = concentration ? "Quitter la concentration" : "Se concentrer";
    }

    const editeur = creerEditeur({
      livre,
      chapitreId,
      sections: () => couleursDesPassages(livre, chapitreId),
      selectionner(s) {
        if (selection.passageId === s.passageId && selection.texte === s.texte && selection.debut === s.debut) return;
        selection = s;
        const nouveau = s.passageId && livre.moteur.trouverPassage(s.passageId)?.chapitreId === chapitreId ? s.passageId : null;
        if (nouveau !== passageId) {
          passageId = nouveau;
          // L'éditeur est en train d'appliquer une transaction : on attend qu'il ait fini.
          queueMicrotask(() => {
            if (courant?.chapitreId !== chapitreId) return;
            editeur.actualiser(passageId);
            ouvrirPanneau();
          });
        } else if (boutonSelection) boutonSelection.disabled = !s.texte.trim();
      },
    });

    const gauche = volet("Chapitres", "gauche", pourPlan, menu);
    const droite = volet(nomContexte, "droite", pourContexte, bascule, zonePanneau);
    const fermerVolets = () => {
      gauche.basculer(false);
      droite.basculer(false);
    };

    function enTete() {
      const chapitre = livre.chapitres.find((c) => c.id === chapitreId);
      if (!chapitre) return;
      meta.textContent = `Chapitre ${livre.chapitres.indexOf(chapitre) + 1} · ${ETATS[chapitre.etat]} · ${pluriel(livre.mots(chapitreId), "mot")}`;
      titre.textContent = chapitre.titre;
      const sections = sectionsDuChapitre(livre, chapitreId);
      const cle = JSON.stringify([livre.chapitres.map((c) => [c.id, c.titre]), sections.map((s) => [s.section.id, s.section.titre, s.passageIds[0] ?? null])]);
      if (menu.dataset["cle"] === cle) return;
      menu.dataset["cle"] = cle;
      remplir(menu, livre.chapitres.map((c, i) => {
        const a = lien(`/livre/${livre.id}/ecrire/${c.id}`, { "aria-current": c.id === chapitreId && "page" }, `${i + 1}. ${c.titre}`);
        a.addEventListener("click", () => gauche.basculer(false));
        // Les sections du chapitre ouvert, aux couleurs du texte.
        return h("li", null, a, c.id === chapitreId && sections.length > 0 && h("ol", { class: "sections-du-chapitre" }, sections.map((s) =>
          h("li", null, h("button", {
            class: `lien-section couleur-${s.couleur}`, title: s.redigee ? "Voir dans le texte" : "Section à rédiger",
            onclick: () => {
              gauche.basculer(false);
              const premier = s.passageIds[0];
              if (premier) return editeur.montrer(premier);
              panneau = "rediger";
              ouvrirPanneau();
              droite.basculer(true);
            },
          }, pastilleSection(s.couleur), h("span", null, `${s.numero}. ${s.section.titre}`), !s.redigee && h("small", null, "à rédiger"))))));
      }));
    }

    function ouvrirPanneau() {
      fermerPanneau?.();
      fermerPanneau = actualiserPanneau = boutonSelection = undefined;
      remplir(bascule, Object.entries(PANNEAUX).map(([v, l]) =>
        h("button", { role: "tab", "aria-selected": String(panneau === v), onclick: () => { panneau = /** @type {keyof typeof PANNEAUX} */ (v); ouvrirPanneau(); } }, l)));
      if (panneau === "verifier") panneauVerifier();
      else if (panneau === "rediger") panneauRediger();
      else if (panneau === "notes") panneauNotes();
      else if (panneau === "intensite") {
        const p = panneauIntensite(livre, chapitreId, (id) => { droite.basculer(false); editeur.montrer(id); });
        actualiserPanneau = () => p.actualiser();
        remplir(zonePanneau, p.element);
      }
      else panneauHistorique();
    }

    // --- Plan du chapitre ---
    const planChapitre = h("details", { class: "plan-chapitre", open: true });
    function dessinerPlan() {
      const chapitre = livre.chapitres.find((c) => c.id === chapitreId);
      if (!chapitre) return;
      const cle = JSON.stringify([chapitre.titre, chapitre.objectif, chapitre.resume, chapitre.etat, !!livre.projet.planValideLe]);
      if (planChapitre.dataset["cle"] === cle) return;
      planChapitre.dataset["cle"] = cle;
      remplir(planChapitre,
        h("summary", null, "Plan de ce chapitre"),
        h("dl", null,
          h("div", null, h("dt", null, "Objectif"), h("dd", null, chapitre.objectif?.trim() || h("em", null, "Aucun objectif noté pour ce chapitre."))),
          chapitre.resume?.trim() && h("div", null, h("dt", null, "Résumé"), h("dd", null, chapitre.resume)),
          h("div", null, h("dt", null, "Avancement"), h("dd", null, `${ETATS[chapitre.etat]}${livre.projet.planValideLe ? "" : " · plan du livre non validé"}`)),
        ),
        h("p", null, lien(`/livre/${livre.id}/plan`, null, "Modifier dans le plan")),
      );
    }

    // --- Menu d'actions : clic droit dans le texte, ou bouton « Actions » ---
    /** @param {"developper" | "une_phrase"} intention */
    const demanderIa = (intention) => {
      if (!passageId) return dire("Placez le curseur dans un paragraphe.");
      livre.vider();
      lancerIa(livre, { type: "reformulation", etapes: [{ passageIds: [passageId], intention }] });
    };
    function annoter() {
      const actuelle = editeur.note();
      const saisie = h("textarea", { id: "note-auteur", rows: 4, maxlength: 2000 }, actuelle ?? "");
      ouvrirDialogue({ titre: actuelle === null ? "Ajouter une note" : "Note sur ce passage", alaFermeture: () => editeur.reprendre() }, (fermer) => [
        h("div", { class: "champ" }, h("label", { for: "note-auteur" }, "Votre note"), saisie,
          h("small", null, "Visible de vous seul dans l'éditeur. Elle n'est ni exportée ni envoyée à l'IA.")),
        h("p", { class: "actions" },
          h("button", { onclick: () => { fermer(); editeur.annoter(saisie.value); } }, "Enregistrer la note"),
          actuelle !== null && h("button", { class: "discret", onclick: () => { fermer(); editeur.annoter(""); } }, "Retirer la note"),
          h("button", { class: "discret", onclick: () => fermer() }, "Annuler")),
      ]);
      saisie.focus();
    }
    /** @param {boolean} deplacer */
    function mettreDeCote(deplacer) {
      const texte = editeur.texteChoisi().trim();
      if (!texte) return;
      const titre = (texte.split("\n")[0] ?? "").slice(0, 60);
      void enregistrerNotes([{ id: crypto.randomUUID(), titre, texte, creeLe: new Date().toISOString() }, ...livre.projet.blocNotes]).then((fait) => {
        if (!fait) return;
        if (deplacer) editeur.retirerSelection();
        dire(deplacer ? "Passage déplacé dans le bloc-notes." : "Passage copié dans le bloc-notes.");
      });
    }
    /** @param {number} x @param {number} y @param {boolean} clavier */
    function menuActions(x, y, clavier) {
      const choisi = !!editeur.texteChoisi().trim();
      const sansChoix = choisi ? undefined : "Sélectionnez d'abord du texte.";
      const sansParagraphe = passageId ? undefined : "Placez le curseur dans un paragraphe.";
      const note = editeur.note();
      /** @param {"italique" | "barre" | "surligne"} type @param {Enfant} libelle */
      const forme = (type, libelle) => ({ libelle, coche: editeur.actif(type), inactif: !choisi, aide: sansChoix, action: () => editeur.basculer(type) });
      ouvrirMenu({ x, y, clavier, libelle: "Actions sur le texte", alaFermeture: () => clavier && editeur.reprendre() }, [
        forme("italique", h("i", null, "Italique")),
        forme("barre", h("s", null, "Barré")),
        forme("surligne", h("mark", null, "Surligné en jaune")),
        { libelle: note === null ? "Ajouter une note…" : "Modifier la note…", inactif: !choisi && note === null, aide: note === null ? sansChoix : undefined, action: annoter },
        "separateur",
        {
          libelle: [pictoAlvo(), "Roue Alvo…"], inactif: !selection.texte.trim() || !passageId, aide: selection.texte.trim() ? undefined : "Sélectionnez du texte dans un seul paragraphe.",
          action: () => {
            livre.vider();
            // Les espaces en bordure restent en place : seul le texte est réécrit.
            const texte = selection.texte.trim();
            const debut = selection.debut + selection.texte.indexOf(texte);
            if (passageId) ouvrirRoue(livre, { passageId, debut, fin: debut + texte.length, texte }, undefined, () => editeur.reprendre());
          },
        },
        { libelle: "Développer ce paragraphe avec l'IA…", inactif: !passageId, aide: sansParagraphe, action: () => demanderIa("developper") },
        { libelle: "Résumer ce paragraphe en une phrase…", inactif: !passageId, aide: sansParagraphe, action: () => demanderIa("une_phrase") },
        "separateur",
        sectionsDuChapitre(livre, chapitreId).length > 0 && {
          libelle: "Rattacher ce paragraphe à une section…", inactif: !passageId, aide: sansParagraphe,
          action: () => {
            const id = passageId;
            if (!id) return;
            ouvrirMenu({ x, y, clavier: true, libelle: "Sections du chapitre", alaFermeture: () => editeur.reprendre() }, sectionsDuChapitre(livre, chapitreId).map((s) => ({
              libelle: [pastilleSection(s.couleur), `${s.numero}. ${s.section.titre}`], coche: s.passageIds.includes(id),
              action: () => void rattacher(livre, chapitreId, s.section.id, [id]).then(() => dire(`Paragraphe rattaché à la section ${s.numero}. Les paragraphes qui le suivent prennent sa couleur.`), signaler),
            })));
          },
        },
        { libelle: "Copier dans le bloc-notes", inactif: !choisi, aide: sansChoix, action: () => mettreDeCote(false) },
        { libelle: "Déplacer dans le bloc-notes", inactif: !choisi, aide: sansChoix, action: () => mettreDeCote(true) },
      ]);
    }
    const pourActions = h("button", {
      class: "discret", "aria-haspopup": "menu", onmousedown: (/** @type {Event} */ e) => e.preventDefault(),
      onclick: () => {
        const cadre = pourActions.getBoundingClientRect();
        menuActions(cadre.left, cadre.bottom + 4, true);
      },
    }, "Actions");
    editeur.montage.addEventListener("contextmenu", (e) => {
      // Ctrl ou Maj : le menu du navigateur, pour ses suggestions d'orthographe.
      if (e.ctrlKey || e.shiftKey || e.metaKey) return;
      e.preventDefault();
      // Ouvert au clavier, l'événement n'a pas de position.
      const clavier = e.button !== 2 && !e.clientX && !e.clientY;
      const cadre = editeur.montage.getBoundingClientRect();
      menuActions(clavier ? cadre.left + 24 : e.clientX, clavier ? Math.max(cadre.top, 80) : e.clientY, clavier);
    });

    // --- Bloc-notes : passages mis de côté, hors du livre ---
    /** @param {import("../types.d.ts").NoteMiseDeCote[]} notes @returns {Promise<boolean>} */
    const enregistrerNotes = (notes) => livre.modifierProjet({ blocNotes: notes }).then(() => true, (e) => {
      signaler(e);
      return false;
    });
    function panneauNotes() {
      const bloc = h("div", { style: "display: contents" });
      const redessiner = zone(bloc, () => {
        const notes = livre.projet.blocNotes;
        /** @param {string} id @param {Partial<import("../types.d.ts").NoteMiseDeCote>} champs */
        const modifier = (id, champs) => void enregistrerNotes(notes.map((n) => (n.id === id ? { ...n, ...champs } : n)));
        return [
          h("p", { class: "note" }, "Passages mis de côté. Ils ne font pas partie du livre : ni exportés, ni envoyés à l'IA."),
          h("p", { class: "actions" }, h("button", { class: "discret", onclick: () => void enregistrerNotes([{ id: crypto.randomUUID(), titre: "", texte: "", creeLe: new Date().toISOString() }, ...notes]) }, "Nouvelle note")),
          !notes.length && h("p", { class: "note" }, "Rien pour l'instant. Sélectionnez du texte, puis « Actions », ou un clic droit, et « Copier dans le bloc-notes »."),
          h("ul", { class: "fiches bloc-notes" }, notes.map((n) => {
            const titre = h("input", { type: "text", value: n.titre ?? "", maxlength: 200, placeholder: "Titre", "aria-label": "Titre de la note", onchange: () => modifier(n.id, { titre: titre.value }) });
            const texte = h("textarea", { rows: Math.min(8, Math.max(2, Math.ceil((n.texte ?? "").length / 60))), maxlength: 20000, "aria-label": `Texte de la note ${n.titre ?? ""}`, onchange: () => modifier(n.id, { texte: texte.value }) }, n.texte ?? "");
            return h("li", null,
              titre, texte,
              h("small", null, date(n.creeLe)),
              h("p", { class: "actions" },
                h("button", { class: "lien", disabled: !(n.texte ?? "").trim(), onmousedown: (/** @type {Event} */ e) => e.preventDefault(), onclick: () => { editeur.inserer(n.texte ?? ""); dire("Texte inséré à l'endroit du curseur."); } }, "Insérer au curseur"),
                h("button", { class: "lien", onclick: () => { if (!(n.texte ?? "").trim() || confirm("Supprimer cette note ?")) void enregistrerNotes(notes.filter((x) => x.id !== n.id)); } }, "Supprimer"),
              ));
          })),
        ];
      }, () => JSON.stringify(livre.projet.blocNotes));
      actualiserPanneau = (contenu) => contenu && redessiner();
      remplir(zonePanneau, bloc);
    }

    function panneauVerifier() {
      const id = passageId;
      if (!id) return remplir(zonePanneau, h("p", { class: "note" }, "Placez le curseur dans un paragraphe pour voir ses affirmations."));
      const { moteur } = livre;
      const moment = h("input", {
        id: "moment", type: "number", step: "any", value: moteur.passage(id).moment ?? "",
        onblur: () => {
          const v = moment.value.trim();
          const annee = v ? Number(v) : null;
          if ((moteur.passage(id).moment ?? null) !== annee) {
            moteur.modifierPassage(id, { moment: annee });
            livre.change();
          }
        },
      });
      /** @param {import("../types.d.ts").TypeGeneration} type @param {Record<string, unknown>} [plus] */
      const ia = (type, plus) => lancerIa(livre, { type, etapes: [{ passageIds: [id], ...plus }] });
      const intention = h("select", {
        id: "intention",
        onchange: () => {
          ia("reformulation", { intention: intention.value });
          intention.value = "";
        },
      }, h("option", { value: "", disabled: true, selected: true }, "Choisir une intention"), Object.entries(INTENTIONS).map(([v, l]) => h("option", { value: v }, l)));
      boutonSelection = h("button", {
        disabled: !selection.texte.trim(),
        onmousedown: (/** @type {Event} */ e) => e.preventDefault(),
        onclick: () => {
          livre.vider();
          ajouterAffirmation(id, selection);
        },
      }, "Vérifier la sélection");
      const liste = h("div", { style: "display: contents" });
      const redessiner = zone(liste, () => {
        const siennes = moteur.enonces(livre.id).filter((e) => e.passageId === id).sort((a, b) => a.debut - b.debut);
        return [
          !siennes.length && h("p", { class: "note" }, `Sélectionnez une phrase de ce paragraphe pour la comparer à ${livre.fiction ? "la bible" : "vos preuves"}.`),
          h("ul", { class: "affirmations" }, siennes.map((e) => affirmation(livre, e))),
        ];
      });
      actualiserPanneau = (contenu) => contenu && redessiner();
      remplir(zonePanneau,
        livre.fiction && h("div", { class: "champ" }, h("label", { for: "moment" }, "Année de cette scène"), moment, h("small", null, "Utile pour les flashbacks et les âges.")),
        h("div", { class: "actions" }, boutonSelection),
        h("details", { class: "outils-ia" },
          h("summary", null, "Aide de l'IA sur ce passage"),
          h("div", { class: "actions" },
            h("button", { class: "discret", onclick: () => ia("faits") }, "Repérer les affirmations"),
            h("button", { class: "discret", onclick: () => ia("correction") }, "Corriger"),
          ),
          h("div", { class: "champ" }, h("label", { for: "intention" }, "Reformuler"), intention),
        ),
        liste,
      );
    }

    /** @param {string} id @param {Selection} choisie */
    function ajouterAffirmation(id, choisie) {
      const references = livre.moteur.references(livre.id).filter((r) => r.statut === "confirmee");
      const texte = choisie.texte.trim();
      const debut = choisie.debut + choisie.texte.indexOf(texte);
      const champs = h("div", { style: "display: contents" });
      /** @param {Fait} [modele] */
      const preremplir = (modele) => {
        // La valeur n'est jamais recopiée : c'est elle que l'auteur doit lire dans son texte.
        const { valeur: _v, validite: _p, moment: _m, ...prerempli } = modele ?? /** @type {Partial<Fait>} */ ({});
        remplir(champs, champsFait(livre, { fait: prerempli }));
      };
      preremplir();
      ouvrirDialogue({ titre: "Vérifier une affirmation", large: true }, (fermer) => {
        const comparer = h("select", { id: "comparer", onchange: () => preremplir(references.find((r) => r.id === comparer.value)?.faits[0]) },
          h("option", { value: "" }, "Toutes les références du même sujet"),
          references.map((r) => h("option", { value: r.id }, (r.faits[0] ? decrireFait(r.faits[0]) : r.contenu).slice(0, 120))));
        return [
          h("blockquote", null, texte),
          references.length > 0 && h("div", { class: "champ" },
            h("label", { for: "comparer" }, "Comparer avec"), comparer, h("small", null, "Reprend le sujet et la caractéristique de cette référence.")),
          formulaire({
            libelle: "Vérifier",
            annuler: fermer,
            envoyer: async (d) => {
              const e = livre.moteur.ajouterEnonce(id, texte, { debut, faits: [lireFait(d)] });
              await livre.controler([e]);
              fermer();
            },
          }, h("p", null, "Que dit votre texte ?"), champs),
        ];
      });
    }

    function panneauRediger() {
      const confirmees = () => livre.moteur.references(livre.id).filter((r) => r.statut === "confirmee");
      const bloc = h("div", { style: "display: contents" });
      // Redessiné seulement si les références ou la validation du plan changent : la saisie en cours est gardée.
      const redessiner = zone(bloc, () => {
        const references = confirmees();
        const valide = !!livre.projet.planValideLe;
        return formulaire({
          libelle: valide ? "Rédiger les sections" : "Rédiger un extrait",
          envoyer: (d) => {
            const sections = (d["sections"] ?? "").split("\n").map((s) => s.trim()).filter(Boolean);
            if (!sections.length) throw new Error("Indiquez au moins une section.");
            if (!valide && sections.length > 1) throw new Error("Une seule section pour un extrait. Validez le plan pour rédiger tout le chapitre.");
            const referenceIds = references.filter((r) => d[r.id]).map((r) => r.id);
            lancerIa(livre, { type: valide ? "chapitre" : "extrait", etapes: sections.map((section) => ({ chapitreId, section, referenceIds })) });
          },
        },
          champ({
            libelle: valide ? "Sections, une par ligne" : "Section à rédiger", nom: "sections", lignes: valide ? 4 : 2, requis: true,
            aide: valide ? "Le coût s'affiche avant le lancement. Rédiger un premier chapitre utilise un crédit pour ce livre." : "Extrait d'essai. Validez le plan pour rédiger le chapitre entier.",
          }),
          references.length > 0 && h("fieldset", { class: "cases" },
            h("legend", null, livre.fiction ? "Éléments de la bible à respecter" : "Preuves à utiliser"),
            references.map((r) => h("label", null,
              h("input", { type: "checkbox", name: r.id, checked: references.length <= 20 }),
              h("span", null, r.faits[0] ? decrireFait(r.faits[0]) : r.contenu))),
          ),
        );
      }, () => JSON.stringify([!!livre.projet.planValideLe, confirmees().map((r) => [r.id, r.version])]));
      const detail = h("div", { style: "display: contents" });
      const redessinerDetail = zone(detail, () => blocPlanDetaille(livre, chapitreId, (id) => { droite.basculer(false); editeur.montrer(id); }), () => clePlan(livre, chapitreId));
      actualiserPanneau = (contenu) => contenu && (redessiner(), redessinerDetail());
      remplir(zonePanneau, detail, h("h2", null, "Rédaction libre"), bloc, h("p", { class: "note" }, lien(`/livre/${livre.id}/assistance`, null, "Retrouver les textes déjà proposés")));
    }

    function panneauHistorique() {
      const id = passageId;
      /** @type {VersionPassage[]} */
      let versions = [];
      let abandon = false;
      let enregistre = false;
      const bloc = h("div", { style: "display: contents" });
      const redessiner = zone(bloc, () => {
        const actuel = id ? livre.moteur.passage(id).texte : "";
        const vus = new Set([actuel]);
        const anciennes = versions.filter((v) => v.texte && !vus.has(v.texte) && vus.add(v.texte));
        const retires = livre.moteur.etat(livre.id).passages.filter((p) => p.archive && p.chapitreId === chapitreId && p.texte.trim());
        return [
          h("h2", null, "Versions du paragraphe"),
          !id ? h("p", { class: "note" }, "Placez le curseur dans un paragraphe.")
            : !anciennes.length && h("p", { class: "note" }, enregistre ? "Aucune version antérieure." : "Disponible après l'enregistrement."),
          h("ul", { class: "fiches" }, anciennes.map((v) =>
            h("li", null,
              h("small", null, `${date(v.creeLe.replace(" ", "T") + (v.creeLe.includes("T") ? "" : "Z"))}, version ${v.version}`),
              h("p", null, v.texte),
              h("button", { class: "lien", onclick: () => { if (!id) return; livre.vider(); livre.reecrire(id, v.texte); } }, "Revenir à cette version"),
            ))),
          h("h2", null, "Paragraphes supprimés"),
          !retires.length && h("p", { class: "note" }, "Aucun dans ce chapitre."),
          h("ul", { class: "fiches" }, retires.slice(-50).reverse().map((p) =>
            h("li", null,
              h("p", null, p.texte),
              h("button", {
                class: "lien",
                onclick: () => tenter(() => {
                  livre.vider();
                  livre.moteur.restaurerPassage(p.id, chapitreId, livre.moteur.passagesDuChapitre(livre.id, chapitreId).length);
                  livre.texteModifie();
                }),
              }, "Remettre à la fin du chapitre"),
            ))),
          h("p", { class: "note" }, `${nombre(livre.moteur.passagesDuChapitre(livre.id, chapitreId).length)} paragraphes dans ce chapitre.`),
        ];
      });
      const charger = () => {
        const etat = livre.sauvegarde.etat === "enregistre";
        if (etat === enregistre) return;
        enregistre = etat;
        versions = [];
        redessiner();
        // Un paragraphe tout juste créé n'est pas encore connu du serveur.
        if (id && enregistre) {
          void api("GET", `projets/${livre.id}/passages/${id}/versions`).then((/** @type {VersionPassage[]} */ v) => {
            if (abandon || !enregistre) return;
            versions = v;
            redessiner();
          }, () => {});
        }
      };
      actualiserPanneau = (contenu) => {
        charger();
        if (contenu) redessiner();
      };
      fermerPanneau = () => (abandon = true);
      remplir(zonePanneau, bloc);
      charger();
    }

    concentrer(concentration);
    remplir(element,
      gauche.aside,
      h("section", { class: "feuille" },
        h("div", { class: "commandes" },
          pourPlan, pourContexte, pourConcentration, pourActions,
          h("button", { class: "discret", onclick: () => void livre.toutControler().then(() => naviguer(`/livre/${livre.id}/verifier`), signaler) }, "Relire"),
        ),
        meta, titre, planChapitre, editeur.outils, editeur.montage,
      ),
      droite.aside,
    );
    enTete();
    dessinerPlan();
    ouvrirPanneau();
    editeur.actualiser(passageId);

    return {
      chapitreId,
      fermerVolets,
      concentrer,
      /** @param {string} cible */
      montrer(cible) {
        if (!cible || cible === cibleMontree) return;
        cibleMontree = cible;
        editeur.montrer(cible);
      },
      /** @param {boolean} contenu */
      actualiser(contenu) {
        if (contenu) {
          enTete();
          dessinerPlan();
          editeur.actualiser(passageId);
        }
        actualiserPanneau?.(contenu);
      },
      fermer() {
        fermerPanneau?.();
        editeur.fermer();
      },
    };
  }

  return {
    element,
    aller,
    actualiser(contenu) {
      // Le chapitre affiché a pu être supprimé, ou le premier chapitre créé.
      if (contenu && !livre.chapitres.some((c) => c.id === courant?.chapitreId)) return aller(courant?.chapitreId);
      courant?.actualiser(contenu);
    },
    fermer() {
      removeEventListener("keydown", touche);
      courant?.fermer();
    },
  };
}
