import assert from "node:assert/strict";
import { test } from "node:test";
import { trouverCitation } from "../src/index.js";
import {
  FORMATS, MODELES, PAPIERS, compter, construirePlan, contexte, duree, estimerLivre, extraireCitations,
  couvertureAPlat, examinerIsbn, ficheEnTexte, formater, cleDeTri, morceaux, motsParPage, paragraphes, planEnTexte, styleDe,
} from "../site/statique/outils/calculs.js";

test("pages : un poche contient moins de mots par page qu'un grand format", () => {
  const poche = motsParPage({ ...FORMATS.poche, corps: 10, interligne: 1.3 });
  const grand = motsParPage({ ...FORMATS["6x9"], corps: 11, interligne: 1.3 });
  // Ordres de grandeur de l'édition : 250 à 350 mots en poche, 350 à 450 en grand format.
  assert.ok(poche > 250 && poche < 350, String(poche));
  assert.ok(grand > 350 && grand < 450, String(grand));
  assert.equal(motsParPage({ largeur: 20, hauteur: 20, marge: 10, corps: 11, interligne: 1.3 }), 0);
});

test("pages : nombre pair, liminaires compris, et dos selon le papier", () => {
  const livre = estimerLivre({ mots: 60000, motsParPage: 400, remplissage: 0.85, liminaires: 6, epaisseurPage: PAPIERS.creme.page });
  assert.equal(livre.pagesTexte, 177);
  assert.equal(livre.pages, 184);
  assert.equal(livre.dos, 11.7);
  assert.deepEqual(estimerLivre({ mots: 0, motsParPage: 400, epaisseurPage: 0.06 }), { pagesTexte: 0, pages: 0, dos: 0 });
});

test("compteur : mots, signes, feuillets et répétitions", () => {
  const r = compter("L'auteur écrit. L'auteur relit ; l’éditeur attend !\n\nDeuxième paragraphe : 1 500 signes ?");
  assert.equal(r.mots, 11);
  assert.equal(r.phrases, 3);
  assert.equal(r.paragraphes, 2);
  assert.equal(r.signes, 87);
  assert.equal(r.feuillets, 0.1);
  assert.deepEqual(r.repetitions, [{ mot: "auteur", nombre: 2 }]);
  assert.equal(compter("   \n ").mots, 0);
  assert.equal(compter("— … !").mots, 0);
});

test("compteur : durées lisibles", () => {
  assert.equal(duree(0), "0 min");
  assert.equal(duree(0.4), "moins d'une minute");
  assert.equal(duree(59.6), "1 h");
  assert.equal(duree(125), "2 h 05");
});

test("plan : les chapitres répétables suivent le nombre demandé et le budget est réparti", () => {
  const guide = MODELES["guide"]!;
  const plan = construirePlan(guide, { mots: 30000, repetitions: 5 });
  assert.equal(plan.length, 9);
  assert.equal(plan[2]!.titre, "Étape 1");
  assert.equal(plan[6]!.titre, "Étape 5");
  const total = plan.reduce((s, c) => s + c.mots, 0);
  assert.ok(Math.abs(total - 30000) <= 500, String(total));
  assert.equal(construirePlan(MODELES["heros"]!, { mots: 90000 }).length, 12);
  assert.match(planEnTexte("Mon guide", plan), /^Mon guide\n9 chapitres · environ 30[\u202F ]000 mots\n\n1\. Introduction/);
});

const livre = { type: "livre", auteurs: "Durand, Marie-Claire\nMartin, Paul", titre: "Écrire un livre", annee: "2024", editeur: "Éditions du Seuil", lieu: "Paris", edition: "2" } as const;

test("bibliographie : livre dans les trois styles", () => {
  assert.equal(formater(livre, "iso690"), "DURAND, Marie-Claire et MARTIN, Paul. *Écrire un livre*. 2e\u00A0éd. Paris\u00A0: Éditions du Seuil, 2024.");
  assert.equal(formater(livre, "apa"), "Durand, M.-C. et Martin, P. (2024). *Écrire un livre* (2e\u00A0éd.). Éditions du Seuil.");
  assert.equal(formater({ ...livre, page: "42" }, "note"), "Marie-Claire Durand et Paul Martin, *Écrire un livre*, 2e\u00A0éd., Paris, Éditions du Seuil, 2024, p.\u00A042.");
});

test("bibliographie : article, chapitre et page web", () => {
  const article = { type: "article", auteurs: "Petit, Anne", titre: "Lire à l'écran", conteneur: "Revue du livre", annee: "2023", volume: "12", numero: "3", pages: "45 - 67" } as const;
  assert.equal(formater(article, "iso690"), "PETIT, Anne. Lire à l'écran. *Revue du livre*. 2023, vol.\u00A012, n°\u00A03, p.\u00A045-67.");
  assert.equal(formater(article, "apa"), "Petit, A. (2023). Lire à l'écran. *Revue du livre*, *12*(3), 45-67.");
  assert.equal(formater(article, "note"), "Anne Petit, «\u00A0Lire à l'écran\u00A0», *Revue du livre*, vol.\u00A012, n°\u00A03, 2023, p.\u00A045-67.");

  const chapitre = { type: "chapitre", auteurs: "Roux, Léa", titre: "Le plan", conteneur: "Manuel d'écriture", directeurs: "Blanc, Hugo", annee: "2022", editeur: "Armand Colin", lieu: "Paris", pages: "10-25" } as const;
  assert.equal(formater(chapitre, "iso690"), "ROUX, Léa. Le plan. In\u00A0: BLANC, Hugo (dir.). *Manuel d'écriture*. Paris\u00A0: Armand Colin, 2022, p.\u00A010-25.");
  assert.equal(formater(chapitre, "apa"), "Roux, L. (2022). Le plan. Dans H. Blanc (dir.), *Manuel d'écriture* (p.\u00A010-25). Armand Colin.");

  const web = { type: "web", auteurs: "", titre: "Chiffres clés de l'édition", conteneur: "Syndicat national de l'édition", annee: "2025", url: "https://exemple.fr/chiffres", consulte: "3 mars 2026" } as const;
  assert.equal(formater(web, "iso690"), "*Chiffres clés de l'édition* [en ligne]. Syndicat national de l'édition, 2025. [Consulté le 3 mars 2026]. Disponible à l'adresse\u00A0: https://exemple.fr/chiffres");
  assert.equal(formater(web, "apa"), "*Chiffres clés de l'édition*. (2025). Syndicat national de l'édition. https://exemple.fr/chiffres");
});

test("bibliographie : plus de trois auteurs, tri et italiques", () => {
  const quatre = { ...livre, auteurs: "A, Un\nB, Deux\nC, Trois\nD, Quatre", edition: "" };
  assert.match(formater(quatre, "iso690"), /^A, Un et al\. \*Écrire/);
  assert.ok(cleDeTri({ ...livre, auteurs: "Éluard, Paul" }) < cleDeTri({ ...livre, auteurs: "Zola, Émile" }));
  assert.deepEqual(morceaux("A. *Titre*. Fin."), [
    { texte: "A. ", italique: false }, { texte: "Titre", italique: true }, { texte: ". Fin.", italique: false },
  ]);
});

test("citations : extraction entre guillemets, sinon ligne par ligne", () => {
  assert.deepEqual(extraireCitations('Il écrit « 62 % des répondants » puis “un autre passage” et « 62 % des répondants ».'), ["62 % des répondants", "un autre passage"]);
  assert.deepEqual(extraireCitations("première citation\n\n  seconde citation \n—"), ["première citation", "seconde citation"]);
});

test("citations : le vérificateur s'appuie sur le moteur et montre le contexte", () => {
  const source = "Selon l'enquête menée en 2024, 62 % des répondants lisent au moins un livre\npar mois, contre 162 % annoncés par erreur ailleurs.";
  const [position, ...autres] = trouverCitation(source, "62% des répondants lisent au moins un livre par mois");
  assert.ok(position && !autres.length);
  const c = contexte(source, position, 20);
  assert.equal(c.citation, "62 % des répondants lisent au moins un livre par mois");
  assert.match(c.avant, /^… .*2024, $/);
  assert.match(c.apres, /^, contre .* …$/);
  assert.equal(trouverCitation(source, "62 % annoncés").length, 0);
});

test("couverture à plat : dos, cotes, pixels et titre au dos", () => {
  const c = couvertureAPlat({ largeur: 148, hauteur: 210, pages: 220, epaisseurPage: 0.0572 });
  assert.deepEqual(c, { dos: 12.6, largeur: 314.6, hauteur: 216, pixels: [3716, 2551], titreAuDos: true });
  assert.equal(couvertureAPlat({ largeur: 148, hauteur: 210, pages: 80, epaisseurPage: 0.0572 })?.titreAuDos, false);
  assert.equal(couvertureAPlat({ largeur: 148, hauteur: 210, pages: 0, epaisseurPage: 0.0572 }), null);
});

test("ISBN : valide, clé fausse, dix chiffres converti, saisies incomplètes", () => {
  assert.equal(examinerIsbn("ISBN 978-2-07-036822-8").etat, "valide");
  assert.equal(examinerIsbn("978-2-07-036822-8").isbn13, "9782070368228");
  assert.match(examinerIsbn("9782070368229").message, /devrait être 8/);
  assert.deepEqual([examinerIsbn("2-07-036822-X").etat, examinerIsbn("2070368228").etat], ["converti", "invalide"]);
  assert.equal(examinerIsbn("2-07-036822-X").isbn13, "9782070368228");
  assert.equal(examinerIsbn("").etat, "vide");
  assert.match(examinerIsbn("97820703682").message, /en a 11/);
  assert.match(examinerIsbn("9772070368228").message, /978 ou 979/);
});

test("style : huit directions et neutre au centre ; paragraphes d'un texte collé", () => {
  assert.deepEqual([styleDe({ x: 0, y: 0.1 }), styleDe({ x: 0.6, y: 0 }), styleDe({ x: 0.5, y: 0.5 }), styleDe({ x: -0.4, y: -0.4 }), styleDe({ x: 0, y: -0.7 })],
    ["Neutre", "Soutenu", "Lyrique", "Percutant", "Vif"]);
  assert.deepEqual(paragraphes("Un.\n\nDeux.\nSuite.\n\n\nTrois."), ["Un.", "Deux.\nSuite.", "Trois."]);
  assert.deepEqual(paragraphes("Un.\nDeux."), ["Un.", "Deux."]);
});

test("fiche de personnage : rubriques vides omises", () => {
  const rubriques: [string, string][] = [["prenom", "Prénom"], ["nom", "Nom"], ["age", "Âge"], ["lieu", "Lieu"]];
  assert.equal(ficheEnTexte({ prenom: "Léa", nom: " Morel", age: "32 ans", lieu: " " }, rubriques), "Léa Morel\n=========\nÂge : 32 ans\n");
  assert.match(ficheEnTexte({}, rubriques), /^Personnage sans nom\n/);
});
