import assert from "node:assert/strict";
import { test } from "node:test";
import { ModeFiction, type Fait, type Passage } from "../src/index.js";
import { age } from "./outils.ts";

const mode = new ModeFiction();
const scene = (moment?: number): Passage => ({
  id: "p", projetId: "x", chapitreId: "c", texte: "", version: 1, archive: false,
  ...(moment !== undefined && { moment }),
});
const relation = (texte: Fait, bible: Fait, moment?: number) =>
  mode.comparer(texte, bible, scene(moment))?.relation ?? null;
const lieu = (valeur: string, reste: Partial<Fait> = {}): Fait => ({ sujet: "Marc", attribut: "lieu", valeur, ...reste });

test("un an d'écart à une autre date est ambigu, pas à la même date", () => {
  assert.equal(relation(age(27), age(32, 2020), 2016), "nuance");
  assert.equal(relation(age(31), age(32, 2020), 2020), "contredit");
});

test("un âge différent sans moment connu est à confirmer", () => {
  assert.equal(relation(age(28), age(32, 2020)), "nuance");
});

test("le moment écrit dans la phrase prime sur celui de la scène", () => {
  assert.equal(relation(age(28, 2016), age(32, 2020), 2020), "soutient");
});

test("un lieu ne vaut que pendant sa période", () => {
  const lyon = lieu("Lyon", { validite: { de: 2018, a: 2020 } });
  assert.equal(relation(lieu("Paris"), lyon, 2019), "contredit");
  assert.equal(relation(lieu("Paris"), lyon, 2021), null);
  assert.equal(relation(lieu("Paris"), lyon), "nuance");
  assert.equal(relation(lieu("lyon"), lyon, 2019), "soutient");
});

test("un trait permanent vaut à tout moment", () => {
  const yeux = (valeur: string): Fait => ({ sujet: "Léa", attribut: "yeux", valeur });
  assert.equal(relation(yeux("bleus"), yeux("verts"), 1999), "contredit");
});
