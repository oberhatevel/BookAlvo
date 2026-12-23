import { ModeDocumentaire, ModeFiction, Moteur, type Fait } from "../src/index.js";

export function preparer() {
  const documentaire = new ModeDocumentaire();
  const moteur = new Moteur({ documentaire, fiction: new ModeFiction() });
  return { moteur, documentaire };
}

export const taux = (valeur: number, population: string): Fait => ({
  sujet: "outils d'IA",
  attribut: "taux d'utilisation",
  valeur,
  unite: "%",
  population,
});

export const age = (valeur: number, moment?: number): Fait => ({
  sujet: "Léa",
  attribut: "âge",
  valeur,
  ...(moment !== undefined && { moment }),
});

export const EXTRAIT = "62 % des 100 répondants utilisent des outils d'IA";

/** Livre documentaire avec une source, un extrait confirmé et un énoncé. */
export function livreDocumentaire(phrase: string, fait: Fait) {
  const { moteur, documentaire } = preparer();
  const projet = moteur.creerProjet("documentaire", "Guide");
  const source = documentaire.ajouterSource(projet.id, "Enquête", {
    texte: `Résultats. ${EXTRAIT}.`,
  });
  const reference = moteur.ajouterReference(projet.id, {
    type: "extrait",
    contenu: EXTRAIT,
    faits: [taux(62, "100 répondants")],
    statut: "confirmee",
    sourceId: source.id,
  });
  const passage = moteur.ajouterPassage(projet.id, "ch1", phrase);
  const enonce = moteur.ajouterEnonce(passage.id, phrase, { faits: [fait] });
  return { moteur, documentaire, projet, source, reference, passage, enonce };
}

/** Roman avec la fiche de Léa, 32 ans en 2020. */
export function roman(phrase: string, moment: number | undefined, fait: Fait) {
  const { moteur } = preparer();
  const projet = moteur.creerProjet("fiction", "Roman");
  const fiche = moteur.ajouterReference(projet.id, {
    type: "fiche",
    contenu: "Léa a 32 ans en 2020.",
    faits: [age(32, 2020)],
    statut: "confirmee",
  });
  const passage = moteur.ajouterPassage(projet.id, "ch1", phrase, moment === undefined ? {} : { moment });
  const enonce = moteur.ajouterEnonce(passage.id, phrase, { faits: [fait] });
  return { moteur, projet, fiche, passage, enonce };
}
