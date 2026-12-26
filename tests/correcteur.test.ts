import assert from "node:assert/strict";
import { test } from "node:test";
import { decaler, filtrer, lots, nomsPropres, repartir } from "../appli/livre/correcteur.js";

const paragraphes = [{ id: "a", texte: "Les chat dort." }, { id: "b", texte: "   " }, { id: "c", texte: "Il a manger une pomme, puis il est partis." }];

test("le chapitre part en envois bornés, et chaque signalement retrouve son paragraphe", () => {
  const [lot, ...reste] = lots(paragraphes, 1000);
  assert.ok(lot);
  assert.equal(reste.length, 0);
  assert.equal(lot.texte, "Les chat dort.\n\nIl a manger une pomme, puis il est partis.");
  const d = lot.texte.indexOf("manger");
  const s = repartir(lot, [
    { offset: d, length: 6, message: "Participe passé attendu.", replacements: [{ value: "mangé" }, { value: "mangé" }, { value: "" }], rule: { id: "A_INFINITIF", category: { name: "Grammaire" } } },
    { offset: 4, length: 4, shortMessage: "Accord", replacements: [{ value: "chats" }] },
    // À cheval sur deux paragraphes : écarté.
    { offset: 10, length: 10, message: "x" },
  ]);
  assert.deepEqual(s.map((x) => [x.passageId, x.debut, x.fin, x.avant, x.propositions]), [["c", 5, 11, "manger", ["mangé"]], ["a", 4, 8, "chat", ["chats"]]]);
  assert.equal(s[1]?.message, "Accord");
  // Un envoi ne dépasse jamais la limite ; un paragraphe trop long part seul, tronqué.
  const petits = lots([...paragraphes, { id: "d", texte: "x".repeat(80) }], 45);
  assert.deepEqual(petits.map((l) => l.parts.map((p) => p.id)), [["a"], ["c"], ["d"]]);
  assert.ok(petits.every((l) => l.texte.length <= 45));
});

test("une correction appliquée décale les suivantes du même paragraphe", () => {
  const base = { message: "", propositions: [], regle: "", categorie: "", orthographe: false };
  const un = { ...base, passageId: "c", debut: 5, fin: 11, avant: "manger" };
  const deux = { ...base, passageId: "c", debut: 35, fin: 41, avant: "partis" };
  const dedans = { ...base, passageId: "c", debut: 3, fin: 8, avant: "a man" };
  const ailleurs = { ...base, passageId: "a", debut: 4, fin: 8, avant: "chat" };
  const apres = decaler([un, deux, dedans, ailleurs], un, "mangé");
  assert.deepEqual(apres.map((s) => [s.passageId, s.debut, s.fin]), [["c", 34, 40], ["a", 4, 8]]);
  assert.equal("Il a mangé une pomme, puis il est partis.".slice(34, 40), "partis");
});

test("le dictionnaire du livre et les noms propres récurrents ne sont plus signalés", () => {
  const textes = ["Maëlys ouvrit la porte. Kerbrat attendait.", "« Maëlys ? » dit Kerbrat.", "Maëlys sourit. Le zorglub ronronna. Elle vit Yanis."];
  const noms = nomsPropres(textes, ["Yanis Le Goff"]);
  assert.deepEqual([noms.has("maëlys"), noms.has("kerbrat"), noms.has("yanis"), noms.has("goff"), noms.has("zorglub")], [true, false, true, true, false]);
  const s = (avant: string, orthographe = true) => ({ passageId: "a", debut: 0, fin: avant.length, avant, message: "", propositions: [], regle: "", categorie: "", orthographe });
  const tri = filtrer([s("Maëlys"), s("Kerbrat"), s("zorglub"), s("Zorglub"), s("Yanis"), s("Maëlys", false), s("maëlys")], { dictionnaire: ["Zorglub"], noms });
  // Kerbrat n'apparaît que deux fois ; une faute de grammaire sur un nom reste signalée ; « maëlys » sans majuscule aussi.
  assert.deepEqual(tri.gardes.map((x) => [x.avant, x.orthographe]), [["Kerbrat", true], ["Maëlys", false], ["maëlys", true]]);
  assert.deepEqual([tri.dictionnaire, tri.noms], [2, 2]);
});
