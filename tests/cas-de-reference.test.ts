/** Les deux cas du README, section 3, traités par le même moteur. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { age, livreDocumentaire, roman, taux } from "./outils.ts";

test("documentaire : « 62 % » avec la même population est étayé", async () => {
  const { moteur, enonce } = livreDocumentaire("62 % des 100 répondants utilisent l'IA.", taux(62, "100 répondants"));
  assert.equal((await moteur.controler(enonce.id)).valeur, "compatible");
});

test("documentaire : « 62 % des entreprises françaises » est incertain", async () => {
  const { moteur, reference, enonce } = livreDocumentaire(
    "62 % des entreprises françaises utilisent l'IA.",
    taux(62, "entreprises françaises"),
  );
  const verdict = await moteur.controler(enonce.id);
  assert.equal(verdict.valeur, "incertain");
  assert.equal(verdict.liens[0]?.referenceId, reference.id);
  assert.match(verdict.liens[0]!.explication, /population/i);
});

test("fiction : Léa a 28 ans en 2020 est contradictoire", async () => {
  const { moteur, fiche, enonce } = roman("Léa avait 28 ans.", 2020, age(28));
  const verdict = await moteur.controler(enonce.id);
  assert.equal(verdict.valeur, "contradictoire");
  assert.equal(verdict.liens[0]?.referenceId, fiche.id);
});

test("fiction : la même phrase dans un flashback de 2016 est cohérente", async () => {
  const { moteur, enonce } = roman("Léa avait 28 ans.", 2016, age(28));
  assert.equal((await moteur.controler(enonce.id)).valeur, "compatible");
});
