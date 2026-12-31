// Structure du texte dans l'éditeur : un paragraphe est un passage du moteur.
/** @import { Forme, Passage } from "../../src/index.js" */
/** @import { JSONContent, NoeudPM } from "../bibliotheques/tiptap.js" */
/** @import { Marque, Paragraphe } from "../types.d.ts" */
import { occurrences } from "../livre/recherche.js";
import { Bold, Decoration, DecorationSet, Extension, Italic, Mark, Node, Placeholder, Plugin, PluginKey, Text, UndoRedo } from "../bibliotheques/tiptap.js";

/** Le livre affiché : sert à former l'adresse de ses images. `separateur` est appelé quand l'auteur valide un paragraphe « *** ». */
export const contexte = { projetId: "", separateur: /** @type {((passageId: string) => void) | undefined} */ (undefined) };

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
      // Illustration : l'image est dessinée au-dessus du paragraphe, qui en porte la légende.
      image: {
        default: null,
        keepOnSplit: false,
        parseHTML: () => null,
        renderHTML: ({ image }) => (image ? {
          "data-image": image.id,
          style: `--image: url("/api/projets/${contexte.projetId}/images/${image.id}"); --ratio: ${image.largeur} / ${image.hauteur}; --largeur: ${image.largeur}px`,
        } : {}),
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
    const retirerStyle = () => this.editor.commands.updateAttributes("passage", { style: null, image: null });
    return {
      Enter: () => {
        const { $from, empty } = this.editor.state.selection;
        const style = $from.parent.attrs["style"];
        // « *** » puis Entrée : le paragraphe se vide et ouvre une nouvelle section du plan détaillé.
        const id = $from.parent.attrs["id"];
        const separateur = contexte.separateur;
        if (empty && id && separateur && !style && $from.parent.textContent.trim() === "***") {
          this.editor.chain().deleteRange({ from: $from.start(), to: $from.end() }).run();
          queueMicrotask(() => separateur(id));
          return true;
        }
        if (style && empty && !$from.parent.textContent) return retirerStyle();
        if (style === "image" || ((style === "titre" || style === "scene") && $from.parentOffset === $from.parent.content.size)) {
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

/** @typedef {import("../livre/correcteur.js").Signalement} Signalement */
/** @type {PluginKey<DecorationSet>} */
export const cleFautes = new PluginKey("fautes");

/** Souligne les fautes relevées par le correcteur. Rien n'est écrit dans le texte ; un mot retouché perd son trait. */
const Fautes = Extension.create({
  name: "fautes",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: cleFautes,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, /** @type {DecorationSet} */ precedentes) {
            /** @type {Signalement[] | undefined} */
            const fautes = tr.getMeta(cleFautes);
            if (!fautes) {
              if (!tr.docChanged) return precedentes;
              const suivies = precedentes.map(tr.mapping, tr.doc);
              const perimees = suivies.find().filter((d) => tr.doc.textBetween(d.from, d.to) !== d.spec.faute.avant);
              return perimees.length ? suivies.remove(perimees) : suivies;
            }
            /** @type {Decoration[]} */
            const decorations = [];
            tr.doc.forEach((noeud, position) => {
              for (const f of fautes) {
                if (f.passageId !== noeud.attrs["id"] || f.fin > noeud.content.size || noeud.textBetween(f.debut, f.fin) !== f.avant) continue;
                decorations.push(Decoration.inline(position + 1 + f.debut, position + 1 + f.fin, { class: f.orthographe ? "faute" : "faute grammaire" }, { faute: f }));
              }
            });
            return DecorationSet.create(tr.doc, decorations);
          },
        },
        props: { decorations: (etat) => cleFautes.getState(etat) },
      }),
    ];
  },
});

/** @type {PluginKey<{ terme: string, decorations: DecorationSet }>} */
export const cleRecherche = new PluginKey("recherche");

/** Surligne les occurrences du terme cherché. Rien n'est écrit dans le texte ; le surlignage suit la frappe. */
const Recherche = Extension.create({
  name: "recherche",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: cleRecherche,
        state: {
          init: () => ({ terme: "", decorations: DecorationSet.empty }),
          apply(tr, /** @type {{ terme: string, decorations: DecorationSet }} */ etat) {
            /** @type {{ terme: string } | undefined} */
            const demande = tr.getMeta(cleRecherche);
            if (!demande && !tr.docChanged) return etat;
            const terme = demande ? demande.terme : etat.terme;
            if (!terme.trim()) return { terme: "", decorations: DecorationSet.empty };
            /** @type {Decoration[]} */
            const decorations = [];
            tr.doc.forEach((noeud, position) => {
              if (!noeud.isTextblock) return;
              // Une image ou un saut compte pour un caractère, comme dans le document.
              for (const o of occurrences(noeud.textBetween(0, noeud.content.size, undefined, "\ufffc"), terme)) {
                decorations.push(Decoration.inline(position + 1 + o.debut, position + 1 + o.fin, { class: "trouve" }));
              }
            });
            return { terme, decorations: DecorationSet.create(tr.doc, decorations) };
          },
        },
        props: { decorations: (etat) => cleRecherche.getState(etat)?.decorations },
      }),
    ];
  },
});

const Barre = Mark.create({ name: "barre", parseHTML: () => [{ tag: "s" }, { tag: "del" }, { tag: "strike" }], renderHTML: () => ["s", 0] });
const Souligne = Mark.create({
  name: "souligne", parseHTML: () => [{ tag: "u" }], renderHTML: () => ["u", 0],
  addKeyboardShortcuts() { return { "Mod-u": () => this.editor.commands.toggleMark("souligne") }; },
});
const Surligne = Mark.create({ name: "surligne", parseHTML: () => [{ tag: "mark" }], renderHTML: () => ["mark", 0] });
/** Remarque de l'auteur sur un passage : hors du livre, jamais exportée. */
const Note = Mark.create({
  name: "note",
  inclusive: false,
  addAttributes() {
    return { texte: { default: "", parseHTML: (/** @type {HTMLElement} */ el) => el.getAttribute("data-note") ?? "", renderHTML: (/** @type {{ texte: string }} */ { texte }) => ({ "data-note": texte, title: texte }) } };
  },
  parseHTML: () => [{ tag: "span[data-note]" }],
  renderHTML: ({ HTMLAttributes }) => ["span", { ...HTMLAttributes, class: "note-auteur" }, 0],
});

/** @type {PluginKey<{ carte: Map<string, number>, decorations: DecorationSet }>} */
export const cleSections = new PluginKey("sections");

/**
 * Colore le fond des paragraphes selon leur section. Un paragraphe sans rattachement suit celui qui le précède :
 * un paragraphe coupé en deux garde sa couleur des deux côtés.
 */
const Sections = Extension.create({
  name: "sections",
  addProseMirrorPlugins() {
    /** @param {NoeudPM} doc @param {Map<string, number>} carte */
    const colorer = (doc, carte) => {
      /** @type {Decoration[]} */
      const decorations = [];
      /** @type {number | undefined} */
      let couleur;
      doc.forEach((noeud, position) => {
        const propre = carte.get(noeud.attrs["id"]);
        // Une nouvelle section commence : « *** » la sépare de ce qui précède. Rien n'est écrit dans le texte.
        if (propre !== undefined && propre !== couleur && position > 0) {
          decorations.push(Decoration.widget(position, () => {
            const trait = document.createElement("div");
            trait.className = "separateur-section";
            trait.contentEditable = "false";
            trait.setAttribute("aria-hidden", "true");
            trait.textContent = "***";
            return trait;
          }, { side: -1, key: `separateur-${noeud.attrs["id"]}`, ignoreSelection: true }));
        }
        couleur = propre ?? couleur;
        if (couleur !== undefined) decorations.push(Decoration.node(position, position + noeud.nodeSize, { class: `de-section couleur-${couleur}` }));
      });
      return DecorationSet.create(doc, decorations);
    };
    return [
      new Plugin({
        key: cleSections,
        state: {
          init: () => ({ carte: new Map(), decorations: DecorationSet.empty }),
          apply(tr, precedent) {
            /** @type {Map<string, number> | undefined} */
            const carte = tr.getMeta(cleSections);
            if (!carte && !tr.docChanged) return precedent;
            return { carte: carte ?? precedent.carte, decorations: colorer(tr.doc, carte ?? precedent.carte) };
          },
        },
        props: { decorations: (etat) => cleSections.getState(etat)?.decorations },
      }),
    ];
  },
});

/** @type {PluginKey<{ id: string | null, decorations: DecorationSet }>} */
export const cleLecture = new PluginKey("lecture");

/** Surligne le paragraphe en cours pendant la lecture animée de la roue Alvo. Rien n'est écrit dans le texte. */
const Lecture = Extension.create({
  name: "lecture",
  addProseMirrorPlugins() {
    /** @param {NoeudPM} doc @param {string | null} id */
    const marquer = (doc, id) => {
      /** @type {Decoration[]} */
      const decorations = [];
      if (id) doc.forEach((noeud, position) => { if (noeud.attrs["id"] === id) decorations.push(Decoration.node(position, position + noeud.nodeSize, { class: "en-lecture" })); });
      return DecorationSet.create(doc, decorations);
    };
    return [
      new Plugin({
        key: cleLecture,
        state: {
          init: () => ({ id: /** @type {string | null} */ (null), decorations: DecorationSet.empty }),
          apply(tr, precedent) {
            /** @type {{ id: string | null } | undefined} */
            const demande = tr.getMeta(cleLecture);
            if (!demande && !tr.docChanged) return precedent;
            const id = demande ? demande.id : precedent.id;
            return { id, decorations: marquer(tr.doc, id) };
          },
        },
        props: { decorations: (etat) => cleLecture.getState(etat)?.decorations },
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
  Barre,
  Souligne,
  Surligne,
  Note,
  UndoRedo,
  Placeholder.configure({ placeholder: "Commencez à écrire, ou collez votre texte." }),
  Marques,
  Fautes,
  Recherche,
  Sections,
  Lecture,
];

const MARQUES = /** @type {const} */ ({ gras: "bold", italique: "italic", barre: "barre", souligne: "souligne", surligne: "surligne", note: "note" });
const TYPES_MARQUE = /** @type {(keyof typeof MARQUES)[]} */ (Object.keys(MARQUES));

/** @param {Passage[]} passages @returns {JSONContent} */
export function versEditeur(passages) {
  const content = passages.map((p) => {
    const marques = p.forme?.marques ?? [];
    const bornes = [...new Set([0, p.texte.length, ...marques.flatMap((m) => [m.de, m.a])])].filter((b) => b <= p.texte.length).sort((a, b) => a - b);
    return {
      type: "passage",
      attrs: { id: p.id, style: p.forme?.style ?? null, image: p.forme?.style === "image" ? (p.forme.image ?? null) : null },
      content: bornes.slice(1).map((fin, i) => {
        const debut = bornes[i] ?? 0;
        return { type: "text", text: p.texte.slice(debut, fin), marks: marques.filter((m) => m.de <= debut && m.a >= fin).map((m) => ({ type: MARQUES[m.type], ...(m.type === "note" && { attrs: { texte: m.note ?? "" } }) })) };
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
      for (const type of TYPES_MARQUE) {
        const marque = texte.marks.find((m) => m.type.name === MARQUES[type]);
        if (!marque) continue;
        /** @type {string | undefined} */
        const note = type === "note" ? marque.attrs["texte"] : undefined;
        const derniere = marques.findLast((m) => m.type === type);
        if (derniere?.a === de && derniere.note === note) derniere.a += texte.nodeSize;
        else marques.push({ de, a: de + texte.nodeSize, type, ...(note !== undefined && { note }) });
      }
    });
    /** @type {NonNullable<Forme["style"]> | null} */
    const style = noeud.attrs["style"];
    /** @type {NonNullable<Forme["image"]> | null} */
    const image = style === "image" ? noeud.attrs["image"] : null;
    // Une illustration sans image n'est plus qu'un paragraphe.
    /** @type {Forme} */
    const forme = { ...(style && (style !== "image" || image) && { style }), ...(image && { image }), ...(marques.length && { marques }) };
    resultat.push({ id: noeud.attrs["id"], texte: noeud.textContent, ...(Object.keys(forme).length && { forme }) });
  });
  return resultat;
}
