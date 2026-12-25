import assert from "node:assert/strict";
import { test } from "node:test";
import { chiffresIsbn, codeBarres, ean13, isbnLisible } from "../appli/livre/isbn.js";

test("ISBN-13 : clé de contrôle et code-barres EAN-13", () => {
  assert.equal(chiffresIsbn("978-3-16-148410-0"), "9783161484100");
  assert.equal(chiffresIsbn("978-3-16-148410-1"), null, "clé fausse");
  assert.equal(chiffresIsbn("3-16-148410-X"), null, "ISBN-10 refusé");
  assert.equal(chiffresIsbn(""), null);
  const modules = ean13("9783161484100");
  assert.equal(modules.length, 95);
  // Premier chiffre 9 : parités LGGLGL pour 7, 8, 3, 1, 6, 1.
  assert.equal(modules.slice(0, 45), "101" + "0111011" + "0001001" + "0100001" + "0011001" + "0000101" + "0011001");
  assert.equal(modules.slice(45, 50), "01010");
  // Moitié droite : 4, 8, 4, 1, 0, 0.
  assert.equal(modules.slice(50), "1011100" + "1001000" + "1011100" + "1100110" + "1110010" + "1110010" + "101");
  const svg = codeBarres("978-3-16-148410-0");
  assert.ok(svg && svg.includes("ISBN 978-3-16-148410-0") && (svg.match(/<rect x=/g) ?? []).length === [...modules].filter((b) => b === "1").length);
  assert.equal(codeBarres("123"), null);
  assert.equal(isbnLisible("9783161484100"), "978-3161484100");
});
