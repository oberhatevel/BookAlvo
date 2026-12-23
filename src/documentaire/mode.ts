import type { Moteur } from "../moteur/moteur.ts";
import { cle, memeValeur } from "../moteur/texte.ts";
import {
  ErreurMoteur,
  type Comparaison,
  type Fait,
  type Mode,
  type Reference,
} from "../moteur/types.ts";
import { trouverCitation } from "./citation.ts";

export interface Source {
  id: string;
  projetId: string;
  nom: string;
  texte: string;
  /** Position de début de chaque page dans `texte`, si la pagination est connue. */
  pages?: { numero: number; debut: number }[];
}

type ContenuSource = Pick<Source, "texte" | "pages">;

export class ModeDocumentaire implements Mode {
  readonly #sources = new Map<string, Source>();

  ajouterSource(projetId: string, nom: string, contenu: ContenuSource): Source {
    const source: Source = { ...structuredClone(contenu), id: crypto.randomUUID(), projetId, nom };
    this.#sources.set(source.id, source);
    return structuredClone(source);
  }

  /** Reprend une source déjà enregistrée. */
  chargerSource(source: Source): void {
    this.#sources.set(source.id, structuredClone(source));
  }

  /**
   * Remplace le texte d'une source. Les extraits encore présents sont relocalisés,
   * les autres sont retirés. Dans les deux cas, les verdicts sont à réexaminer.
   */
  remplacerSource(moteur: Moteur, id: string, contenu: ContenuSource): void {
    const { projetId, nom } = this.#source(id);
    this.#sources.set(id, { ...structuredClone(contenu), id, projetId, nom });
    for (const reference of this.#referencesDe(moteur, projetId, id)) {
      if (trouverCitation(contenu.texte, reference.contenu).length) moteur.modifierReference(reference.id);
      else moteur.retirerReference(reference.id);
    }
  }

  retirerSource(moteur: Moteur, id: string): void {
    const { projetId } = this.#source(id);
    for (const reference of this.#referencesDe(moteur, projetId, id)) {
      moteur.retirerReference(reference.id);
    }
    this.#sources.delete(id);
  }

  /** R1 et R2 : l'extrait doit exister dans la source ; la page n'est donnée que si elle est connue. */
  verifierReference(reference: Reference): Reference {
    if (reference.type !== "extrait" || !reference.sourceId) {
      throw new ErreurMoteur("Une référence documentaire est un extrait rattaché à une source.");
    }
    const source = this.#source(reference.sourceId);
    if (source.projetId !== reference.projetId) {
      throw new ErreurMoteur("La source appartient à un autre projet.");
    }
    const positions = trouverCitation(source.texte, reference.contenu);
    const position = positions[0];
    if (!position) throw new ErreurMoteur("Extrait introuvable dans la source : citation rejetée.");

    const { localisation: _ancienne, ...reste } = reference;
    // Plusieurs occurrences : la position exacte est inconnue, on ne la choisit pas.
    if (positions.length > 1) return reste;
    const page = source.pages
      ?.filter((p) => p.debut <= position.debut)
      .sort((a, b) => b.debut - a.debut)[0]?.numero;
    return { ...reste, localisation: { ...position, ...(page !== undefined && { page }) } };
  }

  comparer(enonce: Fait, reference: Fait): Comparaison {
    for (const [champ, nom] of [
      ["unite", "L'unité"],
      ["population", "La population"],
      ["periode", "La période"],
    ] as const) {
      const a = enonce[champ];
      const b = reference[champ];
      if (a === b || (a !== undefined && b !== undefined && cle(a) === cle(b))) continue;
      return {
        relation: "nuance",
        explication: `${nom} diffère : « ${a ?? "non précisée"} » dans le texte, « ${b ?? "non précisée"} » dans la source.`,
      };
    }
    return memeValeur(enonce.valeur, reference.valeur)
      ? { relation: "soutient", explication: "Même valeur et même contexte." }
      : {
          relation: "contredit",
          explication: `Le texte indique « ${enonce.valeur} », la source « ${reference.valeur} ».`,
        };
  }

  #source(id: string): Source {
    const source = this.#sources.get(id);
    if (!source) throw new ErreurMoteur(`Source introuvable : ${id}`);
    return source;
  }

  #referencesDe(moteur: Moteur, projetId: string, sourceId: string): Reference[] {
    return moteur
      .references(projetId)
      .filter((r) => r.sourceId === sourceId && r.statut !== "retiree");
  }
}
