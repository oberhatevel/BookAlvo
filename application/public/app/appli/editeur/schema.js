// Structure du texte dans l'éditeur : un paragraphe est un passage du moteur.
/** @import { Forme, Passage } from "../../src/index.js?v=a54e930d63" */
/** @import { JSONContent, NoeudPM } from "../bibliotheques/tiptap.js?v=a54e930d63" */
/** @import { Marque, Paragraphe } from "../types.d.ts" */
import { Bold, Decoration, DecorationSet, Extension, Italic, Node, Placeholder, Plugin, PluginKey, Text, UndoRedo } from "../bibliotheques/tiptap.js?v=a54e930d63";

const Doc = Node.create({ name: "doc", topNode: true, content: "passage+" });

const NoeudPassage = Node.create({
  name: "passage",
  content: "inline*",
  priority: 1000,
  addAttributes() {
    return {
      id: {
        default: null,
        keepOnSplit: false,
        parseHTML: (el) => el.getAttribute("data-id"),
        renderHTML: ({ id }) => (id ? { "data-id": id } : {}),
      },
      style: {
        default: null,
        parseHTML: (el) => el.getAttribute("data-style") ?? (/^H\d$/.test(el.tagName) ? "titre" : el.tagName === "LI" ? "puce" : null),
        renderHTML: ({ style }) => (style ? { "data-style": style } : {}),
      },
    };
  },
  parseHTML() {
    return ["p", "h1", "h2", "h3", "h4", "h5", "h6", "li"].map((tag) => ({ tag }));
  },
  renderHTML({ HTMLAttributes }) {
    return ["p", HTMLAttributes, 0];
  },
  addKeyboardShortcuts() {
    const retirerStyle = () => this.editor.commands.updateAttributes("passage", { style: null });
    return {
      Enter: () => {
        const { $from, empty } = this.editor.state.selection;
        const style = $from.parent.attrs["style"];
        if (style && empty && !$from.parent.textContent) return retirerStyle();
        if ((style === "titre" || style === "scene") && $from.parentOffset === $from.parent.content.size) {
          return this.editor.chain().splitBlock().updateAttributes("passage", { style: null }).run();
        }
        return false;
      },
      Backspace: () => {
        const { $from, empty } = this.editor.state.selection;
        return empty && $from.parentOffset === 0 && $from.parent.attrs["style"] ? retirerStyle() : false;
      },
    };
  },
});

/** @type {PluginKey<DecorationSet>} */
export const cleMarques = new PluginKey("marques");

/** Souligne les affirmations vérifiées, comme les annotations d'un correcteur. */
const Marques = Extension.create({
  name: "marques",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: cleMarques,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, /** @type {DecorationSet} */ precedentes) {
            /** @type {Marque[] | undefined} */
            const marques = tr.getMeta(cleMarques);
            if (!marques) return precedentes.map(tr.mapping, tr.doc);
            /** @type {Decoration[]} */
            const decorations = [];
            tr.doc.forEach((noeud, position) => {
              for (const m of marques) {
                if (m.passageId !== noeud.attrs["id"] || m.fin > noeud.content.size) continue;
                decorations.push(Decoration.inline(position + 1 + m.debut, position + 1 + m.fin, { class: `marque ${m.ton}` }));
              }
            });
            return DecorationSet.create(tr.doc, decorations);
          },
        },
        props: { decorations: (etat) => cleMarques.getState(etat) },
      }),
    ];
  },
});

export const extensions = [
  Doc,
  NoeudPassage,
  Text,
  Bold,
  Italic,
  UndoRedo,
  Placeholder.configure({ placeholder: "Commencez à écrire, ou collez votre texte." }),
  Marques,
];

const MARQUES = /** @type {const} */ ({ gras: "bold", italique: "italic" });

/** @param {Passage[]} passages @returns {JSONContent} */
export function versEditeur(passages) {
  const content = passages.map((p) => {
    const marques = p.forme?.marques ?? [];
    const bornes = [...new Set([0, p.texte.length, ...marques.flatMap((m) => [m.de, m.a])])].filter((b) => b <= p.texte.length).sort((a, b) => a - b);
    return {
      type: "passage",
      attrs: { id: p.id, style: p.forme?.style ?? null },
      content: bornes.slice(1).map((fin, i) => {
        const debut = bornes[i] ?? 0;
        return { type: "text", text: p.texte.slice(debut, fin), marks: marques.filter((m) => m.de <= debut && m.a >= fin).map((m) => ({ type: MARQUES[m.type] })) };
      }),
    };
  });
  return { type: "doc", content: content.length ? content : [{ type: "passage" }] };
}

/** @param {NoeudPM} doc @returns {Paragraphe[]} */
export function depuisEditeur(doc) {
  /** @type {Paragraphe[]} */
  const resultat = [];
  doc.forEach((noeud) => {
    /** @type {NonNullable<Forme["marques"]>} */
    const marques = [];
    noeud.forEach((texte, de) => {
      for (const type of /** @type {const} */ (["gras", "italique"])) {
        if (!texte.marks.some((m) => m.type.name === MARQUES[type])) continue;
        const derniere = marques.findLast((m) => m.type === type);
        if (derniere?.a === de) derniere.a += texte.nodeSize;
        else marques.push({ de, a: de + texte.nodeSize, type });
      }
    });
    /** @type {NonNullable<Forme["style"]> | null} */
    const style = noeud.attrs["style"];
    /** @type {Forme} */
    const forme = { ...(style && { style }), ...(marques.length && { marques }) };
    resultat.push({ id: noeud.attrs["id"], texte: noeud.textContent, ...(Object.keys(forme).length && { forme }) });
  });
  return resultat;
}
