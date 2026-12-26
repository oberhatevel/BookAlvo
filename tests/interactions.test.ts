import assert from "node:assert/strict";
import { test } from "node:test";
import { renommer, reperage } from "../appli/livre/interactions.js";

const fiche = (id: string, prenom: string | null, nom: string | null) => ({ id, prenom, nom, age: null, lieu: null, physique: null, qualites: null, defauts: null, loisirs: null, notes: null, enneagramme: null, majLe: "" });

test("un personnage est cité par son prénom ou son nom, en mot entier", () => {
  const cites = reperage([fiche("l", "Léa", "Morel"), fiche("a", "Arthur", null), fiche("m", "Max", "O")]);
  assert.deepEqual(cites("« Léa ? » dit Arthur.").map((p) => p.id), ["l", "a"]);
  assert.deepEqual(cites("Mme Morel entra.").map((p) => p.id), ["l"]);
  // « Maxime » ne cite pas Max ; un nom d'une lettre ne compte pas ; la casse compte.
  assert.deepEqual(cites("Maxime et Arthurine parlaient de léa. O surprise !").map((p) => p.id), []);
  assert.deepEqual(cites("L'ami d'Arthur, c'est Max.").map((p) => p.id), ["a", "m"]);
});

test("renommer remplace le mot entier et fait suivre la mise en forme", () => {
  const texte = "Max dit à Maxime : « Max ! » Puis Max sortit.";
  const r = renommer(texte, "Max", "Arthur", [{ de: 0, a: 3, type: "gras" }, { de: 21, a: 26, type: "italique" }, { de: 34, a: 45, type: "note" }]);
  assert.equal(r.texte, "Arthur dit à Maxime : « Arthur ! » Puis Arthur sortit.");
  assert.equal(r.n, 3);
  assert.deepEqual(r.marques?.map((m) => r.texte.slice(m.de, m.a)), ["Arthur", "Arthur !", "Arthur sortit."]);
  assert.deepEqual(renommer("Rien ici.", "Max", "Arthur"), { texte: "Rien ici.", n: 0, marques: undefined });
  assert.equal(renommer("M. O. arrive", "O.", "Zed").texte, "M. Zed arrive");
});
