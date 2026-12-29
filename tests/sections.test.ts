import assert from "node:assert/strict";
import { test } from "node:test";
import { couperSection, debutsDeSection, deplacerSection } from "../appli/livre/sections.js";

test("« *** » sépare les sections, jamais avant le premier paragraphe ni à l'intérieur d'une section", () => {
  const sections = [{ passageIds: ["a", "b"] }, { passageIds: ["d"] }, {}, { passageIds: ["f"] }];
  assert.deepEqual([...debutsDeSection(sections, ["a", "b", "c", "d", "e", "f"])], ["d", "f"]);
  // Du texte avant la première section en est séparé.
  assert.deepEqual([...debutsDeSection(sections, ["x", "a", "b"])], ["a"]);
  assert.deepEqual([...debutsDeSection(undefined, ["a", "b"])], []);
});

test("une section se déplace avec son texte, paragraphes non rattachés compris", () => {
  const sections = [{ id: "s1", passageIds: ["a"] }, { id: "s2", passageIds: ["c"] }, { id: "s3", passageIds: [] }, { id: "s4", passageIds: ["e"] }];
  const ids = ["x", "a", "b", "c", "d", "e"];
  const r = deplacerSection(sections, ids, "s4", 0);
  assert.deepEqual(r?.ordre, ["x", "e", "a", "b", "c", "d"]);
  assert.deepEqual(r?.sections.map((s) => [s.id, s.passageIds]), [["s4", ["e"]], ["s1", ["a", "b"]], ["s2", ["c", "d"]], ["s3", []]]);
  assert.deepEqual(deplacerSection(sections, ids, "s1", 1)?.ordre, ["x", "c", "d", "a", "b", "e"]);
  // Une section sans texte se range aussi ; sur place ou inconnue, rien ne bouge.
  assert.deepEqual(deplacerSection(sections, ids, "s3", 0)?.ordre, ids);
  assert.equal(deplacerSection(sections, ids, "s2", 1), null);
  assert.equal(deplacerSection(sections, ids, "zz", 0), null);
});

test("« *** » ouvre une section au paragraphe, qui emporte la suite de sa section", () => {
  const sections = [{ id: "s1", passageIds: ["a", "c"] }, { id: "s2", passageIds: ["e"] }];
  const ids = ["x", "a", "b", "c", "d", "e"];
  const n = { id: "n", passageIds: [] };
  // Au milieu de s1 : b était non rattaché, c rattaché à s1 ; tous deux passent à la nouvelle section, d suit de lui-même.
  assert.deepEqual(couperSection(sections, ids, "b", n)?.map((s) => [s.id, s.passageIds]), [["s1", ["a"]], ["n", ["b", "c"]], ["s2", ["e"]]]);
  // Avant toute section : la nouvelle vient en tête.
  assert.deepEqual(couperSection(sections, ids, "x", n)?.map((s) => s.id), ["n", "s1", "s2"]);
  // Sans plan : la première section du chapitre.
  assert.deepEqual(couperSection([], ids, "c", n), [{ id: "n", passageIds: ["c"] }]);
  assert.equal(couperSection(sections, ids, "zz", n), null);
});
