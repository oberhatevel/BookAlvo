import assert from "node:assert/strict";
import { test } from "node:test";
import { conseils, consigneNaturel, empreinte, estimer, estimerNaturel, moyenne, naturel, pointMedian, regularite } from "../appli/livre/intensite.js";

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
  assert.deepEqual(estimer(""), { action: 0, emotion: 0, rythme: 0, soutenu: 0, complexite: 0, description: 0 });
  assert.ok(estimer(action).rythme > 7 && estimer(complexe).rythme < 3 && estimer(action).rythme > estimer(description).rythme, JSON.stringify([estimer(action), estimer(complexe)]));
});

test("empreinte liée au texte, moyenne pondérée", () => {
  assert.equal(empreinte(action), empreinte(action));
  assert.notEqual(empreinte(action), empreinte(action + " "));
  assert.equal(moyenne([{ action: 10, emotion: 0, rythme: 0, soutenu: 0, complexite: 0, description: 0 }, { action: 0, emotion: 0, rythme: 0, soutenu: 0, complexite: 0, description: 0 }], [3, 1]).action, 7.5);
});

test("conseils : passage dense, description qui dure, fin qui retombe ; rien sur un chapitre équilibré", () => {
  const p = (id: string, mots: number, m: Partial<ReturnType<typeof estimer>>) => ({ id, mots, mesure: { action: 5, emotion: 5, rythme: 5, soutenu: 5, complexite: 3, description: 3, ...m } });
  const varie = [p("a", 80, { rythme: 2 }), p("b", 60, { rythme: 8 }), p("c", 90, { rythme: 4 }), p("d", 50, { rythme: 9 }), p("e", 70, { rythme: 3 }), p("f", 60, { rythme: 7 })];
  assert.deepEqual(conseils(varie, true), []);
  assert.deepEqual(conseils([], true), []);
  const dense = [...varie.slice(0, 2), p("x", 90, { complexite: 8, rythme: 1 }), p("y", 90, { complexite: 9, rythme: 9 }), ...varie.slice(2)];
  assert.deepEqual(conseils(dense, true).map((c) => [c.titre, c.passageId]), [["Un passage dense", "x"]]);
  const lent = [...varie, p("l1", 100, { description: 8, action: 1, rythme: 1 }), p("l2", 100, { description: 7, action: 2, rythme: 9 }), ...varie.slice(0, 2)];
  assert.equal(conseils(lent, true)[0]?.titre, "Une description qui dure");
  assert.match(conseils(lent, false)[0]?.texte ?? "", /exemple/);
  const retombe = [...varie, p("z1", 60, { action: 1, emotion: 1, rythme: 1 }), p("z2", 60, { action: 2, emotion: 1, rythme: 9 })];
  assert.ok(conseils(retombe, true).some((c) => c.titre === "Une fin de chapitre qui retombe" && c.passageId === "z1"));
  assert.ok(!conseils(retombe, false).some((c) => c.titre === "Une fin de chapitre qui retombe"));
  assert.ok(conseils(Array.from({ length: 30 }, (_, i) => p(String(i), 300, { complexite: 9, description: 9, action: 0, emotion: 0 })), true).length <= 5);
});

test("style soutenu : vocabulaire riche et tournures littéraires contre registre familier", () => {
  const soutenu = "Nonobstant la réticence qu'il eût éprouvée naguère, il consentit néanmoins à ce que l'assemblée délibérât ; certes, l'opiniâtreté de ses contradicteurs, dont la véhémence confinait à l'outrance, n'avait guère fléchi.";
  const familier = "Bah ouais, le mec a pris sa bagnole et il est parti au boulot. C'était super sympa, genre vraiment cool. Le truc, c'est que le mec a oublié son truc au boulot.";
  const pauvre = "Il a dit que le chat est sur le lit. Le chat est sur le lit et le chien est sur le lit. Il a dit que le chien est sur le lit avec le chat.";
  const [s, f, p] = [estimer(soutenu).soutenu, estimer(familier).soutenu, estimer(pauvre).soutenu];
  assert.ok(s >= 6 && f <= 2 && p <= 2 && s > estimer(action).soutenu, JSON.stringify([s, f, p, estimer(action).soutenu]));
});

test("point médian : médiane pondérée, dans le disque, null sans texte", () => {
  const p = (mots: number, soutenu: number, emotion: number, action: number) => ({ id: "x", mots, mesure: { action, emotion, rythme: 5, soutenu, complexite: 5, description: 5 } });
  assert.equal(pointMedian([]), null);
  assert.deepEqual(pointMedian([p(100, 5, 5, 5)]), { x: 0, y: 0 });
  // Un long paragraphe soutenu et émouvant l'emporte sur deux courts.
  assert.deepEqual(pointMedian([p(10, 0, 0, 10), p(300, 8, 7, 2), p(10, 0, 0, 10)]), { x: 0.6, y: 0.5 });
  const loin = pointMedian([p(100, 10, 10, 0)]);
  assert.ok(loin && Math.hypot(loin.x, loin.y) <= 1.01);
});

test("régularité : écart type pondéré autour de la moyenne, et son niveau", () => {
  const p = (mots: number, soutenu: number, emotion: number, action: number) => ({ id: "x", mots, mesure: { action, emotion, rythme: 5, soutenu, complexite: 5, description: 5 } });
  assert.equal(regularite([p(100, 5, 5, 5)]), null);
  assert.deepEqual(regularite([p(100, 6, 5, 5), p(50, 6, 5, 5)]), { x: 0.2, y: 0, ecart: 0, registre: 0, couleur: 0, niveau: "regulier" });
  // Deux paragraphes égaux, aux deux bouts du registre : écart type de 1 sur cet axe.
  assert.deepEqual(regularite([p(100, 0, 5, 5), p(100, 10, 5, 5)]), { x: 0, y: 0, ecart: 1, registre: 1, couleur: 0, niveau: "contraste" });
  // Un court paragraphe à part pèse peu.
  const r = regularite([p(300, 5, 5, 5), p(300, 5, 5, 5), p(20, 10, 5, 5)]);
  assert.ok(r && r.ecart < 0.2 && r.niveau === "nuance", JSON.stringify(r));
  assert.equal(regularite([p(100, 5, 9, 1), p(100, 5, 1, 9)])?.couleur, 0.8);
});

test("naturel : moyenne pondérée des seuls paragraphes notés par l'IA", () => {
  assert.equal(naturel([{ mots: 100 }, { mots: 50 }]), null);
  assert.deepEqual(naturel([{ mots: 300, naturel: 8 }, { mots: 100, naturel: 4 }, { mots: 900 }]), { part: 70, notes: 2 });
  assert.deepEqual(naturel([{ mots: 10, naturel: 0 }]), { part: 0, notes: 1 });
});

test("consigne de naturel : la mesure, puis garder la voix ou la rendre plus naturelle", () => {
  assert.equal(consigneNaturel(null), null);
  assert.match(consigneNaturel({ part: 80 }) ?? "", /^Naturel du style : 80 % .* 20 % paraît artificiel\. Garde cette voix/);
  assert.match(consigneNaturel({ part: 40 }) ?? "", /60 % paraît artificiel\. Écris cette section d'une voix plus naturelle/);
  assert.ok((consigneNaturel({ part: 0 }) ?? "").length <= 500);
});

test("naturel estimé sans IA : prose passe-partout contre voix singulière, null si trop court", () => {
  const artificiel = "Dans un monde où tout change, il est important de rester fidèle à ses valeurs, à ses rêves et à ses convictions. La ville était à la fois belle, mystérieuse et pleine de promesses. Le silence était palpable, témoignant de la tension, de la peur et de l'attente. En somme, ce voyage était bien plus qu'une simple aventure pour elle.";
  const humain = "Le car de 6 h 40 n'est jamais venu. Marthe a attendu, les mains dans les poches de son anorak, en comptant les voitures qui passaient devant le garage Peugeot : onze. À la douzième, elle a levé le pouce. Un type en Kangoo blanche s'est arrêté trente mètres plus loin, sans un mot, la radio à fond. — Quimper ? Il a haussé les épaules. Elle est montée quand même.";
  const [a, n] = [estimerNaturel(artificiel), estimerNaturel(humain)];
  assert.ok(a !== null && n !== null && a <= 3.5 && n >= 7.5, JSON.stringify([a, n]));
  assert.equal(estimerNaturel("Trop court pour juger."), null);
  // Les paroles d'un personnage ne comptent pas : un robot peut parler comme un robot.
  const robot = "« Il est important de noter que la procédure est à la fois sûre, rapide et efficace. En somme, il convient de rester calme, patient et confiant. En conclusion, il est essentiel de suivre les consignes. »";
  assert.equal(estimerNaturel(robot), null);
  assert.equal(estimerNaturel(`— ${robot.slice(2, -2)}`), null);
  assert.equal(estimerNaturel(`${humain} ${robot}`), estimerNaturel(`${humain} « Oui. »`));
});
