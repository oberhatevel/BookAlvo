import { cle, memeValeur } from "../moteur/texte.ts";
import {
  ErreurMoteur,
  type Comparaison,
  type Fait,
  type Mode,
  type Passage,
  type Reference,
} from "../moteur/types.ts";

const soutient = (explication: string): Comparaison => ({ relation: "soutient", explication });
const nuance = (explication: string): Comparaison => ({ relation: "nuance", explication });
const contredit = (explication: string): Comparaison => ({ relation: "contredit", explication });

export class ModeFiction implements Mode {
  verifierReference(reference: Reference): Reference {
    if (reference.type === "extrait") {
      throw new ErreurMoteur("La bible contient des fiches, des événements et des règles.");
    }
    return reference;
  }

  comparer(enonce: Fait, reference: Fait, passage: Passage): Comparaison | null {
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

/** L'âge attendu est recalculé selon le moment de la scène. */
function comparerAge(enonce: Fait, reference: Fait, moment: number | undefined): Comparaison {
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
