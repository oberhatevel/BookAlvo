// L'éditeur de texte d'un chapitre et sa barre de mise en forme.
/** @import { Marque, Selection } from "../types.d.ts" */
/** @import { Livre } from "../livre/livre.js?v=a54e930d63" */
import { Editor } from "../bibliotheques/tiptap.js?v=a54e930d63";
import { etatEnonce } from "../livre/etat.js?v=a54e930d63";
import { h, signaler } from "../noyau/dom.js?v=a54e930d63";
import { actualiser as transmettrePassage, reconcilier } from "./reconcilier.js?v=a54e930d63";
import { cleMarques, depuisEditeur, extensions, versEditeur } from "./schema.js?v=a54e930d63";

const INTERNE = "bookalvo";
const STYLES = { "": "Texte", titre: "Intertitre", citation: "Citation", puce: "Liste", scene: "Séparation de scène" };

/** @param {{ livre: Livre, chapitreId: string, selectionner: (s: Selection) => void }} o */
export function creerEditeur({ livre, chapitreId, selectionner }) {
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let attente;
  let vueTexte = livre.versionTexte;
  let cleAffichee = "";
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

  // --- Barre de mise en forme ---
  const garder = (/** @type {Event} */ e) => e.preventDefault();
  const style = h("select", {
    "aria-label": "Style du paragraphe",
    onchange: () => editor.chain().focus().updateAttributes("passage", { style: style.value || null }).run(),
  }, Object.entries(STYLES).map(([v, l]) => h("option", { value: v }, l)));
  /** @param {import("../noyau/dom.js?v=a54e930d63").Enfant} libelle @param {() => void} action */
  const bouton = (libelle, action) => h("button", { type: "button", onmousedown: garder, onclick: action }, libelle);
  const gras = bouton(h("b", null, "Gras"), () => editor.chain().focus().toggleBold().run());
  const italique = bouton(h("i", null, "Italique"), () => editor.chain().focus().toggleItalic().run());
  const annuler = bouton("Annuler", () => editor.chain().focus().undo().run());
  const retablir = bouton("Rétablir", () => editor.chain().focus().redo().run());
  const outils = h("div", { class: "outils", role: "toolbar", "aria-label": "Mise en forme" }, style, gras, italique, annuler, retablir);
  function majOutils() {
    if (editor.isDestroyed) return;
    gras.setAttribute("aria-pressed", String(editor.isActive("bold")));
    italique.setAttribute("aria-pressed", String(editor.isActive("italic")));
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
    fermer() {
      vider();
      if (livre.vider === vider) livre.vider = () => {};
      editor.destroy();
    },
  };
}
