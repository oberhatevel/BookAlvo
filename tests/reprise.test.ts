import assert from "node:assert/strict";
import { test } from "node:test";
import { ModeDocumentaire, ModeFiction, Moteur } from "../src/index.js";
import { age, roman } from "./outils.ts";

test("un livre rechargé est identique et ses contrôles restent actifs", async () => {
  const { moteur, projet, passage, enonce } = roman("Léa avait 28 ans.", 2020, age(28));
  await moteur.controler(enonce.id);
  moteur.mettreEnForme(passage.id, { marques: [{ de: 0, a: 3, type: "gras" }] });
  assert.equal(moteur.verdict(enonce.id)?.aReexaminer, false, "la mise en forme ne périme rien");

  const reprise = new Moteur({ documentaire: new ModeDocumentaire(), fiction: new ModeFiction() });
  reprise.charger(projet, moteur.etat(projet.id));
  assert.deepEqual(reprise.etat(projet.id), moteur.etat(projet.id));
  assert.throws(() => reprise.charger(projet, moteur.etat(projet.id)));

  reprise.modifierPassage(passage.id, { moment: 2016 });
  assert.equal(reprise.verdict(enonce.id)?.aReexaminer, true);
  assert.equal((await reprise.controler(enonce.id)).valeur, "compatible");
});

test("un passage retiré n'est plus à traiter, puis revient avec ses énoncés", () => {
  const { moteur, projet, passage, enonce } = roman("Léa avait 28 ans.", 2020, age(28));
  moteur.archiverPassage(passage.id);
  assert.equal(moteur.aTraiter(projet.id).length, 0);
  moteur.restaurerPassage(passage.id, passage.chapitreId, 0);
  assert.deepEqual(moteur.aTraiter(projet.id).map((e) => e.id), [enonce.id]);
});
