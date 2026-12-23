/**
 * Parcours réel : moteur TypeScript -> API -> MySQL -> relecture.
 * Lancer l'API avec BOOKALVO_IA=simule, puis : npm run test:api
 */
import assert from "node:assert/strict";
import { roman, age } from "./outils.ts";

const BASE = process.env["BOOKALVO_URL"] ?? "http://127.0.0.1:8000";
const cookies = new Map<string, string>();

async function appel(methode: string, chemin: string, corps?: unknown): Promise<{ statut: number; json: any }> {
  const reponse = await fetch(`${BASE}/api/${chemin}`, {
    method: methode,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Cookie: [...cookies].map(([n, v]) => `${n}=${v}`).join("; "),
      "X-XSRF-TOKEN": decodeURIComponent(cookies.get("XSRF-TOKEN") ?? ""),
    },
    ...(corps !== undefined && { body: JSON.stringify(corps) }),
  });
  for (const c of reponse.headers.getSetCookie()) {
    const [, nom, valeur] = /^([^=]+)=([^;]*)/.exec(c)!;
    cookies.set(nom!, valeur!);
  }
  const texte = await reponse.text();
  return { statut: reponse.status, json: texte ? JSON.parse(texte) : null };
}

const compte = { name: "Test", email: `${crypto.randomUUID()}@exemple.fr`, password: "mot-de-passe-de-test" };
assert.equal((await appel("POST", "inscription", compte)).statut, 419, "sans jeton CSRF, la requête est refusée");
await appel("GET", "csrf");
assert.equal((await appel("POST", "inscription", compte)).statut, 201);

// Le moteur contrôle un roman, puis l'état est enregistré.
const { moteur, projet, passage, enonce } = roman("Léa avait 28 ans.", 2020, age(28));
await moteur.controler(enonce.id);
moteur.decider(enonce.id, { type: "ecart_accepte", motif: "Narrateur non fiable" });
const chapitreId = crypto.randomUUID();
moteur.deplacerPassage(passage.id, chapitreId, 0);
assert.equal((await appel("POST", "projets", projet)).statut, 201);

const envoi = (revisionBase: number) => ({
  operationId: crypto.randomUUID(),
  revisionBase,
  chapitres: [{ id: chapitreId, position: 0, titre: "Un", etat: "brouillon" }],
  references: moteur.references(projet.id),
  passages: moteur.passagesDuChapitre(projet.id, chapitreId).map((p, position) => ({ ...p, position })),
  enonces: [moteur.enonce(enonce.id)],
  verdicts: moteur.historiqueDesVerdicts(enonce.id),
});
const premier = await appel("POST", `projets/${projet.id}/synchronisation`, envoi(0));
assert.deepEqual([premier.statut, premier.json], [200, { revision: 1 }]);

const etat = (await appel("GET", `projets/${projet.id}`)).json;
assert.deepEqual(etat.references, moteur.references(projet.id));
assert.deepEqual(etat.enonces, [moteur.enonce(enonce.id)]);
assert.deepEqual(etat.verdicts, moteur.historiqueDesVerdicts(enonce.id));
const { position: _, ...relu } = etat.passages[0];
assert.deepEqual(relu, moteur.passage(passage.id));

// Dix onglets enregistrent en même temps : un seul gagne.
moteur.modifierPassage(passage.id, { texte: "Léa avait 32 ans." });
const simultanes = await Promise.all(Array.from({ length: 10 }, () => appel("POST", `projets/${projet.id}/synchronisation`, envoi(1))));
assert.deepEqual(simultanes.map((r) => r.statut).sort(), [200, ...Array(9).fill(409)]);

// Dix démarrages simultanés : une seule génération.
const demarrages = await Promise.all(Array.from({ length: 10 }, () => appel("POST", `projets/${projet.id}/generations`, { type: "plan" })));
assert.deepEqual(demarrages.map((r) => r.statut).sort(), [201, ...Array(9).fill(409)]);
const generation = demarrages.find((r) => r.statut === 201)!.json.id;
const fin = await appel("POST", `projets/${projet.id}/generations/${generation}/etape-suivante`);
assert.equal(fin.json.statut, "terminee");

assert.equal((await appel("DELETE", "moi", { password: compte.password })).statut, 204);
assert.equal((await appel("GET", "moi")).statut, 401);
console.log("Parcours moteur -> API -> MySQL réussi.");
