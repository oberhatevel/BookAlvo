import type { Editor } from "@tiptap/core";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { useEffect, useRef } from "react";
import { signaler } from "../composants.tsx";
import { etatEnonce, useLivre } from "../livre/contexte.ts";
import { actualiser, reconcilier } from "./reconcilier.ts";
import { cleMarques, depuisEditeur, extensions, versEditeur, type Marque } from "./schema.ts";

export interface Selection {
  passageId: string | null;
  /** Texte sélectionné, s'il tient dans un seul paragraphe. */
  texte: string;
  debut: number;
}

const INTERNE = "bookalvo";

export function Editeur({ chapitreId, selectionner, cible, actif }: {
  chapitreId: string;
  selectionner: (s: Selection) => void;
  /** Paragraphe à montrer à l'ouverture. */
  cible?: string;
  /** Paragraphe où se trouve le curseur : seul lui porte l'annotation appuyée. */
  actif: string | null;
}) {
  const livre = useLivre();
  const attente = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Dernier texte affiché : reste lisible même si l'éditeur vient d'être fermé. */
  const affiche = useRef<Editor["state"]["doc"]>(undefined);
  const contenu = () => versEditeur(livre.moteur.passagesDuChapitre(livre.id, chapitreId));

  const editor = useEditor({
    extensions,
    content: contenu(),
    editorProps: { attributes: { class: "manuscrit prose", spellcheck: "true", lang: "fr", "aria-label": "Texte du chapitre" } },
    onTransaction({ editor, transaction, appendedTransactions }) {
      signalerSelection(editor);
      if (!transaction.docChanged || transaction.getMeta(INTERNE) || appendedTransactions?.some((t) => t.getMeta(INTERNE))) return;
      affiche.current = editor.state.doc;
      const avant = depuisEditeur(transaction.before);
      const apres = depuisEditeur(editor.state.doc);
      const structure = avant.length !== apres.length || avant.some((p, i) => p.id !== apres[i]!.id);
      if (structure) {
        // Transmet d'abord les dernières frappes, pour reconnaître une division ou une fusion.
        for (const p of avant) if (p.id && dansLeChapitre(p.id)) actualiser(livre.moteur, p.id, p);
      }
      if ((structure || apres.some((p) => !p.id && p.texte)) && !editor.view.composing) transmettre(editor);
      else {
        clearTimeout(attente.current);
        attente.current = setTimeout(() => transmettre(editor), 700);
      }
    },
  }, [chapitreId]);

  const dansLeChapitre = (id: string) => {
    const p = livre.moteur.trouverPassage(id);
    return p && !p.archive && p.chapitreId === chapitreId;
  };

  function signalerSelection(e: Editor) {
    const { $from, $to, from, to } = e.state.selection;
    const unique = $from.sameParent($to);
    selectionner({
      passageId: ($from.parent.attrs["id"] as string | null) ?? null,
      texte: unique ? e.state.doc.textBetween(from, to) : "",
      debut: $from.parentOffset,
    });
  }

  function transmettre(e: Editor) {
    clearTimeout(attente.current);
    attente.current = undefined;
    try {
      const doc = e.isDestroyed ? affiche.current : e.state.doc;
      if (!doc) return;
      const affiches = depuisEditeur(doc);
      const ids = reconcilier(livre.moteur, livre.id, chapitreId, affiches);
      if (!e.isDestroyed && ids.some((id, i) => id !== affiches[i]!.id)) {
        const tr = e.state.tr.setMeta(INTERNE, true).setMeta("addToHistory", false);
        const gras = e.state.storedMarks;
        e.state.doc.forEach((noeud, position, i) => {
          if (noeud.attrs["id"] !== ids[i]) tr.setNodeAttribute(position, "id", ids[i] ?? null);
        });
        e.view.dispatch(gras ? tr.setStoredMarks(gras) : tr);
      }
      const c = livre.chapitres.find((c) => c.id === chapitreId);
      if (c?.etat === "a_rediger" && affiches.some((p) => p.texte)) livre.modifierChapitre(chapitreId, { etat: "brouillon" });
      else livre.change();
      if (!e.isDestroyed) signalerSelection(e);
    } catch (x) {
      signaler(x);
    }
  }

  useEffect(() => {
    if (!editor) return;
    const vider = () => { if (attente.current !== undefined) transmettre(editor); };
    livre.vider = vider;
    return () => {
      vider();
      if (livre.vider === vider) livre.vider = () => {};
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, livre, chapitreId]);

  // Texte modifié ailleurs : insertion d'une proposition ou retour à une version.
  const vue = useRef(livre.versionTexte);
  useEffect(() => {
    if (!editor || vue.current === livre.versionTexte) return;
    vue.current = livre.versionTexte;
    editor.chain().setMeta(INTERNE, true).setContent(contenu(), { emitUpdate: false }).run();
  });

  // Soulignements des affirmations.
  const marques: Marque[] = livre.moteur.enonces(livre.id)
    .filter((e) => !e.obsolete && dansLeChapitre(e.passageId))
    .map((e) => ({ passageId: e.passageId, debut: e.debut, fin: e.fin, ton: etatEnonce(livre, e).ton + (e.passageId === actif ? " actif" : "") }));
  const cle = JSON.stringify(marques) + livre.versionTexte;
  useEffect(() => {
    if (editor && attente.current === undefined) {
      editor.view.dispatch(editor.state.tr.setMeta(cleMarques, marques).setMeta("addToHistory", false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, cle]);

  useEffect(() => {
    if (!editor || !cible) return;
    editor.state.doc.forEach((noeud, position) => {
      if (noeud.attrs["id"] !== cible) return;
      editor.commands.focus(position + 1, { scrollIntoView: false });
      // La page doit avoir sa hauteur définitive.
      requestAnimationFrame(() => { const el = editor.view.nodeDOM(position); if (el instanceof HTMLElement) el.scrollIntoView({ block: "center" }); });
    });
  }, [editor, cible]);

  if (!editor) return null;
  return (
    <>
      <BarreOutils editor={editor} />
      <EditorContent editor={editor} />
    </>
  );
}

const STYLES = { "": "Texte", titre: "Intertitre", citation: "Citation", puce: "Liste", scene: "Séparation de scène" };

function BarreOutils({ editor }: { editor: Editor }) {
  const e = useEditorState({
    editor,
    selector: ({ editor }) => ({
      gras: editor.isActive("bold"), italique: editor.isActive("italic"),
      style: (editor.getAttributes("passage")["style"] as string | null) ?? "",
      annuler: editor.can().undo(), retablir: editor.can().redo(),
    }),
  });
  const garder = (ev: React.MouseEvent) => ev.preventDefault();
  return (
    <div className="outils" role="toolbar" aria-label="Mise en forme">
      <select aria-label="Style du paragraphe" value={e.style} onChange={(ev) => editor.chain().focus().updateAttributes("passage", { style: ev.target.value || null }).run()}>
        {Object.entries(STYLES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      <button type="button" aria-pressed={e.gras} onMouseDown={garder} onClick={() => editor.chain().focus().toggleBold().run()}><b>Gras</b></button>
      <button type="button" aria-pressed={e.italique} onMouseDown={garder} onClick={() => editor.chain().focus().toggleItalic().run()}><i>Italique</i></button>
      <button type="button" disabled={!e.annuler} onMouseDown={garder} onClick={() => editor.chain().focus().undo().run()}>Annuler</button>
      <button type="button" disabled={!e.retablir} onMouseDown={garder} onClick={() => editor.chain().focus().redo().run()}>Rétablir</button>
    </div>
  );
}
