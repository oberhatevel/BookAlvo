// Saisie d'un fait : sujet, caractéristique, valeur.
/** @import { Fait } from "../../src/index.js?v=08f1207933" */
/** @import { Livre } from "../livre/livre.js?v=08f1207933" */
import { champ, h } from "../noyau/dom.js?v=08f1207933";

/** « 1 234,5 » devient un nombre ; tout autre texte reste du texte. @param {string} v @returns {number | string} */
function lireValeur(v) {
  const compact = v.replace(/[\s\u00a0\u202f]/g, "");
  return /^[-−]?\d+(?:[.,]\d+)?$/.test(compact) ? Number(compact.replace("−", "-").replace(",", ".")) : v.trim();
}

/** @param {string | undefined} v */
const lireNombre = (v) => (v?.trim() ? Number(v) : undefined);

/** @param {Record<string, string>} d @returns {Fait} */
export function lireFait(d) {
  const [de, a, moment] = [lireNombre(d["de"]), lireNombre(d["a"]), lireNombre(d["moment"])];
  const texte = (/** @type {"unite" | "population" | "periode"} */ nom) => (d[nom]?.trim() ? { [nom]: d[nom].trim() } : {});
  if (de !== undefined && a !== undefined && de > a) throw new Error("La fin de validité précède le début.");
  return {
    sujet: (d["sujet"] ?? "").trim(),
    attribut: (d["attribut"] ?? "").trim(),
    valeur: lireValeur(d["valeur"] ?? ""),
    ...texte("unite"), ...texte("population"), ...texte("periode"),
    ...(moment !== undefined && { moment }),
    ...((de !== undefined || a !== undefined) && { validite: { ...(de !== undefined && { de }), ...(a !== undefined && { a }) } }),
  };
}

/** @param {Livre} livre @param {{ fait?: Partial<Fait> | undefined, reference?: boolean }} [o] */
export function champsFait(livre, { fait, reference } = {}) {
  const connus = livre.moteur.references(livre.id).filter((r) => r.statut !== "retiree").flatMap((r) => r.faits);
  const liste = (/** @type {"sujet" | "attribut" | "unite" | "population"} */ cle) =>
    [...new Set(connus.map((f) => f[cle]).filter((v) => v !== undefined))];
  const doc = !livre.fiction;
  return h("div", { class: "champs-fait" },
    champ({ libelle: "Sujet", nom: "sujet", requis: true, max: 500, valeur: fait?.sujet, suggestions: liste("sujet"), aide: doc ? "Ex. : utilisation de l'IA" : "Ex. : Léa" }),
    champ({ libelle: "Caractéristique", nom: "attribut", requis: true, max: 500, valeur: fait?.attribut, suggestions: liste("attribut"), aide: doc ? "Ex. : taux" : "Ex. : âge, couleur des yeux" }),
    champ({ libelle: "Valeur", nom: "valeur", requis: true, max: 2000, valeur: typeof fait?.valeur === "number" ? String(fait.valeur).replace(".", ",") : fait?.valeur, aide: doc ? "Ex. : 62" : "Ex. : 32, ou « verts »" }),
    doc ? [
      champ({ libelle: "Unité", nom: "unite", max: 500, valeur: fait?.unite, suggestions: liste("unite"), aide: "Ex. : %" }),
      champ({ libelle: "Population", nom: "population", max: 500, valeur: fait?.population, suggestions: liste("population"), aide: "Ex. : 100 dirigeants" }),
      champ({ libelle: "Période", nom: "periode", max: 500, valeur: fait?.periode, aide: "Ex. : 2025" }),
    ] : champ({ libelle: "Année du récit", nom: "moment", type: "number", valeur: fait?.moment, aide: reference ? "Nécessaire pour calculer un âge." : "Vide : celle du paragraphe." }),
    !doc && reference && [
      champ({ libelle: "Vrai à partir de", nom: "de", type: "number", valeur: fait?.validite?.de, aide: "Année, facultatif." }),
      champ({ libelle: "Vrai jusqu'à", nom: "a", type: "number", valeur: fait?.validite?.a, aide: "Année, facultatif." }),
    ],
  );
}
