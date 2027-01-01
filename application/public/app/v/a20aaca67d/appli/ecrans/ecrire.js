// Écrire : le chapitre, son éditeur, et le panneau de contrôle, de rédaction et d'historique.
/** @import { Fait } from "../../src/index.js" */
/** @import { Enfant } from "../noyau/dom.js" */
/** @import { Selection, VersionPassage, Vue } from "../types.d.ts" */
/** @import { Livre } from "../livre/livre.js" */
import { nomChapitre, titreNumerote } from "../livre/parties.js";
import { api } from "../api.js";
import { creerEditeur } from "../editeur/editeur.js";
import { decrireFait } from "../livre/etat.js";
import { champ, date, dire, formulaire, h, nombre, ouvrirDialogue, ouvrirMenu, pluriel, remplir, signaler, tenter, zone } from "../noyau/dom.js";
import { lien, naviguer } from "../noyau/routeur.js";
import { affirmation } from "./affirmation.js";
import { lancerIa } from "./assistance.js";
import { champsFait, lireFait } from "./champs-fait.js";
import { ETATS } from "./plan.js";
import { blocPlanDetaille, clePlan, couleursDesPassages, pastilleSection, rattacher, sectionDepuis, sectionsDuChapitre } from "./plan-detaille.js";
import { ouvrirRoue, pictoAlvo } from "./roue.js";
import { conseilsPourRedaction, panneauIntensite } from "./intensite.js";
import { envoyerImage, reduire } from "../livre/images.js";
import { montrerPersonnage, panneauBlocNotes } from "./bloc-notes.js";
import { ouvrirCorrecteur } from "./correcteur.js";
import { soulignement } from "./soulignement.js";
import { reperage } from "../livre/interactions.js";
import { chercher } from "../livre/recherche.js";
import { reglagesConcentration } from "./reglages.js";
import { lecteurVoix } from "./voix.js";

const INTENTIONS = { plus_clair: "Plus clair", plus_court: "Plus court", plus_vivant: "Plus vivant", plus_soutenu: "Plus soutenu" };
const PANNEAUX = /** @type {const} */ ({ verifier: "Vérifier", rediger: "Rédiger", historique: "Historique", notes: "Bloc-notes", intensite: "Intensité" });
const sansDialogue = () => !document.querySelector("dialog[open]");

/** @param {Livre} livre @returns {Vue} */
export function ecrire(livre) {
  const element = h("main");
  /** @type {keyof typeof PANNEAUX} */
  let panneau = "verifier";
  let concentration = false;
  /** Le terme cherché suit l'auteur d'un chapitre à l'autre. */
  let terme = "";
  /** @type {ReturnType<typeof atelier> | undefined} */
  let courant;

  // La fenêtre « Intensité » reste ouverte d'un chapitre à l'autre.
  let intensiteOuverte = false;
  const aideRaccourcis = () => ouvrirDialogue({ titre: "Raccourcis clavier" }, (fermer) => [
    h("dl", { class: "raccourcis" }, [
      ["Alt + C", "Entrer en mode sans distraction, ou en sortir"], ["Alt + M", "Chapitres et sections"], ["Alt + S", "Chapitre suivant"], ["Alt + P", "Chapitre précédent"],
      ["Alt + F", "Rechercher dans le texte du livre"], ["Alt + A", "Menu d'actions sur le texte"], ["Alt + O", "Orthographe et grammaire"], ["Alt + I", "Intensité du texte"], ["Alt + L", "Lecture à voix haute"],
      ["Alt + R", "Réglages de l'écriture (sans distraction)"], ["Alt + H", "Cette aide"], ["Échap", "Fermer le volet, la fenêtre ou le mode sans distraction"],
      ["Ctrl + B, I, U", "Gras, italique, souligné"], ["Ctrl + Z, Ctrl + Maj + Z", "Annuler, rétablir"],
    ].map(([touches, effet]) => h("div", null, h("dt", null, h("kbd", null, touches)), h("dd", null, effet)))),
    h("p", { class: "note" }, "Sur Mac, Alt est la touche Option et Ctrl la touche Commande."),
    h("p", { class: "actions" }, h("button", { class: "discret", onclick: () => fermer() }, "Fermer")),
  ]);
  const touche = (/** @type {KeyboardEvent} */ e) => {
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === "KeyI" && sansDialogue() && courant) {
      e.preventDefault();
      return courant.basculerIntensite();
    }
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === "KeyL" && sansDialogue() && courant) {
      e.preventDefault();
      return courant.basculerVoix();
    }
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && sansDialogue() && courant) {
      const rang = livre.chapitres.findIndex((c) => c.id === courant?.chapitreId);
      const versChapitre = (/** @type {number} */ pas) => {
        const cible = livre.chapitres[rang + pas];
        if (cible) naviguer(`/livre/${livre.id}/ecrire/${cible.id}`);
        else dire(pas > 0 ? "C'est le dernier chapitre." : "C'est le premier chapitre.");
      };
      /** @type {Record<string, (() => void) | undefined>} */
      const raccourcis = {
        KeyC: () => courant?.concentrer(!concentration),
        KeyO: () => courant?.orthographe(),
        KeyF: () => courant?.rechercher(),
        KeyM: () => courant?.chapitres(),
        KeyA: () => courant?.actions(),
        KeyR: () => courant?.reglages(),
        KeyS: () => versChapitre(1),
        KeyP: () => versChapitre(-1),
        PageDown: () => versChapitre(1),
        PageUp: () => versChapitre(-1),
        KeyH: () => aideRaccourcis(),
      };
      const action = raccourcis[e.code];
      if (action) {
        e.preventDefault();
        return action();
      }
    }
    if (e.key !== "Escape" || !sansDialogue() || !courant) return;
    if (courant.fermerReglages()) return;
    if (courant.fermerVoix()) return;
    // Un volet ouvert se referme d'abord, seul : Échap ne ferme pas tout d'un coup.
    const voletOuvert = !!element.querySelector(".colonne.ouvert");
    courant.fermerVolets();
    if (voletOuvert) return;
    if (intensiteOuverte) return courant.basculerIntensite();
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
    const pourPlan = h("button", { class: "discret pour-plan", "aria-expanded": "false", title: "Chapitres et sections (Alt+M)" }, "Chapitres");
    const pourContexte = h("button", { class: "discret pour-contexte", "aria-expanded": "false" }, nomContexte);
    const pourConcentration = h("button", { class: "discret pour-concentration", onclick: () => concentrer(!concentration) });
    // Sur petit écran, en concentration, les outils se rangent derrière un seul bouton : ouverts, ils masquaient le texte.
    const pourOutils = h("button", { class: "discret pour-outils", "aria-label": "Outils d'écriture", "aria-expanded": "false", title: "Outils d'écriture",
      onclick: () => ouvrirOutils(!element.classList.contains("outils-ouverts")) }, "⋯");
    const ouvrirOutils = (/** @type {boolean} */ ouverts) => {
      element.classList.toggle("outils-ouverts", ouverts);
      pourOutils.setAttribute("aria-expanded", String(ouverts));
      pourOutils.textContent = ouverts ? "⌃" : "⋯";
    };
    const meta = h("p", { class: "ba-meta" });
    const titre = h("h1", { class: "ba-title" });
    const menu = h("ol", { class: "menu" });
    const epigraphe = h("div", { class: "epigraphe" });
    const zonePanneau = h("div", { style: "display: contents" });
    const bascule = h("div", { class: "bascule", role: "tablist" });

    // Fenêtre flottante « Intensité » : un clic ou Alt+I, avec ou sans concentration. Elle se déplace par son titre et se redimensionne par son coin.
    const CLE_FENETRE = "bookalvo.fenetre-intensite";
    /** @type {{ cadre: HTMLElement, panneau: ReturnType<typeof panneauIntensite>, observateur: ResizeObserver } | undefined} */
    let fenetre;
    const pourIntensite = h("button", { class: "discret pour-intensite", title: "Intensité (Alt+I)", "aria-pressed": "false", onclick: () => basculerIntensite() }, "Intensité");
    function fermerIntensite() {
      fenetre?.observateur.disconnect();
      fenetre?.cadre.remove();
      fenetre = undefined;
      editeur.lire(null);
      pourIntensite.setAttribute("aria-pressed", "false");
    }
    function ouvrirIntensite() {
      const panneauFlottant = panneauIntensite(livre, chapitreId, (id) => editeur.montrer(id), (id) => editeur.lire(id), { toujours: true });
      const poignee = h("header", { class: "poignee" }, h("strong", null, "Intensité"),
        h("button", { class: "discret fermer-fenetre", "aria-label": "Fermer la fenêtre Intensité", title: "Fermer (Échap)", onclick: () => basculerIntensite() }, "✕"));
      const cadre = h("section", { class: "fenetre-intensite", role: "dialog", "aria-label": "Intensité du texte" }, poignee, h("div", { class: "corps-fenetre" }, panneauFlottant.element));
      /** @type {{ x?: number, y?: number, l?: number, h?: number }} */
      let place = {};
      try { place = JSON.parse(localStorage.getItem(CLE_FENETRE) ?? "{}"); } catch { /* réglage illisible : place par défaut */ }
      const noter = () => { try { localStorage.setItem(CLE_FENETRE, JSON.stringify(place)); } catch { /* stockage refusé */ } };
      /** Garde la fenêtre entière dans la page. @param {number} x @param {number} y */
      const poser = (x, y) => {
        place.x = Math.max(8, Math.min(x, innerWidth - cadre.offsetWidth - 8));
        place.y = Math.max(8, Math.min(y, innerHeight - cadre.offsetHeight - 8));
        cadre.style.left = `${place.x}px`;
        cadre.style.top = `${place.y}px`;
      };
      if (place.l) cadre.style.width = `${place.l}px`;
      if (place.h) cadre.style.height = `${place.h}px`;
      document.body.append(cadre);
      poser(place.x ?? innerWidth - cadre.offsetWidth - 24, place.y ?? 72);
      poignee.addEventListener("pointerdown", (e) => {
        if (e.target instanceof Element && e.target.closest("button")) return;
        const [dx, dy] = [e.clientX - cadre.offsetLeft, e.clientY - cadre.offsetTop];
        poignee.setPointerCapture(e.pointerId);
        /** @param {PointerEvent} m */
        const suivre = (m) => poser(m.clientX - dx, m.clientY - dy);
        poignee.addEventListener("pointermove", suivre);
        poignee.addEventListener("pointerup", () => { poignee.removeEventListener("pointermove", suivre); noter(); }, { once: true });
      });
      const observateur = new ResizeObserver(() => {
        if (!cadre.isConnected) return;
        [place.l, place.h] = [cadre.offsetWidth, cadre.offsetHeight];
        poser(cadre.offsetLeft, cadre.offsetTop);
        noter();
      });
      observateur.observe(cadre);
      fenetre = { cadre, panneau: panneauFlottant, observateur };
      pourIntensite.setAttribute("aria-pressed", "true");
    }
    function basculerIntensite() {
      intensiteOuverte = !fenetre;
      if (fenetre) fermerIntensite();
      else ouvrirIntensite();
    }

    /** Les paragraphes à dire d'un chapitre, sans les illustrations. @param {string} id */
    const textesDe = (id) => livre.moteur.passagesDuChapitre(livre.id, id).filter((p) => p.forme?.style !== "image" && p.texte.trim()).map((p) => ({ id: p.id, texte: p.texte }));
    // Lecture à voix haute : depuis le paragraphe du curseur, ou la sélection seule.
    const voix = lecteurVoix({
      passages: () => textesDe(chapitreId),
      depart: () => ({ passageId: selection.texte.trim() ? selection.passageId : passageId, selection: selection.texte }),
      surligner: (id) => editeur.lire(id),
      titre: () => livre.chapitres.find((c) => c.id === chapitreId)?.titre ?? "chapitre",
      livre: () => ({ projetId: livre.id, chapitreId, livreEntier: () => ({ titre: livre.projet.titre, parties: livre.chapitres.map((c) => ({ chapitreId: c.id, titre: c.titre, passages: textesDe(c.id) })) }) }),
    });

    const reglages = reglagesConcentration(element);
    const pourOrthographe = h("button", { class: "discret pour-orthographe", title: "Orthographe et grammaire du chapitre",
      onclick: () => ouvrirCorrecteur(livre, {
        titre: livre.chapitres.find((c) => c.id === chapitreId)?.titre ?? "Chapitre", passages: () => textesDe(chapitreId),
        textesDuLivre: () => livre.chapitres.flatMap((c) => textesDe(c.id).map((p) => p.texte)),
        montrer: (id) => editeur.montrer(id), alaFermeture: () => { editeur.reprendre(); fautes.planifier(0); },
      }) }, "Orthographe");

    /** @param {boolean} actif */
    function concentrer(actif) {
      if (!actif) reglages.quitter();
      else document.body.dataset["teinte"] = element.dataset["teinte"] ?? "papier";
      gauche.basculer(false);
      // L'animation de lecture n'existe qu'en concentration : en la quittant, elle s'arrête.
      if (!actif) for (const b of document.querySelectorAll(".arret-roue:not([hidden])")) /** @type {HTMLButtonElement} */ (b).click();
      concentration = actif;
      document.body.classList.toggle("en-concentration", actif);
      element.className = `atelier ${concentration ? "concentration" : ""}`;
      ouvrirOutils(false);
      pourConcentration.setAttribute("aria-pressed", String(concentration));
      pourConcentration.textContent = concentration ? "✕" : "Se concentrer";
      if (concentration) pourConcentration.setAttribute("aria-label", "Quitter la concentration");
      else pourConcentration.removeAttribute("aria-label");
      pourConcentration.title = concentration ? "Quitter la concentration (Échap)" : "";
      voix.declencheur.textContent = concentration ? "♪" : "Écouter";
      if (concentration) voix.declencheur.setAttribute("aria-label", "Écouter");
      else voix.declencheur.removeAttribute("aria-label");
      pourPlan.textContent = concentration ? "☰" : "Chapitres";
      if (concentration) pourPlan.setAttribute("aria-label", "Chapitres et sections");
      else pourPlan.removeAttribute("aria-label");
      pourOrthographe.textContent = concentration ? "abc" : "Orthographe";
      if (concentration) pourOrthographe.setAttribute("aria-label", "Orthographe");
      else pourOrthographe.removeAttribute("aria-label");
      pourIntensite.textContent = concentration ? "∿" : "Intensité";
      if (concentration) pourIntensite.setAttribute("aria-label", "Intensité");
      else pourIntensite.removeAttribute("aria-label");
    }

    const editeur = creerEditeur({
      livre,
      chapitreId,
      sections: () => couleursDesPassages(livre, chapitreId),
      separateur: (id) => void sectionDepuis(livre, chapitreId, id).catch(signaler),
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
            dessinerCites();
            dessinerCompteur();
            ouvrirPanneau();
          });
        } else if (boutonSelection) boutonSelection.disabled = !s.texte.trim();
      },
    });

    // Recherche dans tout le livre, sans majuscules ni accents ; les occurrences du chapitre ouvert sont surlignées.
    const champRecherche = h("input", { type: "search", id: "recherche-texte", placeholder: "Un mot, un nom…", autocomplete: "off", maxlength: "100", value: terme });
    const compteRecherche = h("p", { class: "note", role: "status" });
    const resultatsRecherche = h("ol", { class: "resultats-recherche" });
    const lancerRecherche = () => {
      terme = champRecherche.value.trim();
      editeur.rechercher(terme);
      if (!terme) return remplir(compteRecherche), remplir(resultatsRecherche);
      livre.vider();
      const paragraphes = livre.chapitres.flatMap((c, i) => livre.moteur.passagesDuChapitre(livre.id, c.id).map((p) => ({ id: p.id, texte: p.texte, chapitreId: c.id, numero: i + 1 })));
      const { resultats, total } = chercher(paragraphes, terme, 100);
      remplir(compteRecherche, total === 0 ? `Aucun résultat pour « ${terme} ».`
        : `${pluriel(total, "résultat")} dans le livre${total > resultats.length ? `, les ${resultats.length} premiers affichés` : ""}.`);
      /** @type {Map<string, number>} */
      const rangs = new Map();
      remplir(resultatsRecherche, resultats.map((r) => {
        const rang = rangs.get(r.paragraphe.id) ?? 0;
        rangs.set(r.paragraphe.id, rang + 1);
        return h("li", null, h("button", {
          type: "button", class: r.paragraphe.chapitreId === chapitreId ? "ici" : "",
          onclick: () => {
            gauche.basculer(false);
            if (r.paragraphe.chapitreId === chapitreId) editeur.montrerOccurrence(r.paragraphe.id, rang);
            else naviguer(`/livre/${livre.id}/ecrire/${r.paragraphe.chapitreId}#${r.paragraphe.id}`);
          },
        }, h("small", null, `Chapitre ${r.paragraphe.numero}`), h("span", null, r.avant, h("mark", null, r.trouve), r.apres)));
      }));
    };
    /** @type {number | undefined} */
    let attenteRecherche;
    champRecherche.addEventListener("input", () => {
      clearTimeout(attenteRecherche);
      attenteRecherche = window.setTimeout(lancerRecherche, 200);
    });
    // Entrée mène au premier résultat.
    champRecherche.addEventListener("keydown", (/** @type {KeyboardEvent} */ e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      clearTimeout(attenteRecherche);
      lancerRecherche();
      resultatsRecherche.querySelector("button")?.click();
    });
    const zoneRecherche = h("div", { class: "recherche-texte", role: "search" },
      h("label", { for: "recherche-texte" }, "Rechercher dans le texte"), champRecherche, compteRecherche, resultatsRecherche);
    const gauche = volet("Chapitres", "gauche", pourPlan, zoneRecherche, menu);
    if (terme) requestAnimationFrame(lancerRecherche);
    const droite = volet(nomContexte, "droite", pourContexte, bascule, zonePanneau);
    const fermerVolets = () => {
      gauche.basculer(false);
      droite.basculer(false);
    };

    function enTete() {
      const chapitre = livre.chapitres.find((c) => c.id === chapitreId);
      if (!chapitre) return;
      meta.textContent = `${nomChapitre(livre.chapitres, chapitre)} · ${ETATS[chapitre.etat]} · ${pluriel(livre.mots(chapitreId), "mot")}`;
      titre.textContent = chapitre.titre;
      const sections = sectionsDuChapitre(livre, chapitreId);
      const cle = JSON.stringify([livre.chapitres.map((c) => [c.id, c.titre]), sections.map((s) => [s.section.id, s.section.titre, s.passageIds[0] ?? null])]);
      if (menu.dataset["cle"] === cle) return;
      menu.dataset["cle"] = cle;
      remplir(menu, livre.chapitres.map((c) => {
        const a = lien(`/livre/${livre.id}/ecrire/${c.id}`, { "aria-current": c.id === chapitreId && "page" }, titreNumerote(livre.chapitres, c));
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
        const p = panneauIntensite(livre, chapitreId, (id) => { droite.basculer(false); editeur.montrer(id); }, (id) => editeur.lire(id));
        actualiserPanneau = () => p.actualiser();
        remplir(zonePanneau, p.element);
      }
      else panneauHistorique();
    }

    // --- Plan du chapitre ---
    const planChapitre = h("details", { class: "plan-chapitre", open: true });
    // Compteur discret, en bas à droite : la section du curseur, le chapitre, le livre. Une page vaut 250 mots, par convention d'édition.
    const compteur = h("p", { class: "compteur-mots", role: "status", "aria-label": "Mots et pages", title: "Pages estimées à 250 mots par page" });
    const compter = (/** @type {string} */ texte) => texte.match(/[\p{L}\p{N}]\S*/gu)?.length ?? 0;
    function dessinerCompteur() {
      const ligne = (/** @type {string} */ nom, /** @type {number} */ mots) => {
        const pages = mots / 250;
        return h("span", null, h("strong", null, nom), ` ${pluriel(mots, "mot")} · ${pages < 1 ? "moins d'1 page" : pluriel(Math.round(pages), "page")}`);
      };
      const section = passageId ? sectionsDuChapitre(livre, chapitreId).find((s) => s.passageIds.includes(/** @type {string} */ (passageId))) : undefined;
      const motsSection = section?.passageIds.reduce((n, id) => n + compter(livre.moteur.trouverPassage(id)?.texte ?? ""), 0);
      const motsChapitre = livre.mots(chapitreId);
      const motsLivre = livre.chapitres.reduce((n, c) => n + livre.mots(c.id), 0);
      const cle = `${section?.numero}|${motsSection}|${motsChapitre}|${motsLivre}`;
      if (compteur.dataset["cle"] === cle) return;
      compteur.dataset["cle"] = cle;
      remplir(compteur, section && motsSection !== undefined && ligne(`Section ${section.numero}`, motsSection), ligne("Chapitre", motsChapitre), ligne("Livre", motsLivre));
    }
    // Les personnages cités dans le paragraphe du curseur : un bouton par fiche.
    const cites = h("div", { class: "personnages-cites", role: "group", "aria-label": "Personnages cités dans ce paragraphe" });
    function dessinerCites() {
      const personnages = livre.projet.personnages ?? [];
      cites.hidden = personnages.length === 0;
      if (cites.hidden) return;
      const texte = passageId ? livre.moteur.trouverPassage(passageId)?.texte ?? "" : "";
      const presents = reperage(personnages)(texte);
      const cle = presents.map((p) => `${p.id}${p.majLe}`).join("|") || "-";
      if (cites.dataset["cle"] === cle) return;
      cites.dataset["cle"] = cle;
      remplir(cites, h("span", { class: "ba-meta" }, presents.length ? "Cités ici :" : "Aucun personnage cité dans ce paragraphe."),
        presents.map((p) => h("button", { type: "button", class: "discret", title: "Voir la fiche du personnage", onclick: () => montrerPersonnage(livre, p) }, [p.prenom, p.nom].filter(Boolean).join(" "))));
    }
    function dessinerPlan() {
      const chapitre = livre.chapitres.find((c) => c.id === chapitreId);
      if (!chapitre) return;
      // Citation en tête du chapitre : affichée comme dans le livre, modifiable d'un clic.
      const modifierCitation = () => ouvrirDialogue({ titre: "Citation en tête du chapitre" }, (fermer) => formulaire({
        libelle: "Enregistrer",
        annuler: fermer,
        envoyer: ({ citation = "", citationAuteur = "" }) => {
          livre.modifierChapitre(chapitreId, { citation: citation.trim() || null, citationAuteur: citation.trim() ? citationAuteur.trim() || null : null });
          fermer();
        },
      },
        champ({ libelle: "Citation", nom: "citation", lignes: 3, max: 2000, valeur: chapitre.citation ?? "", aide: "Videz le champ pour la retirer. Elle paraît sous le titre du chapitre dans les exports Word, EPUB et PDF." }),
        champ({ libelle: "Auteur ou source", nom: "citationAuteur", max: 300, valeur: chapitre.citationAuteur ?? "", aide: "Ex. : Victor Hugo, Les Contemplations. Vérifiez vous-même le texte et le droit de citer." })));
      remplir(epigraphe, chapitre.citation?.trim()
        ? [h("blockquote", null, h("p", null, chapitre.citation), chapitre.citationAuteur && h("footer", null, chapitre.citationAuteur)),
          h("button", { type: "button", class: "lien", onclick: modifierCitation }, "Modifier la citation")]
        : h("button", { type: "button", class: "lien", onclick: modifierCitation }, "Ajouter une citation en tête de chapitre"));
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
      // La note garde le lien vers la sélection d'où elle vient, sauf si le passage quitte le livre.
      const origine = !deplacer && selection.passageId ? { chapitreId, passageId: selection.passageId, extrait: texte.slice(0, 300) } : null;
      void enregistrerNotes([{ id: crypto.randomUUID(), titre, texte, creeLe: new Date().toISOString(), lien: origine }, ...livre.projet.blocNotes]).then((fait) => {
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
      /** @param {"italique" | "souligne" | "barre" | "surligne"} type @param {Enfant} libelle */
      const forme = (type, libelle) => ({ libelle, coche: editeur.actif(type), inactif: !choisi, aide: sansChoix, action: () => editeur.basculer(type) });
      ouvrirMenu({ x, y, clavier, libelle: "Actions sur le texte", alaFermeture: () => clavier && editeur.reprendre() }, [
        forme("italique", h("i", null, "Italique")),
        forme("souligne", h("u", null, "Souligné")),
        forme("barre", h("s", null, "Barré")),
        forme("surligne", h("mark", null, "Surligné en jaune")),
        { libelle: note === null ? "Ajouter une note…" : "Modifier la note…", inactif: !choisi && note === null, aide: note === null ? sansChoix : undefined, action: annoter },
        {
          libelle: "Insérer une illustration ici…", action: () => {
            const choix = h("input", { type: "file", accept: "image/jpeg,image/png,image/webp" });
            choix.onchange = () => {
              const fichier = choix.files?.[0];
              if (!fichier) return;
              livre.vider();
              void reduire(fichier, 1600, 1600).then((blob) => envoyerImage(livre.id, "illustration", blob)).then((image) => {
                const suivants = livre.moteur.passagesDuChapitre(livre.id, chapitreId);
                const rang = suivants.findIndex((p) => p.id === passageId);
                const [id] = livre.ajouterBlocs(chapitreId, [{ texte: "", forme: { style: "image", image } }], rang < 0 ? undefined : rang + 1);
                dire("Illustration ajoutée. Écrivez sa légende sous l'image ; Retour arrière au début de la légende la retire.");
                if (id) requestAnimationFrame(() => editeur.montrer(id));
              }).catch(signaler);
            };
            choix.click();
          },
        },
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
        "separateur",
        { libelle: "Raccourcis clavier", aide: "Alt + H", action: () => aideRaccourcis() },
      ]);
    }
    const pourActions = h("button", {
      class: "discret", "aria-haspopup": "menu", onmousedown: (/** @type {Event} */ e) => e.preventDefault(),
      onclick: () => {
        const cadre = pourActions.getBoundingClientRect();
        menuActions(cadre.left, cadre.bottom + 4, true);
      },
    }, "Actions");
    // Clic droit sur une sélection : le menu d'actions. Clic droit sans sélection : le menu du navigateur,
    // avec ses corrections d'orthographe. L'état est lu avant le clic, car certains navigateurs sélectionnent le mot visé.
    let choixAvantClic = false;
    editeur.montage.addEventListener("mousedown", (e) => {
      if (e.button === 2) choixAvantClic = !!editeur.texteChoisi().trim();
    }, true);
    editeur.montage.addEventListener("contextmenu", (e) => {
      // Ouvert au clavier, l'événement n'a pas de position.
      const clavier = e.button !== 2 && !e.clientX && !e.clientY;
      if (e.ctrlKey || e.shiftKey || e.metaKey || (!clavier && !choixAvantClic)) return;
      e.preventDefault();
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
      const p = panneauBlocNotes({
        livre, chapitreId, curseur: () => passageId, selection: () => selection,
        montrer: (id) => { droite.basculer(false); editeur.montrer(id); }, inserer: (texte) => editeur.inserer(texte),
      });
      actualiserPanneau = p.actualiser;
      remplir(zonePanneau, p.element);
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
            lancerIa(livre, { type: valide ? "chapitre" : "extrait", etapes: sections.map((section) => ({ chapitreId, section, referenceIds, conseils: conseilsPourRedaction(livre, chapitreId) })) });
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
    if (intensiteOuverte) ouvrirIntensite();
    remplir(element,
      gauche.aside,
      h("section", { class: "feuille" },
        h("div", { class: "commandes", onclick: (/** @type {Event} */ e) => { if (e.target !== pourOutils && /** @type {Element} */ (e.target).closest("button")) ouvrirOutils(false); } },
          pourPlan, pourContexte, pourConcentration, pourOutils, pourIntensite, voix.declencheur, reglages.declencheur, pourActions,
          pourOrthographe,
          h("button", { class: "discret", onclick: () => void livre.toutControler().then(() => naviguer(`/livre/${livre.id}/verifier`), signaler) }, "Relire"),
        ),
        meta, titre, epigraphe, planChapitre, cites, editeur.outils, editeur.montage,
      ),
      voix.barre,
      compteur,
      reglages.panneau,
      droite.aside,
    );
    enTete();
    dessinerCites();
    dessinerCompteur();
    dessinerPlan();
    ouvrirPanneau();
    editeur.actualiser(passageId);
    const fautes = soulignement(livre, editeur, { passages: () => textesDe(chapitreId), textesDuLivre: () => livre.chapitres.flatMap((c) => textesDe(c.id).map((p) => p.texte)) });

    return {
      chapitreId,
      /** Alt+F : le champ de recherche, volet ouvert s'il est replié ou masqué. */
      rechercher() {
        const r = champRecherche.getBoundingClientRect();
        if (r.width === 0 || r.right <= 0 || r.left >= innerWidth) gauche.basculer(true);
        requestAnimationFrame(() => { champRecherche.focus(); champRecherche.select(); });
      },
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
          dessinerCites();
          dessinerCompteur();
          fautes.planifier();
        }
        actualiserPanneau?.(contenu);
        fenetre?.panneau.actualiser();
      },
      basculerIntensite,
      basculerVoix: () => voix.basculer(),
      orthographe: () => pourOrthographe.click(),
      /** Ouvre ou referme le volet des chapitres et sections. */
      chapitres: () => gauche.basculer(!gauche.aside.classList.contains("ouvert")),
      actions() {
        const cadre = editeur.montage.getBoundingClientRect();
        menuActions(cadre.left + 24, Math.max(cadre.top, 80), true);
      },
      reglages: () => { if (concentration) reglages.declencheur.click(); else dire("Les réglages de l'écriture s'ouvrent en mode sans distraction (Alt + C)."); },
      /** Ferme la barre de lecture si elle est ouverte. */
      /** Ferme le panneau de réglages s'il est ouvert. */
      fermerReglages() {
        if (!reglages.ouvert()) return false;
        reglages.fermer();
        return true;
      },
      fermerVoix() {
        if (!voix.ouverte) return false;
        voix.fermerBarre();
        return true;
      },
      fermer() {
        voix.fermer();
        fermerIntensite();
        fermerPanneau?.();
        fautes.arreter();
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
      document.body.classList.remove("en-concentration");
      delete document.body.dataset["teinte"];
    },
  };
}
