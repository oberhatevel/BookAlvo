// Exports : texte brut et Word, créés dans le navigateur.
/** @import { Passage } from "../../src/index.js?v=59cf2c85ab" */
/** @import { Livre } from "./livre.js?v=59cf2c85ab" */

/** @param {Blob} contenu @param {string} nom */
function telecharger(contenu, nom) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(contenu);
  a.download = nom;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

const nomFichier = (/** @type {Livre} */ livre) => livre.projet.titre.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 100) || "livre";

/** Copie de secours, sans dépendre du serveur. @param {Livre} livre */
export function exporterTexte(livre) {
  livre.vider();
  const texte = livre.chapitres
    .map((c) => [`# ${c.titre}`, ...livre.moteur.passagesDuChapitre(livre.id, c.id).map((p) => p.texte)].join("\n\n"))
    .join("\n\n\n");
  telecharger(new Blob([texte], { type: "text/plain;charset=utf-8" }), `${nomFichier(livre)}.txt`);
}

/**
 * Notes de bas de page : preuves à jour, issues de sources que l'auteur a rendues publiques.
 * @param {Livre} livre
 * @param {string} passageId
 * @returns {{ position: number, texte: string }[]}
 */
export function notesDuPassage(livre, passageId) {
  return livre.moteur.enonces(livre.id).flatMap((e) => {
    const verdict = livre.moteur.verdict(e.id);
    if (e.passageId !== passageId || e.obsolete || !verdict || verdict.aReexaminer || verdict.valeur !== "compatible") return [];
    const citations = verdict.liens.filter((l) => l.relation === "soutient").flatMap((l) => {
      const reference = livre.moteur.reference(l.referenceId);
      const source = livre.sources.find((s) => s.id === reference.sourceId);
      if (!source?.publique) return [];
      const page = reference.localisation?.page;
      return [page === undefined ? source.nom : `${source.nom}, p. ${page}`];
    });
    return citations.length ? [{ position: e.fin, texte: `${[...new Set(citations)].join(" ; ")}.` }] : [];
  });
}

/** @param {Livre} livre */
export async function exporterWord(livre) {
  // Une preuve périmée ne donne pas de note : on refait d'abord les contrôles.
  await livre.toutControler();
  const d = await import("../bibliotheques/docx.js?v=59cf2c85ab");
  /** @type {Record<number, { children: InstanceType<typeof d.Paragraph>[] }>} */
  const notes = {};
  let numero = 0;

  const paragraphe = (/** @type {Passage} */ p) => {
    const marques = p.forme?.marques ?? [];
    const duPassage = notesDuPassage(livre, p.id);
    const coupures = [0, p.texte.length, ...marques.flatMap((m) => [m.de, m.a]), ...duPassage.map((n) => n.position)];
    const bornes = [...new Set(coupures)].filter((b) => b <= p.texte.length).sort((a, b) => a - b);
    const morceaux = bornes.flatMap((fin, i) => {
      const debut = bornes[i - 1];
      const porte = (/** @type {string} */ type) => debut !== undefined && marques.some((m) => m.type === type && m.de <= debut && m.a >= fin);
      return [
        ...(debut === undefined ? [] : [new d.TextRun({ text: p.texte.slice(debut, fin), bold: porte("gras"), italics: porte("italique"), strike: porte("barre"), ...(porte("surligne") && { highlight: "yellow" }) })]),
        ...duPassage.filter((n) => n.position === fin).map((n) => {
          notes[++numero] = { children: [new d.Paragraph(n.texte)] };
          return new d.FootnoteReferenceRun(numero);
        }),
      ];
    });
    const style = p.forme?.style;
    return new d.Paragraph({
      children: morceaux,
      spacing: { after: 160, line: 300 },
      ...(style === "titre" && { heading: d.HeadingLevel.HEADING_2 }),
      ...(style === "puce" && { bullet: { level: 0 } }),
      ...(style === "citation" && { indent: { left: 720, right: 720 } }),
      ...(style === "scene" && { alignment: d.AlignmentType.CENTER }),
    });
  };

  const children = [
    new d.Paragraph({ text: livre.projet.titre, heading: d.HeadingLevel.TITLE }),
    ...livre.chapitres.flatMap((c) => [
      new d.Paragraph({ text: c.titre, heading: d.HeadingLevel.HEADING_1, pageBreakBefore: true }),
      ...livre.moteur.passagesDuChapitre(livre.id, c.id).filter((p) => p.texte.trim()).map(paragraphe),
    ]),
  ];
  const document = new d.Document({
    title: livre.projet.titre,
    creator: "",
    styles: { default: { document: { run: { font: "Georgia", size: 23, language: { value: "fr-FR" } } } } },
    footnotes: notes,
    sections: [{ children }],
  });
  telecharger(await d.Packer.toBlob(document), `${nomFichier(livre)}.docx`);
}
