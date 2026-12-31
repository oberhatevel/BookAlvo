// L'éditeur de texte d'un chapitre et sa barre de mise en forme.
/** @import { Marque, Selection } from "../types.d.ts" */
/** @import { Livre } from "../livre/livre.js" */
import { Editor } from "../bibliotheques/tiptap.js";
import { etatEnonce } from "../livre/etat.js";
import { h, signaler } from "../noyau/dom.js";
import { actualiser as transmettrePassage, reconcilier } from "./reconcilier.js";
import { cleFautes, cleLecture, cleMarques, cleRecherche, cleSections, contexte, depuisEditeur, extensions, versEditeur } from "./schema.js";

const INTERNE = "bookalvo";
/** Mises en forme que l'auteur peut poser sur une sélection. */
const MARQUES = /** @type {const} */ ({ gras: "bold", italique: "italic", barre: "barre", souligne: "souligne", surligne: "surligne" });
const STYLES = { "": "Texte", titre: "Intertitre", citation: "Citation", puce: "Liste", scene: "Séparation de scène" };

/**
 * @param {{ livre: Livre, chapitreId: string, selectionner: (s: Selection) => void, sections?: () => Map<string, number>, separateur?: (passageId: string) => void }} o
 *   `sections` : pour chaque paragraphe rattaché, le numéro de couleur de sa section.
 */
export function creerEditeur({ livre, chapitreId, selectionner, sections, separateur }) {
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let attente;
  let vueTexte = livre.versionTexte;
  let cleAffichee = "";
  let cleSectionsAffichee = "";
  contexte.projetId = livre.id;
  contexte.separateur = separateur;
  const montage = h("div");
  const contenu = () => versEditeur(livre.moteur.passagesDuChapitre(livre.id, chapitreId));
  const dansLeChapitre = (/** @type {string} */ id) => {
    const p = livre.moteur.trouverPassage(id);
    return !!p && !p.archive && p.chapitreId === chapitreId;
  };

  const editor = new Editor({
    element: montage,
    extensions,
    content: contenu(),
    editorProps: { attributes: { class: "manuscrit prose", spellcheck: "true", lang: "fr", "aria-label": "Texte du chapitre" } },
    onTransaction({ editor: e, transaction, appendedTransactions }) {
      signalerSelection();
      majOutils();
      if (!transaction.docChanged || transaction.getMeta(INTERNE) || appendedTransactions?.some((t) => t.getMeta(INTERNE))) return;
      const avant = depuisEditeur(transaction.before);
      const apres = depuisEditeur(e.state.doc);
      const structure = avant.length !== apres.length || avant.some((p, i) => p.id !== apres[i]?.id);
      if (structure) {
        // Transmet d'abord les dernières frappes, pour reconnaître une division ou une fusion.
        for (const p of avant) if (p.id && dansLeChapitre(p.id)) transmettrePassage(livre.moteur, p.id, p);
      }
      if ((structure || apres.some((p) => !p.id && p.texte)) && !e.view.composing) transmettre();
      else {
        clearTimeout(attente);
        attente = setTimeout(transmettre, 700);
      }
    },
  });

  function signalerSelection() {
    const { $from, $to, from, to } = editor.state.selection;
    selectionner({
      passageId: $from.parent.attrs["id"] ?? null,
      texte: $from.sameParent($to) ? editor.state.doc.textBetween(from, to) : "",
      debut: $from.parentOffset,
    });
  }

  function transmettre() {
    clearTimeout(attente);
    attente = undefined;
    if (editor.isDestroyed) return;
    try {
      const affiches = depuisEditeur(editor.state.doc);
      const ids = reconcilier(livre.moteur, livre.id, chapitreId, affiches);
      if (ids.some((id, i) => id !== affiches[i]?.id)) {
        const tr = editor.state.tr.setMeta(INTERNE, true).setMeta("addToHistory", false);
        const gras = editor.state.storedMarks;
        editor.state.doc.forEach((noeud, position, i) => {
          if (noeud.attrs["id"] !== ids[i]) tr.setNodeAttribute(position, "id", ids[i] ?? null);
        });
        editor.view.dispatch(gras ? tr.setStoredMarks(gras) : tr);
      }
      const c = livre.chapitres.find((x) => x.id === chapitreId);
      if (c?.etat === "a_rediger" && affiches.some((p) => p.texte)) livre.modifierChapitre(chapitreId, { etat: "brouillon" });
      else livre.change();
      signalerSelection();
    } catch (x) {
      signaler(x);
    }
  }

  const vider = () => {
    if (attente !== undefined) transmettre();
  };
  livre.vider = vider;
  /** @type {NonNullable<Livre["remplacer"]>} */
  const remplacer = (passageId, debut, fin, avant, texte) => {
    let fait = false;
    editor.state.doc.forEach((noeud, position) => {
      if (fait || noeud.attrs["id"] !== passageId || fin > noeud.content.size) return;
      const [de, a] = [position + 1 + debut, position + 1 + fin];
      if (editor.state.doc.textBetween(de, a) !== avant) return;
      editor.view.dispatch(editor.state.tr.insertText(texte, de, a));
      fait = true;
    });
    return fait;
  };
  livre.remplacer = remplacer;

  // --- Barre de mise en forme ---
  const garder = (/** @type {Event} */ e) => e.preventDefault();
  const style = h("select", {
    "aria-label": "Style du paragraphe",
    onchange: () => editor.chain().focus().updateAttributes("passage", { style: style.value || null }).run(),
  }, Object.entries(STYLES).map(([v, l]) => h("option", { value: v }, l)));
  /** @param {import("../noyau/dom.js").Enfant} libelle @param {() => void} action */
  const bouton = (libelle, action) => h("button", { type: "button", onmousedown: garder, onclick: action }, libelle);
  /** Une lettre à l'écran, le nom entier pour les lecteurs d'écran et au survol. @param {string} nom @param {import("../noyau/dom.js").Enfant} lettre @param {() => void} action */
  const lettre = (nom, lettre, action) => {
    const b = bouton(lettre, action);
    b.className = "lettre";
    b.setAttribute("aria-label", nom);
    b.title = nom;
    return b;
  };
  const gras = lettre("Gras", h("b", { "aria-hidden": "true" }, "G"), () => editor.chain().focus().toggleBold().run());
  const italique = lettre("Italique", h("i", { "aria-hidden": "true" }, "I"), () => editor.chain().focus().toggleItalic().run());
  const barre = lettre("Barré", h("s", { "aria-hidden": "true" }, "B"), () => editor.chain().focus().toggleMark("barre").run());
  const souligne = lettre("Souligné", h("u", { "aria-hidden": "true" }, "U"), () => editor.chain().focus().toggleMark("souligne").run());
  const surligne = lettre("Surligné", h("mark", { "aria-hidden": "true" }, "S"), () => editor.chain().focus().toggleMark("surligne").run());
  /** @param {string} nom @param {string} fleche @param {() => void} action */
  const icone = (nom, fleche, action) => {
    const b = bouton(h("span", { "aria-hidden": "true" }, fleche), action);
    b.className = "icone";
    b.setAttribute("aria-label", nom);
    b.title = nom;
    return b;
  };
  const annuler = icone("Annuler", "↶", () => editor.chain().focus().undo().run());
  const retablir = icone("Rétablir", "↷", () => editor.chain().focus().redo().run());
  const outils = h("div", { class: "outils", role: "toolbar", "aria-label": "Mise en forme" }, style, gras, italique, souligne, barre, surligne, annuler, retablir);
  function majOutils() {
    if (editor.isDestroyed) return;
    gras.setAttribute("aria-pressed", String(editor.isActive("bold")));
    italique.setAttribute("aria-pressed", String(editor.isActive("italic")));
    barre.setAttribute("aria-pressed", String(editor.isActive("barre")));
    souligne.setAttribute("aria-pressed", String(editor.isActive("souligne")));
    surligne.setAttribute("aria-pressed", String(editor.isActive("surligne")));
    style.value = editor.getAttributes("passage")["style"] ?? "";
    annuler.disabled = !editor.can().undo();
    retablir.disabled = !editor.can().redo();
  }
  majOutils();

  return {
    outils,
    montage,
    /** Le livre ou le paragraphe actif a changé. @param {string | null} actif seul lui porte l'annotation appuyée */
    actualiser(actif) {
      if (editor.isDestroyed) return;
      // Texte modifié ailleurs : insertion d'une proposition ou retour à une version.
      if (vueTexte !== livre.versionTexte) {
        vueTexte = livre.versionTexte;
        editor.chain().setMeta(INTERNE, true).setContent(contenu(), { emitUpdate: false }).run();
      }
      const carte = sections?.() ?? new Map();
      const cleCarte = JSON.stringify([...carte]) + livre.versionTexte;
      if (cleCarte !== cleSectionsAffichee) {
        cleSectionsAffichee = cleCarte;
        editor.view.dispatch(editor.state.tr.setMeta(cleSections, carte).setMeta("addToHistory", false));
      }
      if (attente !== undefined) return;
      /** @type {Marque[]} */
      const marques = livre.moteur.enonces(livre.id)
        .filter((e) => !e.obsolete && dansLeChapitre(e.passageId))
        .map((e) => ({ passageId: e.passageId, debut: e.debut, fin: e.fin, ton: etatEnonce(livre, e).ton + (e.passageId === actif ? " actif" : "") }));
      const cle = JSON.stringify(marques) + livre.versionTexte;
      if (cle === cleAffichee) return;
      cleAffichee = cle;
      editor.view.dispatch(editor.state.tr.setMeta(cleMarques, marques).setMeta("addToHistory", false));
    },
    /** Souligne les fautes relevées ; le correcteur du navigateur se tait alors, pour ne pas souligner deux fois. @param {import("../livre/correcteur.js").Signalement[] | null} fautes */
    fautes(fautes) {
      if (editor.isDestroyed) return;
      editor.view.dom.setAttribute("spellcheck", fautes ? "false" : "true");
      editor.view.dispatch(editor.state.tr.setMeta(cleFautes, fautes ?? []).setMeta("addToHistory", false));
    },
    /** La faute soulignée à cet endroit de l'écran, avec de quoi la remplacer. @param {number} x @param {number} y */
    fauteA(x, y) {
      const position = editor.view.posAtCoords({ left: x, top: y })?.pos;
      const trait = position === undefined ? undefined : cleFautes.getState(editor.state)?.find(position, position)[0];
      if (!trait) return null;
      return {
        faute: /** @type {import("../livre/correcteur.js").Signalement} */ (trait.spec.faute),
        /** @param {string} texte */
        remplacer(texte) {
          // Le trait a pu bouger avec la frappe : sa position est relue au moment de corriger.
          const actuel = cleFautes.getState(editor.state)?.find().find((d) => d.spec.faute === trait.spec.faute);
          if (actuel && texte) editor.chain().focus().insertContentAt({ from: actuel.from, to: actuel.to }, texte).run();
        },
      };
    },
    /** Surligne les occurrences d'un terme ; une chaîne vide retire le surlignage. @param {string} terme */
    rechercher(terme) {
      if (!editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(cleRecherche, { terme }).setMeta("addToHistory", false));
    },
    /** Fait venir à l'écran la n-ième occurrence surlignée d'un paragraphe, et y place le curseur. @param {string} id @param {number} rang */
    montrerOccurrence(id, rang) {
      editor.state.doc.forEach((noeud, position) => {
        if (noeud.attrs["id"] !== id) return;
        const trait = cleRecherche.getState(editor.state)?.decorations.find(position, position + noeud.nodeSize)[rang];
        editor.commands.focus(trait ? trait.to : position + 1, { scrollIntoView: false });
        requestAnimationFrame(() => {
          if (editor.isDestroyed) return;
          const el = trait ? editor.view.domAtPos(trait.from + 1).node : editor.view.nodeDOM(position);
          (el instanceof HTMLElement ? el : el?.parentElement)?.scrollIntoView({ block: "center" });
        });
      });
    },
    /** Surligne un paragraphe et le fait venir à l'écran, sans déplacer le curseur ; null retire le surlignage. @param {string | null} id */
    lire(id) {
      if (editor.isDestroyed) return;
      editor.view.dispatch(editor.state.tr.setMeta(cleLecture, { id }).setMeta("addToHistory", false));
      if (!id) return;
      editor.state.doc.forEach((noeud, position) => {
        if (noeud.attrs["id"] !== id) return;
        const el = editor.view.nodeDOM(position);
        if (el instanceof HTMLElement) el.scrollIntoView({ block: "center", behavior: "smooth" });
      });
    },
    /** Place le curseur dans un paragraphe et le montre. @param {string} cible */
    montrer(cible) {
      editor.state.doc.forEach((noeud, position) => {
        if (noeud.attrs["id"] !== cible) return;
        editor.commands.focus(position + 1, { scrollIntoView: false });
        // La page doit avoir sa hauteur définitive.
        requestAnimationFrame(() => {
          const el = editor.isDestroyed ? null : editor.view.nodeDOM(position);
          if (el instanceof HTMLElement) el.scrollIntoView({ block: "center" });
        });
      });
    },
    /** @param {keyof typeof MARQUES} type */
    basculer(type) {
      editor.chain().focus().toggleMark(MARQUES[type]).run();
    },
    /** @param {keyof typeof MARQUES} type */
    actif: (type) => editor.isActive(MARQUES[type]),
    /** Le texte sélectionné, paragraphes séparés par un saut de ligne. */
    texteChoisi() {
      const { from, to } = editor.state.selection;
      return editor.state.doc.textBetween(from, to, "\n");
    },
    /** La note de l'auteur sous le curseur, s'il y en a une. @returns {string | null} */
    note: () => (editor.isActive("note") ? (editor.getAttributes("note")["texte"] ?? "") : null),
    /** Pose, remplace ou retire (texte vide) la note de la sélection ou celle du curseur. @param {string} texte */
    annoter(texte) {
      const chaine = editor.chain().focus();
      if (editor.state.selection.empty) chaine.extendMarkRange("note");
      if (texte.trim()) chaine.setMark("note", { texte: texte.trim() }).run();
      else chaine.unsetMark("note").run();
    },
    /** Insère du texte au curseur ; chaque ligne devient un paragraphe. @param {string} texte */
    inserer(texte) {
      const lignes = texte.split("\n").map((l) => l.trim()).filter(Boolean);
      if (!lignes.length) return;
      const [seule] = lignes;
      editor.chain().focus().insertContent(lignes.length === 1 && seule ? seule : lignes.map((l) => ({ type: "passage", content: [{ type: "text", text: l }] }))).run();
    },
    retirerSelection() {
      editor.chain().focus().deleteSelection().run();
    },
    /** Rend la main au clavier après un menu ou un dialogue. */
    reprendre() {
      if (!editor.isDestroyed) editor.commands.focus(undefined, { scrollIntoView: false });
    },
    fermer() {
      vider();
      if (livre.vider === vider) livre.vider = () => {};
      if (livre.remplacer === remplacer) livre.remplacer = undefined;
      editor.destroy();
    },
  };
}
