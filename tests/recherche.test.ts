import assert from "node:assert/strict";
import { test } from "node:test";
import { chercher, occurrences, plier } from "../appli/livre/recherche.js";

test("la recherche ignore majuscules et accents, et garde les positions", () => {
  assert.equal(plier("Élève Œuvre ß").length, "Élève Œuvre ß".length);
  const texte = "Léa élève la voix. L'ELEVE se tait ; l'élevage aussi.";
  assert.deepEqual(occurrences(texte, "eleve").map((o) => texte.slice(o.debut, o.fin)), ["élève", "ELEVE"]);
  assert.deepEqual(occurrences(texte, "  "), []);
});

test("les résultats portent leur paragraphe et un extrait ; le total dépasse la limite", () => {
  const paragraphes = [{ id: "a", texte: "Rien." }, { id: "b", texte: `${"x".repeat(60)} la mer, encore la Mer` }];
  const r = chercher(paragraphes, "mer", 1);
  assert.equal(r.total, 2);
  assert.equal(r.resultats.length, 1);
  assert.deepEqual([r.resultats[0]?.paragraphe.id, r.resultats[0]?.trouve, r.resultats[0]?.avant.startsWith("…"), r.resultats[0]?.apres], ["b", "mer", true, ", encore la Mer"]);
});
