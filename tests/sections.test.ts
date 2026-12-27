import assert from "node:assert/strict";
import { test } from "node:test";
import { debutsDeSection } from "../appli/livre/sections.js";

test("« *** » sépare les sections, jamais avant le premier paragraphe ni à l'intérieur d'une section", () => {
  const sections = [{ passageIds: ["a", "b"] }, { passageIds: ["d"] }, {}, { passageIds: ["f"] }];
  assert.deepEqual([...debutsDeSection(sections, ["a", "b", "c", "d", "e", "f"])], ["d", "f"]);
  // Du texte avant la première section en est séparé.
  assert.deepEqual([...debutsDeSection(sections, ["x", "a", "b"])], ["a"]);
  assert.deepEqual([...debutsDeSection(undefined, ["a", "b"])], []);
});
