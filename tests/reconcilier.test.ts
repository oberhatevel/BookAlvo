import assert from "node:assert/strict";
import { test } from "node:test";
import { canonique, reconcilier } from "../appli/editeur/reconcilier.js";
import { ModeDocumentaire, ModeFiction, Moteur } from "../src/index.js";

function prepare(...textes: string[]) {
  const moteur = new Moteur({ documentaire: new ModeDocumentaire(), fiction: new ModeFiction() });
  const projet = moteur.creerProjet("fiction", "Roman");
  const ids = textes.map((t) => moteur.ajouterPassage(projet.id, "c", t).id);
  const appliquer = (...p: [string | null | undefined, string][]) =>
    reconcilier(moteur, projet.id, "c", p.map(([id, texte]) => ({ id: id ?? null, texte })));
  const textesDuMoteur = () => moteur.passagesDuChapitre(projet.id, "c").map((p) => p.texte);
  return { moteur, projet, ids, appliquer, textesDuMoteur };
}

test("une division garde les énoncés des deux parties", () => {
  const { moteur, ids: [a], appliquer, textesDuMoteur } = prepare("Il pleut. Léa a 32 ans.");
  const enonce = moteur.ajouterEnonce(a!, "Léa a 32 ans.");
  const ids = appliquer([a, "Il pleut. "], [null, "Léa a 32 ans."]);
  assert.deepEqual(textesDuMoteur(), ["Il pleut. ", "Léa a 32 ans."]);
  assert.equal(moteur.enonce(enonce.id).passageId, ids[1]);
  assert.equal(moteur.enonce(enonce.id).obsolete, false);
});

test("Entrée en début de paragraphe laisse son identité au texte", () => {
  const { ids: [a], appliquer, textesDuMoteur } = prepare("Léa.");
  assert.deepEqual(appliquer([a, ""], [null, "Léa."]), [null, a]);
  assert.deepEqual(textesDuMoteur(), ["Léa."]);
});

test("fusion, puis annulation", () => {
  const { moteur, ids: [a, b], appliquer, textesDuMoteur } = prepare("Un. ", "Léa a 32 ans.");
  const enonce = moteur.ajouterEnonce(b!, "Léa a 32 ans.");
  appliquer([a, "Un. Léa a 32 ans."]);
  assert.equal(moteur.enonce(enonce.id).passageId, a);
  assert.equal(moteur.passage(b!).archive, true);
  assert.deepEqual(appliquer([a, "Un. "], [b, "Léa a 32 ans."]), [a, b]);
  assert.deepEqual(textesDuMoteur(), ["Un. ", "Léa a 32 ans."]);
});

test("suppression annulée, déplacement et copie", () => {
  const { ids: [a, b, c], appliquer, textesDuMoteur } = prepare("A", "B", "C");
  appliquer([a, "A"], [c, "C"]);
  assert.deepEqual(textesDuMoteur(), ["A", "C"]);
  assert.deepEqual(appliquer([c, "C"], [b, "B"], [a, "A"]), [c, b, a]);
  assert.deepEqual(textesDuMoteur(), ["C", "B", "A"]);
  const [, , , copie] = appliquer([c, "C"], [b, "B"], [a, "A"], [c, "C"]);
  assert.ok(copie && copie !== c);
});

test("un paragraphe vide n'est pas enregistré, un paragraphe d'un autre livre devient nouveau", () => {
  const { appliquer, textesDuMoteur } = prepare();
  assert.deepEqual(appliquer([null, ""]), [null]);
  const [id] = appliquer(["inconnu", "Texte"]);
  assert.notEqual(id, "inconnu");
  assert.deepEqual(textesDuMoteur(), ["Texte"]);
});

test("suites aléatoires : le moteur contient toujours le texte affiché", () => {
  const { moteur, projet, appliquer } = prepare();
  let graine = 7;
  const hasard = (n: number) => (graine = (graine * 48271) % 2147483647) % n;
  let affiches: [string | null, string][] = [[null, "Le chat dort. Léa lit."]];
  const passes: (typeof affiches)[] = [];
  for (let tour = 0; tour < 600; tour++) {
    const i = hasard(affiches.length);
    const [id, texte] = affiches[i]!;
    const suivant = affiches[i + 1];
    const action = hasard(6);
    if (action === 0 && texte) {
      const c = hasard(texte.length + 1);
      affiches.splice(i, 1, [id, texte.slice(0, c)], [null, texte.slice(c)]);
    } else if (action === 1 && suivant) affiches.splice(i, 2, [id, texte + suivant[1]]);
    else if (action === 2 && affiches.length > 1) affiches.splice(i, 1);
    else if (action === 3) affiches[i] = [id, `${texte} mot${tour}`];
    else if (action === 4) affiches.splice(hasard(affiches.length), 0, ...affiches.splice(i, 1));
    else if (passes.length) affiches = structuredClone(passes[hasard(passes.length)]!);
    if (!affiches.length) affiches = [[null, ""]];
    const ids = appliquer(...affiches);
    affiches = affiches.map(([, t], k) => [ids[k] ?? null, t]);
    passes.push(structuredClone(affiches));
    const attendu = affiches.filter(([k]) => k).map(([k, t]) => [k, t]);
    assert.deepEqual(moteur.passagesDuChapitre(projet.id, "c").map((p) => [p.id, p.texte]), attendu);
    assert.ok(affiches.every(([k, t]) => k || !t));
  }
});

test("la mise en forme se compare sans tenir compte de l'ordre des clés", () => {
  const client = { style: "image", image: { id: "a", largeur: 60, hauteur: 90 }, marques: [{ de: 0, a: 3, type: "gras" }] };
  const serveur = { image: { id: "a", hauteur: 90, largeur: 60 }, marques: [{ a: 3, de: 0, type: "gras" }], style: "image" };
  assert.equal(canonique(client), canonique(serveur));
  assert.notEqual(canonique(client), canonique({ ...serveur, style: "titre" }));
  assert.equal(canonique(undefined), canonique(undefined));
});
