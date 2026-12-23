import assert from "node:assert/strict";
import { test } from "node:test";
import { ErreurMoteur, ModeDocumentaire, ModeFiction, Moteur, type Comparaison } from "../src/index.js";
import { EXTRAIT, age, livreDocumentaire, preparer, roman, taux } from "./outils.ts";

const PHRASE = "62 % des 100 répondants utilisent l'IA.";
const livre = () => livreDocumentaire(PHRASE, taux(62, "100 répondants"));

test("R1 : une citation absente de la source est rejetée", () => {
  const { moteur, projet, source } = livre();
  assert.throws(
    () => moteur.ajouterReference(projet.id, { type: "extrait", contenu: "80 % des répondants", faits: [], sourceId: source.id }),
    /introuvable/,
  );
});

test("R1 : la source d'un autre projet est refusée", () => {
  const { moteur, source } = livre();
  const autre = moteur.creerProjet("documentaire", "Autre");
  assert.throws(
    () => moteur.ajouterReference(autre.id, { type: "extrait", contenu: EXTRAIT, faits: [], sourceId: source.id }),
    /autre projet/,
  );
});

test("R2 : la page est donnée seulement si elle est connue", () => {
  const { moteur, documentaire, projet, reference } = livre();
  assert.ok(reference.localisation);
  assert.equal(reference.localisation.page, undefined);
  const texte = "Page une. Page deux, contenu utile.";
  const source = documentaire.ajouterSource(projet.id, "PDF", {
    texte,
    pages: [{ numero: 1, debut: 0 }, { numero: 2, debut: 10 }],
  });
  const extrait = moteur.ajouterReference(projet.id, { type: "extrait", contenu: "contenu utile", faits: [], sourceId: source.id });
  assert.equal(extrait.localisation?.page, 2);
});

test("R3 : changer un chiffre annule la validation et rend l'énoncé obsolète", async () => {
  const { moteur, projet, passage, enonce } = livre();
  await moteur.controler(enonce.id);
  moteur.decider(enonce.id, { type: "valide" });
  assert.equal(moteur.aTraiter(projet.id).length, 0);

  moteur.modifierPassage(passage.id, { texte: PHRASE.replace("62", "72") });
  assert.equal(moteur.verdict(enonce.id)?.aReexaminer, true);
  assert.equal(moteur.enonce(enonce.id).obsolete, true);
  assert.equal(moteur.aTraiter(projet.id).length, 1);
  await assert.rejects(moteur.controler(enonce.id), /extrait à nouveau/);
});

test("R3 : un énoncé déplacé dans son passage est relocalisé puis recontrôlé", async () => {
  const { moteur, passage, enonce } = livre();
  await moteur.controler(enonce.id);
  moteur.modifierPassage(passage.id, { texte: `Selon l'enquête, ${PHRASE}` });
  assert.equal(moteur.verdict(enonce.id)?.aReexaminer, true);
  assert.equal(moteur.enonce(enonce.id).debut, 17);
  assert.equal((await moteur.controler(enonce.id)).aReexaminer, false);
  assert.equal(moteur.historiqueDesVerdicts(enonce.id).length, 2);
});

test("R3 : modifier, retirer ou ajouter une référence utile périme le verdict", async () => {
  const { moteur, projet, fiche, enonce } = roman("Léa avait 32 ans.", 2020, age(32));
  assert.equal((await moteur.controler(enonce.id)).valeur, "compatible");

  moteur.modifierReference(fiche.id, { faits: [age(40, 2020)] });
  assert.equal(moteur.verdict(enonce.id)?.aReexaminer, true);
  assert.equal((await moteur.controler(enonce.id)).valeur, "contradictoire");

  moteur.retirerReference(fiche.id);
  assert.equal(moteur.verdict(enonce.id)?.aReexaminer, true);
  assert.equal((await moteur.controler(enonce.id)).valeur, "sans_reference");

  moteur.ajouterReference(projet.id, { type: "fiche", contenu: "Léa", faits: [age(32, 2020)], statut: "confirmee" });
  assert.equal(moteur.verdict(enonce.id)?.aReexaminer, true);
});

test("R3 : une référence sans rapport ne périme rien", async () => {
  const { moteur, projet, enonce } = roman("Léa avait 32 ans.", 2020, age(32));
  await moteur.controler(enonce.id);
  moteur.ajouterReference(projet.id, {
    type: "fiche", contenu: "Marc est médecin.", statut: "confirmee",
    faits: [{ sujet: "Marc", attribut: "métier", valeur: "médecin" }],
  });
  assert.equal(moteur.verdict(enonce.id)?.aReexaminer, false);
});

test("R3 : une modification pendant un contrôle asynchrone périme le résultat", async () => {
  let repondre!: (c: Comparaison) => void;
  class ModeLent extends ModeFiction {
    override comparer(): any {
      return new Promise<Comparaison>((resolve) => (repondre = resolve));
    }
  }
  const moteur = new Moteur({ documentaire: new ModeDocumentaire(), fiction: new ModeLent() });
  const projet = moteur.creerProjet("fiction", "Roman");
  moteur.ajouterReference(projet.id, { type: "fiche", contenu: "Léa", faits: [age(32)], statut: "confirmee" });
  const passage = moteur.ajouterPassage(projet.id, "ch1", "Léa avait 32 ans.");
  const enonce = moteur.ajouterEnonce(passage.id, passage.texte, { faits: [age(32)] });

  const controle = moteur.controler(enonce.id);
  moteur.modifierPassage(passage.id, { texte: "Ce jour-là, Léa avait 32 ans." });
  repondre({ relation: "soutient", explication: "" });
  assert.equal((await controle).aReexaminer, true);
});

test("R4 : deux sources opposées donnent une contradiction qui montre les deux", async () => {
  const { moteur, documentaire, projet, enonce } = livre();
  const autre = documentaire.ajouterSource(projet.id, "Autre", { texte: "48 % des 100 répondants." });
  moteur.ajouterReference(projet.id, {
    type: "extrait", contenu: "48 % des 100 répondants", faits: [taux(48, "100 répondants")],
    statut: "confirmee", sourceId: autre.id,
  });
  const verdict = await moteur.controler(enonce.id);
  assert.equal(verdict.valeur, "contradictoire");
  assert.deepEqual(verdict.liens.map((l) => l.relation).sort(), ["contredit", "soutient"]);
});

test("R5 : une proposition n'a aucun effet avant sa confirmation", async () => {
  const { moteur, projet, fiche, enonce } = roman("Léa avait 28 ans.", 2020, age(28));
  moteur.retirerReference(fiche.id);
  const proposition = moteur.ajouterReference(projet.id, { type: "fiche", contenu: "Léa", faits: [age(28, 2020)] });
  assert.equal(proposition.statut, "proposee");
  assert.equal((await moteur.controler(enonce.id)).valeur, "sans_reference");
  assert.equal(moteur.verdict(enonce.id)?.aReexaminer, false);

  moteur.confirmerReference(proposition.id);
  assert.equal(moteur.verdict(enonce.id)?.aReexaminer, true);
  assert.equal((await moteur.controler(enonce.id)).valeur, "compatible");
});

test("R6 : un écart volontaire exige un motif et sort de la liste à traiter", async () => {
  const { moteur, projet, enonce } = roman("Léa avait 28 ans.", 2020, age(28));
  await moteur.controler(enonce.id);
  assert.equal(moteur.aTraiter(projet.id).length, 1);
  assert.throws(() => moteur.decider(enonce.id, { type: "valide" }), ErreurMoteur);
  assert.throws(() => moteur.decider(enonce.id, { type: "ecart_accepte", motif: " " }), /motif/);
  moteur.decider(enonce.id, { type: "ecart_accepte", motif: "Narrateur non fiable" });
  assert.equal(moteur.aTraiter(projet.id).length, 0);
});

test("un énoncé n'est étayé que si tous ses faits le sont", async () => {
  const { moteur, passage } = livre();
  const enonce = moteur.ajouterEnonce(passage.id, PHRASE, {
    faits: [taux(62, "100 répondants"), { sujet: "enquête", attribut: "année", valeur: 2025 }],
  });
  assert.equal((await moteur.controler(enonce.id)).valeur, "incertain");
});

test("un énoncé factuel sans fait extrait reste sans référence, une opinion est non applicable", async () => {
  const { moteur, passage } = livre();
  const factuel = moteur.ajouterEnonce(passage.id, PHRASE);
  const opinion = moteur.ajouterEnonce(passage.id, PHRASE, { controlable: false });
  assert.equal((await moteur.controler(factuel.id)).valeur, "sans_reference");
  assert.equal((await moteur.controler(opinion.id)).valeur, "non_applicable");
});

test("remplacer une source relocalise les extraits présents et retire les autres", async () => {
  const { moteur, documentaire, source, reference, enonce } = livre();
  await moteur.controler(enonce.id);
  documentaire.remplacerSource(moteur, source.id, { texte: `Nouvelle édition. ${EXTRAIT}.` });
  assert.equal(moteur.reference(reference.id).localisation?.debut, 18);
  assert.equal(moteur.verdict(enonce.id)?.aReexaminer, true);

  await moteur.controler(enonce.id);
  documentaire.remplacerSource(moteur, source.id, { texte: "Contenu différent." });
  assert.equal(moteur.reference(reference.id).statut, "retiree");
  assert.equal((await moteur.controler(enonce.id)).valeur, "sans_reference");
});

test("diviser conserve le premier identifiant et répartit les énoncés", async () => {
  const { moteur } = preparer();
  const projet = moteur.creerProjet("fiction", "Roman");
  const passage = moteur.ajouterPassage(projet.id, "ch1", "Léa dort. Marc lit.", { moment: 2020 });
  const [lea, marc, tout] = ["Léa dort.", "Marc lit.", "dort. Marc"].map((t) => moteur.ajouterEnonce(passage.id, t));
  await moteur.controler(marc!.id);
  const [premier, second] = moteur.diviserPassage(passage.id, 10);

  assert.equal(premier.id, passage.id);
  assert.equal(second.moment, 2020);
  assert.equal(moteur.enonce(lea!.id).passageId, premier.id);
  const deplace = moteur.enonce(marc!.id);
  assert.equal(deplace.passageId, second.id);
  assert.equal(second.texte.slice(deplace.debut, deplace.fin), "Marc lit.");
  assert.equal(moteur.verdict(marc!.id)?.aReexaminer, true);
  assert.equal(moteur.enonce(tout!.id).obsolete, true);
  assert.deepEqual(moteur.passagesDuChapitre(projet.id, "ch1").map((p) => p.id), [premier.id, second.id]);
});

test("fusionner archive le second passage et n'invente pas de moment", () => {
  const { moteur } = preparer();
  const projet = moteur.creerProjet("fiction", "Roman");
  const a = moteur.ajouterPassage(projet.id, "ch1", "Léa dort.", { moment: 2020 });
  const b = moteur.ajouterPassage(projet.id, "ch1", "Marc lit.", { moment: 2016 });
  const enonce = moteur.ajouterEnonce(b.id, "Marc lit.");
  assert.throws(() => moteur.fusionnerPassages(b.id, a.id), /se suivent/);
  const fusion = moteur.fusionnerPassages(a.id, b.id);
  const place = moteur.enonce(enonce.id);
  assert.equal(fusion.id, a.id);
  assert.equal(fusion.moment, undefined);
  assert.equal(fusion.texte.slice(place.debut, place.fin), "Marc lit.");
  assert.equal(moteur.passage(b.id).archive, true);
  assert.throws(() => moteur.modifierPassage(b.id, { texte: "x" }), /archivé/);
});

test("déplacer conserve l'identifiant et le verdict", async () => {
  const { moteur, projet, passage, enonce } = livre();
  await moteur.controler(enonce.id);
  moteur.deplacerPassage(passage.id, "ch2", 0);
  assert.equal(moteur.passagesDuChapitre(projet.id, "ch1").length, 0);
  assert.equal(moteur.passagesDuChapitre(projet.id, "ch2")[0]?.id, passage.id);
  assert.equal(moteur.verdict(enonce.id)?.aReexaminer, false);
});

test("les versions anciennes restent disponibles et l'état est protégé", () => {
  const { moteur, passage } = livre();
  passage.texte = "modifié hors du moteur";
  assert.equal(moteur.passage(passage.id).texte, PHRASE);
  moteur.modifierPassage(passage.id, { texte: "Nouveau texte." });
  assert.deepEqual(moteur.versionsDuPassage(passage.id).map((p) => p.texte), [PHRASE, "Nouveau texte."]);
});

test("les projets sont isolés", async () => {
  const { moteur } = roman("Léa avait 28 ans.", 2020, age(28));
  const autre = moteur.creerProjet("fiction", "Autre roman");
  const passage = moteur.ajouterPassage(autre.id, "ch1", "Léa avait 28 ans.", { moment: 2020 });
  const enonce = moteur.ajouterEnonce(passage.id, passage.texte, { faits: [age(28)] });
  assert.equal((await moteur.controler(enonce.id)).valeur, "sans_reference");
});
