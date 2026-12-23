import assert from "node:assert/strict";
import { test } from "node:test";
import { trouverCitation } from "../src/index.ts";

const present = (source: string, extrait: string) => trouverCitation(source, extrait).length > 0;

test("tolère espaces, césures, ligatures, apostrophes et guillemets", () => {
  assert.ok(present("Près de 62\u00A0%\ndes   répondants", "62 % des répondants"));
  assert.ok(present("une progres-\nsion nette", "une progression nette"));
  assert.ok(present("un porte-\nmonnaie vide", "un porte-monnaie vide"));
  assert.ok(present("un proﬁl oﬃciel", "un profil officiel"));
  assert.ok(present("l’outil « fiable »", "l'outil \"fiable\""));
  assert.ok(present("e\u0301tude re\u0301cente", "étude récente"));
});

test("refuse tout changement de mot, de chiffre ou de casse", () => {
  const source = "62 % des 100 répondants utilisent l'IA.";
  assert.ok(!present(source, "63 % des 100 répondants"));
  assert.ok(!present(source, "62 % des répondants"));
  assert.ok(!present(source, "62 % DES 100 répondants"));
  assert.ok(!present(source, ""));
  assert.ok(!present(source, " … "));
});

test("refuse un extrait qui coupe un mot ou un nombre", () => {
  assert.ok(!present("162 % de hausse", "62 % de hausse"));
  assert.ok(!present("3,62 % de hausse", "62 % de hausse"));
  assert.ok(!present("un taux de 10,5 points", "un taux de 10"));
  assert.ok(!present("soit 1 200 euros", "200 euros"));
  assert.ok(!present("soit 1 200 euros", "soit 1"));
  assert.ok(!present("une baisse de -5 points", "5 points"));
  assert.ok(!present("une solution inefficace", "efficace"));
  assert.ok(present("En 2020, 200 personnes", "200 personnes"));
});

test("renvoie la position dans le texte original", () => {
  const source = "Début. Une progres-\nsion   nette. Fin.";
  const [position] = trouverCitation(source, "Une progression nette.");
  assert.equal(source.slice(position!.debut, position!.fin), "Une progres-\nsion   nette.");
});

test("signale toutes les occurrences", () => {
  assert.equal(trouverCitation("Oui, bien sûr. Non. Oui, bien sûr.", "Oui, bien sûr.").length, 2);
});
