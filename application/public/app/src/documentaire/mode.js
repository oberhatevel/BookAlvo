/** @import { Moteur } from "../moteur/moteur.js?v=952ab780d0" */
/** @import { Comparaison, ContenuSource, Fait, Mode, Reference, Source } from "../moteur/types.d.ts" */
import { ErreurMoteur } from "../moteur/erreur.js?v=952ab780d0";
import { cle, memeValeur } from "../moteur/texte.js?v=952ab780d0";
import { trouverCitation } from "./citation.js?v=952ab780d0";

/** @implements {Mode} */
export class ModeDocumentaire {
  /** @type {Map<string, Source>} */
  #sources = new Map();

  /**
   * @param {string} projetId
   * @param {string} nom
   * @param {ContenuSource} contenu
   * @returns {Source}
   */
  ajouterSource(projetId, nom, contenu) {
    /** @type {Source} */
    const source = { ...structuredClone(contenu), id: crypto.randomUUID(), projetId, nom };
    this.#sources.set(source.id, source);
    return structuredClone(source);
  }

  /**
   * Reprend une source déjà enregistrée.
   * @param {Source} source
   */
  chargerSource(source) {
    this.#sources.set(source.id, structuredClone(source));
  }

  /**
   * Remplace le texte d'une source. Les extraits encore présents sont relocalisés,
   * les autres sont retirés. Dans les deux cas, les verdicts sont à réexaminer.
   * @param {Moteur} moteur
   * @param {string} id
   * @param {ContenuSource} contenu
   */
  remplacerSource(moteur, id, contenu) {
    const { projetId, nom } = this.#source(id);
    this.#sources.set(id, { ...structuredClone(contenu), id, projetId, nom });
    for (const reference of this.#referencesDe(moteur, projetId, id)) {
      if (trouverCitation(contenu.texte, reference.contenu).length) moteur.modifierReference(reference.id);
      else moteur.retirerReference(reference.id);
    }
  }

  /**
   * @param {Moteur} moteur
   * @param {string} id
   */
  retirerSource(moteur, id) {
    const { projetId } = this.#source(id);
    for (const reference of this.#referencesDe(moteur, projetId, id)) {
      moteur.retirerReference(reference.id);
    }
    this.#sources.delete(id);
  }

  /**
   * R1 et R2 : l'extrait doit exister dans la source ; la page n'est donnée que si elle est connue.
   * @param {Reference} reference
   * @returns {Reference}
   */
  verifierReference(reference) {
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

  /**
   * @param {Fait} enonce
   * @param {Fait} reference
   * @returns {Comparaison}
   */
  comparer(enonce, reference) {
    for (const [champ, nom] of /** @type {const} */ ([
      ["unite", "L'unité"],
      ["population", "La population"],
      ["periode", "La période"],
    ])) {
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

  /**
   * @param {string} id
   * @returns {Source}
   */
  #source(id) {
    const source = this.#sources.get(id);
    if (!source) throw new ErreurMoteur(`Source introuvable : ${id}`);
    return source;
  }

  /**
   * @param {Moteur} moteur
   * @param {string} projetId
   * @param {string} sourceId
   * @returns {Reference[]}
   */
  #referencesDe(moteur, projetId, sourceId) {
    return moteur
      .references(projetId)
      .filter((r) => r.sourceId === sourceId && r.statut !== "retiree");
  }
}
