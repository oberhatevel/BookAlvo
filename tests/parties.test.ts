import assert from "node:assert/strict";
import { test } from "node:test";
import { nomChapitre, numeroChapitre, rangDePartie, titreNumerote } from "../appli/livre/parties.js";

const c = (id: string, role: string | null = null) => ({ id, position: 0, titre: id.toUpperCase(), objectif: null, resume: null, etat: "a_rediger" as const, role });

test("les parties hors numérotation ne décalent pas les numéros des chapitres", () => {
  const livre = [c("pre", "preface"), c("pro", "prologue"), c("a"), c("b"), c("fin", "conclusion")];
  assert.deepEqual(livre.map((x) => numeroChapitre(livre, x.id)), [null, null, 1, 2, null]);
  assert.deepEqual(livre.map((x) => nomChapitre(livre, x)), ["Préface", "Prologue", "Chapitre 1", "Chapitre 2", "Conclusion"]);
  assert.deepEqual([titreNumerote(livre, livre[0]!), titreNumerote(livre, livre[3]!)], ["PRE", "2. B"]);
});

test("une partie s'insère à sa place d'usage", () => {
  const livre = [c("pre", "preface"), c("pro", "prologue"), c("a"), c("b")];
  assert.equal(rangDePartie(livre, "avant-propos"), 1);
  assert.equal(rangDePartie(livre, "conclusion"), 4);
  assert.equal(rangDePartie([c("a")], "prologue"), 0);
  assert.equal(rangDePartie([c("fin", "conclusion")], "preface"), 0);
  assert.equal(rangDePartie([], "preface"), 0);
});

test("les passages archivés d'un chapitre se confient à un autre, sans changer de version", async () => {
  const { Moteur, ModeDocumentaire, ModeFiction } = await import("../src/index.js");
  const moteur = new Moteur({ documentaire: new ModeDocumentaire(), fiction: new ModeFiction() });
  const projet = moteur.creerProjet("fiction", "Essai");
  const p = moteur.ajouterPassage(projet.id, "ch-a", "Un paragraphe.");
  assert.throws(() => moteur.transfererArchives(projet.id, "ch-a", "ch-b"), /contient encore du texte/);
  moteur.archiverPassage(p.id);
  const version = moteur.passage(p.id).version;
  assert.equal(moteur.transfererArchives(projet.id, "ch-a", "ch-b"), 1);
  assert.deepEqual([moteur.passage(p.id).chapitreId, moteur.passage(p.id).version, moteur.passage(p.id).archive], ["ch-b", version, true]);
});
