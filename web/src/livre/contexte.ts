import { createContext, useContext, useSyncExternalStore } from "react";
import type { Enonce, Fait } from "../../../src/index.ts";
import type { Livre } from "./Livre.ts";

export const ContexteLivre = createContext<Livre | null>(null);

/** Livre ouvert ; l'écran se rafraîchit à chaque changement. */
export function useLivre(): Livre {
  const livre = useContext(ContexteLivre);
  if (!livre) throw new Error("Aucun livre ouvert.");
  useSyncExternalStore(livre.abonner, () => livre.version);
  return livre;
}

export interface EtatEnonce {
  ton: "bon" | "doute" | "mauvais" | "neutre" | "info";
  libelle: string;
}

/** Libellés et tons de la charte. En fiction, le rouge est réservé aux pannes. */
export function etatEnonce(livre: Livre, e: Enonce): EtatEnonce {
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

export function decrireFait(f: Fait): string {
  const precisions = [
    f.population, f.periode,
    f.moment !== undefined && `en ${f.moment}`,
    f.validite?.de !== undefined && `à partir de ${f.validite.de}`,
    f.validite?.a !== undefined && `jusqu'à ${f.validite.a}`,
  ].filter(Boolean);
  const valeur = typeof f.valeur === "number" ? f.valeur.toLocaleString("fr-FR", { useGrouping: false, maximumFractionDigits: 10 }) : f.valeur;
  return `${f.sujet}, ${f.attribut} : ${valeur}${f.unite ? ` ${f.unite}` : ""}${precisions.length ? ` (${precisions.join(", ")})` : ""}`;
}
