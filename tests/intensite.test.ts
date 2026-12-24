import assert from "node:assert/strict";
import { test } from "node:test";
import { empreinte, estimer, moyenne } from "../appli/livre/intensite.js";

const action = "Il bondit. La porte claqua. Marc courut vers le quai, sauta la barrière et attrapa la rampe. Trop tard !";
const description = "La pièce était vaste et sombre, avec de hauts murs gris où la lumière pâle d'une fenêtre étroite dessinait de longues ombres sur le plancher de bois ancien.";
const emotion = "Elle pleurait. La peur lui serrait la gorge, et la honte, et ce chagrin immense qu'elle ne savait plus taire. Pourquoi l'avait-il abandonnée ?";
const complexe = "Bien que la commission eût précédemment considéré, non sans quelque hésitation, que les dispositions réglementaires applicables demeuraient insuffisamment explicites, elle estima néanmoins que leur interprétation systématique justifiait une réévaluation approfondie.";

test("chaque texte domine sur sa mesure", () => {
  const [a, d, e, c] = [estimer(action), estimer(description), estimer(emotion), estimer(complexe)];
  assert.ok(a.action > d.action && a.action > e.action && a.action > c.action, JSON.stringify([a, d, e, c]));
  assert.ok(d.description > a.description && d.description > e.description && d.description > c.description, JSON.stringify([a, d, e, c]));
  assert.ok(e.emotion > a.emotion && e.emotion > d.emotion && e.emotion > c.emotion, JSON.stringify([a, d, e, c]));
  assert.ok(c.complexite > a.complexite && c.complexite > e.complexite, JSON.stringify([a, d, e, c]));
});

test("notes entre 0 et 10, texte vide à zéro", () => {
  for (const t of [action, description, emotion, complexe, "", "Oui.", "!!! ??? !!!", "a ".repeat(5000)]) {
    for (const v of Object.values(estimer(t))) assert.ok(v >= 0 && v <= 10 && Number.isFinite(v), `${t.slice(0, 20)} : ${v}`);
  }
  assert.deepEqual(estimer(""), { action: 0, emotion: 0, rythme: 0, complexite: 0, description: 0 });
  assert.ok(estimer(action).rythme > 7 && estimer(complexe).rythme < 3 && estimer(action).rythme > estimer(description).rythme, JSON.stringify([estimer(action), estimer(complexe)]));
});

test("empreinte liée au texte, moyenne pondérée", () => {
  assert.equal(empreinte(action), empreinte(action));
  assert.notEqual(empreinte(action), empreinte(action + " "));
  assert.equal(moyenne([{ action: 10, emotion: 0, rythme: 0, complexite: 0, description: 0 }, { action: 0, emotion: 0, rythme: 0, complexite: 0, description: 0 }], [3, 1]).action, 7.5);
});
