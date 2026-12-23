import type { Forme, Moteur, Passage } from "../../../src/index.ts";

/** Paragraphe affiché dans l'éditeur. `id` est nul tant que le moteur ne le connaît pas. */
export interface Paragraphe {
  id: string | null;
  texte: string;
  forme?: Forme;
}

/**
 * Applique au moteur l'état de l'éditeur, en gardant l'identité de chaque passage
 * lors d'une division, d'une fusion, d'un déplacement ou d'une annulation.
 * Renvoie l'identifiant de chaque paragraphe (nul pour un nouveau paragraphe vide).
 */
export function reconcilier(moteur: Moteur, projetId: string, chapitreId: string, affiches: Paragraphe[]): (string | null)[] {
  const anciens = new Map(moteur.passagesDuChapitre(projetId, chapitreId).map((p) => [p.id, p]));
  const vus = new Set<string>();
  const ids = affiches.map(({ id }) => {
    if (!id || vus.has(id)) return null;
    const connu = moteur.trouverPassage(id);
    // Copie venant d'un autre livre, ou d'un chapitre où le passage existe encore.
    if (!connu || connu.projetId !== projetId || (!connu.archive && !anciens.has(id))) return null;
    vus.add(id);
    return id;
  });
  const presents = new Set(ids.filter((id) => id !== null));

  affiches.forEach(({ texte }, i) => {
    const id = ids[i];
    const ancien = id ? anciens.get(id) : undefined;
    if (!id || !ancien) return;
    const suivant = affiches[i + 1];
    if (suivant && ids[i + 1] === null && suivant.texte) {
      if (!texte && suivant.texte === ancien.texte) {
        // Entrée en début de paragraphe : le texte garde son identité.
        [ids[i], ids[i + 1]] = [null, id];
        return;
      }
      if (texte && texte + suivant.texte === ancien.texte) {
        const [premier, second] = moteur.diviserPassage(id, texte.length);
        ids[i + 1] = second.id;
        presents.add(second.id);
        anciens.set(id, premier);
        anciens.set(second.id, second);
      }
      return;
    }
    const ordre = [...anciens.keys()];
    const voisin = anciens.get(ordre[ordre.indexOf(id) + 1] ?? "");
    if (voisin && !presents.has(voisin.id) && voisin.texte && texte === ancien.texte + voisin.texte) {
      anciens.set(id, moteur.fusionnerPassages(id, voisin.id, ""));
      anciens.delete(voisin.id);
    }
  });

  for (const p of anciens.values()) {
    if (!presents.has(p.id)) moteur.archiverPassage(p.id);
  }

  affiches.forEach(({ texte }, i) => {
    const id = ids[i];
    if (id) {
      if (moteur.passage(id).archive) {
        moteur.restaurerPassage(id, chapitreId, moteur.passagesDuChapitre(projetId, chapitreId).length);
      }
    } else if (texte) ids[i] = moteur.ajouterPassage(projetId, chapitreId, texte).id;
  });

  const ordre = moteur.passagesDuChapitre(projetId, chapitreId).map((p) => p.id);
  let position = 0;
  affiches.forEach((affiche, i) => {
    const id = ids[i];
    if (!id) return;
    if (ordre[position] !== id) {
      moteur.deplacerPassage(id, chapitreId, position);
      ordre.splice(ordre.indexOf(id), 1);
      ordre.splice(position, 0, id);
    }
    position++;
    actualiser(moteur, id, affiche);
  });
  return ids;
}

/** Transmet le texte et la mise en forme, sans toucher à la structure. */
export function actualiser(moteur: Moteur, id: string, { texte, forme }: Paragraphe): void {
  const actuel: Passage = moteur.passage(id);
  if (actuel.texte !== texte) moteur.modifierPassage(id, { texte });
  if (JSON.stringify(actuel.forme) !== JSON.stringify(forme)) moteur.mettreEnForme(id, forme);
}
