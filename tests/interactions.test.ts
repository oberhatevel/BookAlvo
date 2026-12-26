import assert from "node:assert/strict";
import { test } from "node:test";
import { interactions, reperage } from "../appli/livre/interactions.js";

const fiche = (id: string, prenom: string | null, nom: string | null) => ({ id, prenom, nom, age: null, lieu: null, physique: null, qualites: null, defauts: null, loisirs: null, notes: null, enneagramme: null, majLe: "" });
const lea = fiche("l", "Léa", "Morel");
const arthur = fiche("a", "Arthur", null);
const max = fiche("m", "Max", "O");

test("un personnage est cité par son prénom ou son nom, en mot entier", () => {
  const cites = reperage([lea, arthur, max]);
  assert.deepEqual(cites("« Léa ? » dit Arthur.").map((p) => p.id), ["l", "a"]);
  assert.deepEqual(cites("Mme Morel entra.").map((p) => p.id), ["l"]);
  // « Maxime » ne cite pas Max ; un nom d'une lettre ne compte pas ; la casse compte.
  assert.deepEqual(cites("Maxime et Arthurine parlaient de léa. O surprise !").map((p) => p.id), []);
  assert.deepEqual(cites("L'ami d'Arthur, c'est Max.").map((p) => p.id), ["a", "m"]);
});

test("les interactions relient les personnages cités dans un même paragraphe, dans l'ordre du livre", () => {
  const liste = interactions([lea, arthur, max], [
    { id: "p1", chapitreId: "c1", texte: "Léa attendait Arthur." },
    { id: "p2", chapitreId: "c1", texte: "Arthur arriva seul." },
    { id: "p3", chapitreId: "c2", texte: "Max salua Léa, puis Arthur." },
    { id: "p4", chapitreId: "c2", texte: "Arthur regarda Morel." },
  ]);
  assert.deepEqual(liste.map((i) => [i.a.id, i.b.id, i.echanges.map((e) => e.passageId)]), [["l", "a", ["p1", "p3", "p4"]], ["l", "m", ["p3"]], ["a", "m", ["p3"]]]);
  assert.deepEqual(interactions([lea], [{ id: "p1", chapitreId: "c1", texte: "Léa." }]), []);
});
