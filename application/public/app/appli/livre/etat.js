// Libellés affichés pour une affirmation et pour un fait.
/** @import { Enonce, Fait } from "../../src/index.js?v=e3d0063d8b" */
/** @import { EtatEnonce } from "../types.d.ts" */
/** @import { Livre } from "./livre.js?v=e3d0063d8b" */

/**
 * Libellés et tons de la charte. En fiction, le rouge est réservé aux pannes.
 * @param {Livre} livre
 * @param {Enonce} e
 * @returns {EtatEnonce}
 */
export function etatEnonce(livre, e) {
  if (e.obsolete) return { ton: "info", libelle: "Texte modifié" };
  if (!e.controlable) return { ton: "neutre", libelle: "Non factuel" };
  const v = livre.moteur.verdict(e.id);
  if (!v) return { ton: "info", libelle: "À vérifier" };
  if (v.aReexaminer) return { ton: "info", libelle: "À réexaminer" };
  if (v.decision?.type === "ecart_accepte") return { ton: "neutre", libelle: "Écart accepté" };
  if (v.decision?.type === "valide") return { ton: "bon", libelle: "Validé par l'auteur" };
  switch (v.valeur) {
    case "compatible": return { ton: "bon", libelle: livre.fiction ? "Cohérent" : "Étayé" };
    case "contradictoire": return livre.fiction ? { ton: "doute", libelle: "Contradiction potentielle" } : { ton: "mauvais", libelle: "Non étayé" };
    case "incertain": return { ton: "doute", libelle: livre.fiction ? "À confirmer" : "Partiel / ambigu" };
    case "sans_reference": return livre.fiction ? { ton: "doute", libelle: "À confirmer" } : { ton: "mauvais", libelle: "Non étayé" };
    case "non_applicable": return { ton: "neutre", libelle: "Non factuel" };
  }
}

/** @param {Fait} f */
export function decrireFait(f) {
  const precisions = [
    f.population, f.periode,
    f.moment !== undefined && `en ${f.moment}`,
    f.validite?.de !== undefined && `à partir de ${f.validite.de}`,
    f.validite?.a !== undefined && `jusqu'à ${f.validite.a}`,
  ].filter(Boolean);
  const valeur = typeof f.valeur === "number" ? f.valeur.toLocaleString("fr-FR", { useGrouping: false, maximumFractionDigits: 10 }) : f.valeur;
  return `${f.sujet}, ${f.attribut} : ${valeur}${f.unite ? ` ${f.unite}` : ""}${precisions.length ? ` (${precisions.join(", ")})` : ""}`;
}
