/** @import { Comparaison, Fait, Mode, Passage, Reference } from "../moteur/types.d.ts" */
import { ErreurMoteur } from "../moteur/erreur.js?v=952ab780d0";
import { cle, memeValeur } from "../moteur/texte.js?v=952ab780d0";

/** @param {string} explication @returns {Comparaison} */
const soutient = (explication) => ({ relation: "soutient", explication });
/** @param {string} explication @returns {Comparaison} */
const nuance = (explication) => ({ relation: "nuance", explication });
/** @param {string} explication @returns {Comparaison} */
const contredit = (explication) => ({ relation: "contredit", explication });

/** @implements {Mode} */
export class ModeFiction {
  /**
   * @param {Reference} reference
   * @returns {Reference}
   */
  verifierReference(reference) {
    if (reference.type === "extrait") {
      throw new ErreurMoteur("La bible contient des fiches, des événements et des règles.");
    }
    return reference;
  }

  /**
   * @param {Fait} enonce
   * @param {Fait} reference
   * @param {Passage} passage
   * @returns {Comparaison | null}
   */
  comparer(enonce, reference, passage) {
    // Le moment précisé dans la phrase prime sur celui du passage.
    const moment = enonce.moment ?? passage.moment;
    if (cle(enonce.attribut) === "age") return comparerAge(enonce, reference, moment);

    const { de, a } =
      reference.validite ??
      (reference.moment !== undefined ? { de: reference.moment, a: reference.moment } : {});
    const limitee = de !== undefined || a !== undefined;
    if (limitee && moment !== undefined && (moment < (de ?? -Infinity) || moment > (a ?? Infinity))) {
      return null;
    }
    if (memeValeur(enonce.valeur, reference.valeur)) return soutient("Conforme à la bible.");
    const ecart = `Le texte indique « ${enonce.valeur} », la bible « ${reference.valeur} ».`;
    return limitee && moment === undefined
      ? nuance(`${ecart} Le moment de la scène n'est pas précisé.`)
      : contredit(ecart);
  }
}

/**
 * L'âge attendu est recalculé selon le moment de la scène.
 * @param {Fait} enonce
 * @param {Fait} reference
 * @param {number | undefined} moment
 * @returns {Comparaison}
 */
function comparerAge(enonce, reference, moment) {
  if (typeof enonce.valeur !== "number" || typeof reference.valeur !== "number") {
    return memeValeur(enonce.valeur, reference.valeur)
      ? soutient("Conforme à la bible.")
      : nuance("Les âges ne sont pas tous exprimés en nombre d'années.");
  }
  if (moment === undefined || reference.moment === undefined) {
    return enonce.valeur === reference.valeur
      ? soutient("Même âge que dans la bible.")
      : nuance("L'âge diffère, mais le moment de la scène ou de la fiche n'est pas précisé.");
  }
  const attendu = reference.valeur + (moment - reference.moment);
  const ecart = Math.abs(enonce.valeur - attendu);
  if (ecart === 0) return soutient(`Âge attendu en ${moment} : ${attendu} ans.`);
  const message = `Le texte indique ${enonce.valeur} ans, la bible en implique ${attendu} en ${moment}.`;
  // Un an d'écart entre deux années différentes peut venir de la date d'anniversaire.
  return ecart <= 1 && moment !== reference.moment
    ? nuance(`${message} L'anniversaire peut l'expliquer.`)
    : contredit(message);
}
