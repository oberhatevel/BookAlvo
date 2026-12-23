import { Extension, Node, type JSONContent } from "@tiptap/core";
import Bold from "@tiptap/extension-bold";
import Italic from "@tiptap/extension-italic";
import Text from "@tiptap/extension-text";
import { Placeholder, UndoRedo } from "@tiptap/extensions";
import type { Node as NoeudPM } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Forme, Passage } from "../../../src/index.ts";
import type { Paragraphe } from "./reconcilier.ts";

const Doc = Node.create({ name: "doc", topNode: true, content: "passage+" });

/** Un paragraphe de l'éditeur est un passage du moteur. */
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
        renderHTML: ({ id }) => (id ? { "data-id": id as string } : {}),
      },
      style: {
        default: null,
        parseHTML: (el) =>
          el.getAttribute("data-style") ?? (/^H\d$/.test(el.tagName) ? "titre" : el.tagName === "LI" ? "puce" : null),
        renderHTML: ({ style }) => (style ? { "data-style": style as string } : {}),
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
        const style = $from.parent.attrs["style"] as string | null;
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

export interface Marque {
  passageId: string;
  debut: number;
  fin: number;
  ton: string;
}

export const cleMarques = new PluginKey<DecorationSet>("marques");

/** Souligne les affirmations vérifiées, comme les annotations d'un correcteur. */
const Marques = Extension.create({
  name: "marques",
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: cleMarques,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, precedentes) {
            const marques = tr.getMeta(cleMarques) as Marque[] | undefined;
            if (!marques) return precedentes.map(tr.mapping, tr.doc);
            const decorations: Decoration[] = [];
            tr.doc.forEach((noeud, position) => {
              const siennes = marques.filter((m) => m.passageId === noeud.attrs["id"]);
              for (const m of siennes) {
                if (m.fin > noeud.content.size) continue;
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

const MARQUES = { gras: "bold", italique: "italic" } as const;

export function versEditeur(passages: Passage[]): JSONContent {
  const content = passages.map((p): JSONContent => {
    const marques = p.forme?.marques ?? [];
    const bornes = [...new Set([0, p.texte.length, ...marques.flatMap((m) => [m.de, m.a])])]
      .filter((b) => b <= p.texte.length)
      .sort((a, b) => a - b);
    return {
      type: "passage",
      attrs: { id: p.id, style: p.forme?.style ?? null },
      content: bornes.slice(1).map((fin, i) => ({
        type: "text",
        text: p.texte.slice(bornes[i], fin),
        marks: marques.filter((m) => m.de <= bornes[i]! && m.a >= fin).map((m) => ({ type: MARQUES[m.type] })),
      })),
    };
  });
  return { type: "doc", content: content.length ? content : [{ type: "passage" }] };
}

export function depuisEditeur(doc: NoeudPM): Paragraphe[] {
  const resultat: Paragraphe[] = [];
  doc.forEach((noeud) => {
    const marques: NonNullable<Forme["marques"]> = [];
    noeud.forEach((texte, de) => {
      for (const type of ["gras", "italique"] as const) {
        if (!texte.marks.some((m) => m.type.name === MARQUES[type])) continue;
        const derniere = marques.findLast((m) => m.type === type);
        if (derniere?.a === de) derniere.a += texte.nodeSize;
        else marques.push({ de, a: de + texte.nodeSize, type });
      }
    });
    const style = noeud.attrs["style"] as NonNullable<Forme["style"]> | null;
    const forme: Forme = { ...(style && { style }), ...(marques.length && { marques }) };
    resultat.push({
      id: noeud.attrs["id"] as string | null,
      texte: noeud.textContent,
      ...(Object.keys(forme).length && { forme }),
    });
  });
  return resultat;
}
