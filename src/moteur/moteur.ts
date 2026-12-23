import { cle } from "./texte.ts";
import {
  ErreurMoteur,
  type Decision,
  type Enonce,
  type EtatLivre,
  type Fait,
  type Forme,
  type Lien,
  type Mode,
  type Passage,
  type Projet,
  type Reference,
  type TypeProjet,
  type ValeurVerdict,
  type Verdict,
} from "./types.ts";

type NouvelleReference = Pick<Reference, "type" | "contenu" | "faits"> &
  Partial<Pick<Reference, "statut" | "sourceId">>;

const copie = <T>(valeur: T): T => structuredClone(valeur);

/**
 * Moteur de cohérence commun aux deux modes. État en mémoire pour l'instant.
 * Les objets renvoyés sont des copies : l'état ne change que par les méthodes.
 */
export class Moteur {
  readonly #modes: Record<TypeProjet, Mode>;
  readonly #projets = new Map<string, Projet>();
  readonly #passages = new Map<string, Passage>();
  /** Ordre des passages, par projet et chapitre. */
  readonly #ordre = new Map<string, string[]>();
  readonly #references = new Map<string, Reference>();
  readonly #enonces = new Map<string, Enonce>();
  /** Tous les verdicts d'un énoncé ; le dernier est le verdict courant. */
  readonly #verdicts = new Map<string, Verdict[]>();
  readonly #versionsPassages = new Map<string, Passage[]>();
  readonly #versionsReferences = new Map<string, Reference[]>();

  constructor(modes: Record<TypeProjet, Mode>) {
    this.#modes = modes;
  }

  // --- Projets -----------------------------------------------------------

  creerProjet(type: TypeProjet, titre: string): Projet {
    const projet = { id: crypto.randomUUID(), type, titre };
    this.#projets.set(projet.id, projet);
    return copie(projet);
  }

  /** Reprend un livre déjà enregistré, sans refaire les contrôles. */
  charger(projet: Projet, etat: EtatLivre): void {
    if (this.#projets.has(projet.id)) throw new ErreurMoteur("Ce livre est déjà chargé.");
    this.#projets.set(projet.id, { id: projet.id, type: projet.type, titre: projet.titre });
    const parPosition = copie(etat.passages).sort((a, b) => a.position - b.position);
    for (const { position: _, ...passage } of parPosition) {
      this.#enregistrerPassage(passage);
      if (!passage.archive) this.#chapitre(projet.id, passage.chapitreId).push(passage.id);
    }
    for (const reference of copie(etat.references)) this.#enregistrerReference(reference);
    for (const enonce of copie(etat.enonces)) this.#enonces.set(enonce.id, enonce);
    for (const verdict of copie(etat.verdicts)) {
      this.#verdicts.set(verdict.enonceId, [...(this.#verdicts.get(verdict.enonceId) ?? []), verdict]);
    }
  }

  etat(projetId: string): EtatLivre {
    const enonces = this.enonces(projetId);
    return {
      passages: [...this.#passages.values()]
        .filter((p) => p.projetId === projetId)
        .map((p) => ({
          ...copie(p),
          position: p.archive ? 0 : this.#chapitre(projetId, p.chapitreId).indexOf(p.id),
        })),
      references: this.references(projetId),
      enonces,
      verdicts: enonces.flatMap((e) => this.historiqueDesVerdicts(e.id)),
    };
  }

  // --- Passages ----------------------------------------------------------

  ajouterPassage(
    projetId: string,
    chapitreId: string,
    texte: string,
    options: { moment?: number } = {},
  ): Passage {
    this.#projet(projetId);
    const passage: Passage = {
      id: crypto.randomUUID(),
      projetId,
      chapitreId,
      texte,
      version: 1,
      archive: false,
      ...(options.moment !== undefined && { moment: options.moment }),
    };
    this.#enregistrerPassage(passage);
    this.#chapitre(projetId, chapitreId).push(passage.id);
    return copie(passage);
  }

  passage(id: string): Passage {
    return copie(this.#passage(id));
  }

  /** `moment: null` efface le moment du récit. */
  modifierPassage(id: string, changement: { texte?: string; moment?: number | null }): Passage {
    const actuel = this.#passageActif(id);
    const suivant: Passage = { ...actuel, texte: changement.texte ?? actuel.texte };
    if (changement.moment === null) delete suivant.moment;
    else if (changement.moment !== undefined) suivant.moment = changement.moment;

    if (suivant.texte === actuel.texte && suivant.moment === actuel.moment) return copie(actuel);
    suivant.version++;
    this.#suivre(suivant);
    return copie(suivant);
  }

  trouverPassage(id: string): Passage | undefined {
    return copie(this.#passages.get(id));
  }

  /** Change la présentation sans créer de version. */
  mettreEnForme(id: string, forme: Forme | undefined): void {
    const passage = this.#passageActif(id);
    if (forme) passage.forme = copie(forme);
    else delete passage.forme;
  }

  /** Retire un passage du chapitre. Il reste récupérable. */
  archiverPassage(id: string): void {
    const passage = this.#passageActif(id);
    const ordre = this.#chapitre(passage.projetId, passage.chapitreId);
    ordre.splice(ordre.indexOf(id), 1);
    this.#suivre({ ...passage, archive: true, version: passage.version + 1 });
  }

  restaurerPassage(id: string, chapitreId: string, position: number): Passage {
    const passage = this.#passage(id);
    if (!passage.archive) throw new ErreurMoteur("Ce passage n'est pas archivé.");
    const ordre = this.#chapitre(passage.projetId, chapitreId);
    if (!Number.isInteger(position) || position < 0 || position > ordre.length) {
      throw new ErreurMoteur("Position de passage invalide.");
    }
    ordre.splice(position, 0, id);
    const restaure = { ...passage, chapitreId, archive: false, version: passage.version + 1 };
    this.#suivre(restaure);
    return copie(restaure);
  }

  /** La première partie garde l'identifiant, la seconde en reçoit un nouveau. */
  diviserPassage(id: string, coupure: number): [Passage, Passage] {
    const actuel = this.#passageActif(id);
    if (!Number.isInteger(coupure) || coupure <= 0 || coupure >= actuel.texte.length) {
      throw new ErreurMoteur("La coupure doit se trouver à l'intérieur du passage.");
    }
    const premier = { ...actuel, texte: actuel.texte.slice(0, coupure), version: actuel.version + 1 };
    const second = { ...actuel, id: crypto.randomUUID(), texte: actuel.texte.slice(coupure), version: 1 };
    this.#enregistrerPassage(premier);
    this.#enregistrerPassage(second);
    const ordre = this.#chapitre(actuel.projetId, actuel.chapitreId);
    ordre.splice(ordre.indexOf(id) + 1, 0, second.id);

    for (const enonce of this.#enoncesDuPassage(id)) {
      if (enonce.obsolete) continue;
      if (enonce.fin <= coupure) this.#deplacerEnonce(enonce, premier, enonce.debut);
      else if (enonce.debut >= coupure) this.#deplacerEnonce(enonce, second, enonce.debut - coupure);
      else this.#rendreObsolete(enonce);
    }
    return [copie(premier), copie(second)];
  }

  /** Fusionne deux passages voisins. Le second est archivé. */
  fusionnerPassages(premierId: string, secondId: string, separateur = " "): Passage {
    const premier = this.#passageActif(premierId);
    const second = this.#passageActif(secondId);
    const ordre = this.#chapitre(premier.projetId, premier.chapitreId);
    if (premierId === secondId || ordre[ordre.indexOf(premierId) + 1] !== secondId) {
      throw new ErreurMoteur("Seuls deux passages qui se suivent peuvent être fusionnés.");
    }
    const decalage = premier.texte.length + separateur.length;
    const fusion: Passage = {
      ...premier,
      texte: premier.texte + separateur + second.texte,
      version: premier.version + 1,
    };
    // Deux moments différents : on ne choisit pas à la place de l'auteur.
    if (premier.moment !== second.moment) delete fusion.moment;

    const duPremier = this.#enoncesDuPassage(premierId);
    const duSecond = this.#enoncesDuPassage(secondId);
    this.#enregistrerPassage(fusion);
    this.#enregistrerPassage({ ...second, archive: true, version: second.version + 1 });
    ordre.splice(ordre.indexOf(secondId), 1);

    for (const e of duPremier) if (!e.obsolete) this.#deplacerEnonce(e, fusion, e.debut);
    for (const e of duSecond) {
      if (e.obsolete) e.passageId = fusion.id;
      else this.#deplacerEnonce(e, fusion, e.debut + decalage);
    }
    return copie(fusion);
  }

  /** Conserve l'identifiant, les énoncés et les verdicts. */
  deplacerPassage(id: string, chapitreId: string, position: number): Passage {
    const passage = this.#passageActif(id);
    const depart = this.#chapitre(passage.projetId, passage.chapitreId);
    const arrivee = this.#chapitre(passage.projetId, chapitreId);
    const maximum = arrivee.length - (depart === arrivee ? 1 : 0);
    if (!Number.isInteger(position) || position < 0 || position > maximum) {
      throw new ErreurMoteur("Position de passage invalide.");
    }
    depart.splice(depart.indexOf(id), 1);
    arrivee.splice(position, 0, id);
    passage.chapitreId = chapitreId;
    return copie(passage);
  }

  passagesDuChapitre(projetId: string, chapitreId: string): Passage[] {
    return this.#chapitre(projetId, chapitreId).map((id) => this.passage(id));
  }

  versionsDuPassage(id: string): Passage[] {
    this.#passage(id);
    return copie(this.#versionsPassages.get(id) ?? []);
  }

  // --- Références --------------------------------------------------------

  /** Une référence est « proposée » par défaut : elle ne sert à rien avant confirmation (R5). */
  ajouterReference(projetId: string, nouvelle: NouvelleReference): Reference {
    const reference = this.#mode(projetId).verifierReference({
      statut: "proposee",
      ...copie(nouvelle),
      id: crypto.randomUUID(),
      projetId,
      version: 1,
    });
    this.#enregistrerReference(reference);
    this.#invaliderSelon(reference);
    return copie(reference);
  }

  reference(id: string): Reference {
    return copie(this.#reference(id));
  }

  references(projetId: string): Reference[] {
    this.#projet(projetId);
    return copie([...this.#references.values()].filter((r) => r.projetId === projetId));
  }

  /** Crée une version, même à contenu égal : le contexte de la référence a pu changer. */
  modifierReference(
    id: string,
    changement: Partial<Pick<Reference, "contenu" | "faits">> = {},
  ): Reference {
    const actuelle = this.#reference(id);
    if (actuelle.statut === "retiree") throw new ErreurMoteur("Cette référence a été retirée.");
    return this.#changerReference({ ...actuelle, ...copie(changement) });
  }

  confirmerReference(id: string): Reference {
    const actuelle = this.#reference(id);
    if (actuelle.statut !== "proposee") {
      throw new ErreurMoteur("Seule une référence proposée peut être confirmée.");
    }
    return this.#changerReference({ ...actuelle, statut: "confirmee" });
  }

  /** Refuse une proposition ou retire une référence confirmée. */
  retirerReference(id: string): Reference {
    const actuelle = this.#reference(id);
    if (actuelle.statut === "retiree") return copie(actuelle);
    const retiree: Reference = { ...actuelle, statut: "retiree", version: actuelle.version + 1 };
    this.#enregistrerReference(retiree);
    this.#invaliderSelon(retiree);
    return copie(retiree);
  }

  versionsDeReference(id: string): Reference[] {
    this.#reference(id);
    return copie(this.#versionsReferences.get(id) ?? []);
  }

  // --- Énoncés -----------------------------------------------------------

  ajouterEnonce(
    passageId: string,
    texte: string,
    options: { faits?: Fait[]; controlable?: boolean; debut?: number } = {},
  ): Enonce {
    const passage = this.#passageActif(passageId);
    const debut = options.debut ?? positionUnique(passage.texte, texte);
    if (debut === null || !texte || !passage.texte.startsWith(texte, debut)) {
      throw new ErreurMoteur("L'énoncé doit figurer dans le passage, à une position non ambiguë.");
    }
    const enonce: Enonce = {
      id: crypto.randomUUID(),
      passageId,
      passageVersion: passage.version,
      debut,
      fin: debut + texte.length,
      texte,
      faits: copie(options.faits ?? []),
      controlable: options.controlable ?? true,
      obsolete: false,
    };
    this.#enonces.set(enonce.id, enonce);
    return copie(enonce);
  }

  enonce(id: string): Enonce {
    return copie(this.#enonce(id));
  }

  enonces(projetId: string): Enonce[] {
    this.#projet(projetId);
    return copie(
      [...this.#enonces.values()].filter((e) => this.#passage(e.passageId).projetId === projetId),
    );
  }

  /** À appeler quand un énoncé obsolète a été remplacé ou n'a plus lieu d'être. */
  supprimerEnonce(id: string): void {
    this.#enonce(id);
    this.#enonces.delete(id);
    this.#verdicts.delete(id);
  }

  // --- Contrôle ----------------------------------------------------------

  async controler(enonceId: string): Promise<Verdict> {
    // Copies figées : l'auteur peut modifier le livre pendant une comparaison asynchrone.
    const enonce = this.enonce(enonceId);
    if (enonce.obsolete) {
      throw new ErreurMoteur("L'énoncé ne figure plus dans le passage : il doit être extrait à nouveau.");
    }
    const passage = this.passage(enonce.passageId);
    const mode = this.#mode(passage.projetId);
    const candidates = enonce.controlable
      ? this.references(passage.projetId).filter(
          (r) => r.statut === "confirmee" && partageUnFait(enonce, r),
        )
      : [];

    const liens = new Map<string, Lien>();
    const parFait: ValeurVerdict[] = [];
    for (const fait of enonce.faits) {
      const relations: Lien["relation"][] = [];
      for (const reference of candidates) {
        for (const autre of reference.faits.filter((f) => memeObjet(fait, f))) {
          const resultat = await mode.comparer(fait, autre, passage);
          if (!resultat) continue;
          relations.push(resultat.relation);
          const lien = { id: crypto.randomUUID(), enonceId, referenceId: reference.id, ...resultat };
          liens.set(`${reference.id}|${resultat.relation}|${resultat.explication}`, lien);
        }
      }
      parFait.push(verdictDuFait(relations));
    }

    const verdict: Verdict = {
      id: crypto.randomUUID(),
      enonceId,
      valeur: enonce.controlable ? verdictGlobal(parFait) : "non_applicable",
      liens: [...liens.values()],
      passageVersion: passage.version,
      referenceVersions: Object.fromEntries(candidates.map((r) => [r.id, r.version])),
      aReexaminer: false,
    };
    const courant = this.#enonces.get(enonceId);
    if (!courant) throw new ErreurMoteur("L'énoncé a été supprimé pendant le contrôle.");
    verdict.aReexaminer = this.#estPerime(verdict, courant);
    this.#verdicts.set(enonceId, [...(this.#verdicts.get(enonceId) ?? []), verdict]);
    return copie(verdict);
  }

  verdict(enonceId: string): Verdict | undefined {
    this.#enonce(enonceId);
    return copie(this.#verdicts.get(enonceId)?.at(-1));
  }

  historiqueDesVerdicts(enonceId: string): Verdict[] {
    this.#enonce(enonceId);
    return copie(this.#verdicts.get(enonceId) ?? []);
  }

  decider(enonceId: string, decision: Decision): Verdict {
    this.#enonce(enonceId);
    const verdict = this.#verdicts.get(enonceId)?.at(-1);
    if (!verdict) throw new ErreurMoteur("L'énoncé n'a pas encore été contrôlé.");
    if (verdict.aReexaminer) throw new ErreurMoteur("Le verdict est périmé : relancer le contrôle.");
    if (decision.type === "ecart_accepte" && !decision.motif?.trim()) {
      throw new ErreurMoteur("Un écart accepté doit avoir un motif.");
    }
    if (decision.type === "valide" && ["contradictoire", "sans_reference"].includes(verdict.valeur)) {
      throw new ErreurMoteur("Sans référence compatible, seul un écart motivé peut être accepté.");
    }
    verdict.decision = copie(decision);
    return copie(verdict);
  }

  /** Énoncés qui attendent un contrôle, une nouvelle extraction ou une décision. */
  aTraiter(projetId: string): Enonce[] {
    this.#projet(projetId);
    return copie(
      [...this.#enonces.values()].filter((enonce) => {
        const passage = this.#passage(enonce.passageId);
        if (passage.projetId !== projetId || passage.archive) return false;
        const verdict = this.#verdicts.get(enonce.id)?.at(-1);
        if (enonce.obsolete || !verdict || verdict.aReexaminer) return true;
        return !verdict.decision && !["compatible", "non_applicable"].includes(verdict.valeur);
      }),
    );
  }

  // --- Interne -----------------------------------------------------------

  #projet(id: string): Projet {
    return trouver(this.#projets, id, "Projet");
  }
  #passage(id: string): Passage {
    return trouver(this.#passages, id, "Passage");
  }
  #passageActif(id: string): Passage {
    const passage = this.#passage(id);
    if (passage.archive) throw new ErreurMoteur("Ce passage est archivé.");
    return passage;
  }
  #reference(id: string): Reference {
    return trouver(this.#references, id, "Référence");
  }
  #enonce(id: string): Enonce {
    return trouver(this.#enonces, id, "Énoncé");
  }
  #mode(projetId: string): Mode {
    return this.#modes[this.#projet(projetId).type];
  }

  #chapitre(projetId: string, chapitreId: string): string[] {
    const identifiant = JSON.stringify([projetId, chapitreId]);
    let ordre = this.#ordre.get(identifiant);
    if (!ordre) this.#ordre.set(identifiant, (ordre = []));
    return ordre;
  }

  #enoncesDuPassage(passageId: string): Enonce[] {
    return [...this.#enonces.values()].filter((e) => e.passageId === passageId);
  }

  #enregistrerPassage(passage: Passage): void {
    this.#passages.set(passage.id, passage);
    const versions = this.#versionsPassages.get(passage.id) ?? [];
    this.#versionsPassages.set(passage.id, [...versions, copie(passage)]);
  }

  /** Enregistre une nouvelle version et y replace les énoncés. */
  #suivre(passage: Passage): void {
    this.#enregistrerPassage(passage);
    for (const enonce of this.#enoncesDuPassage(passage.id)) this.#replacer(enonce, passage);
  }

  #enregistrerReference(reference: Reference): void {
    this.#references.set(reference.id, reference);
    const versions = this.#versionsReferences.get(reference.id) ?? [];
    this.#versionsReferences.set(reference.id, [...versions, copie(reference)]);
  }

  #changerReference(reference: Reference): Reference {
    const suivante = this.#mode(reference.projetId).verifierReference({
      ...reference,
      version: reference.version + 1,
    });
    this.#enregistrerReference(suivante);
    this.#invaliderSelon(suivante);
    return copie(suivante);
  }

  /** Après modification du texte, retrouve l'énoncé s'il y figure encore sans ambiguïté. */
  #replacer(enonce: Enonce, passage: Passage): void {
    if (enonce.obsolete) return;
    const debut = positionUnique(passage.texte, enonce.texte);
    if (debut === null) this.#rendreObsolete(enonce);
    else this.#deplacerEnonce(enonce, passage, debut);
  }

  #deplacerEnonce(enonce: Enonce, passage: Passage, debut: number): void {
    enonce.passageId = passage.id;
    enonce.passageVersion = passage.version;
    enonce.debut = debut;
    enonce.fin = debut + enonce.texte.length;
    this.#perimer(enonce.id);
  }

  #rendreObsolete(enonce: Enonce): void {
    enonce.obsolete = true;
    this.#perimer(enonce.id);
  }

  #perimer(enonceId: string): void {
    const verdict = this.#verdicts.get(enonceId)?.at(-1);
    if (verdict) verdict.aReexaminer = true;
  }

  #invaliderSelon(reference: Reference): void {
    for (const enonce of this.#enonces.values()) {
      if (this.#passage(enonce.passageId).projetId !== reference.projetId) continue;
      const verdict = this.#verdicts.get(enonce.id)?.at(-1);
      if (verdict && this.#estPerime(verdict, enonce)) verdict.aReexaminer = true;
    }
  }

  /** Un verdict est périmé si le passage, ou l'ensemble des références utiles, a changé. */
  #estPerime(verdict: Verdict, enonce: Enonce): boolean {
    const passage = this.#passage(enonce.passageId);
    if (enonce.obsolete || passage.version !== verdict.passageVersion) return true;
    if (!enonce.controlable) return false;
    const utiles = [...this.#references.values()].filter(
      (r) =>
        r.projetId === passage.projetId && r.statut === "confirmee" && partageUnFait(enonce, r),
    );
    return (
      utiles.length !== Object.keys(verdict.referenceVersions).length ||
      utiles.some((r) => verdict.referenceVersions[r.id] !== r.version)
    );
  }
}

function trouver<T>(objets: Map<string, T>, id: string, nom: string): T {
  const objet = objets.get(id);
  if (!objet) throw new ErreurMoteur(`${nom} introuvable : ${id}`);
  return objet;
}

function positionUnique(texte: string, recherche: string): number | null {
  const debut = texte.indexOf(recherche);
  return debut === -1 || texte.indexOf(recherche, debut + 1) !== -1 ? null : debut;
}

function memeObjet(a: Fait, b: Fait): boolean {
  return cle(a.sujet) === cle(b.sujet) && cle(a.attribut) === cle(b.attribut);
}

function partageUnFait(enonce: Enonce, reference: Reference): boolean {
  return enonce.faits.some((a) => reference.faits.some((b) => memeObjet(a, b)));
}

/** Une contradiction n'est jamais masquée par une autre référence favorable (R4). */
function verdictDuFait(relations: Lien["relation"][]): ValeurVerdict {
  if (relations.includes("contredit")) return "contradictoire";
  if (relations.includes("soutient")) return "compatible";
  return relations.length ? "incertain" : "sans_reference";
}

/** Un énoncé n'est compatible que si chacun de ses faits l'est. */
function verdictGlobal(faits: ValeurVerdict[]): ValeurVerdict {
  if (faits.includes("contradictoire")) return "contradictoire";
  if (faits.every((v) => v === "sans_reference")) return "sans_reference";
  return faits.every((v) => v === "compatible") ? "compatible" : "incertain";
}
