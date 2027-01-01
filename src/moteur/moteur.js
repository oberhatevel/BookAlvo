/** @import { Decision, Enonce, EtatLivre, Fait, Forme, Lien, Mode, NouvelleReference, Passage, Projet, Reference, TypeProjet, ValeurVerdict, Verdict } from "./types.d.ts" */
import { ErreurMoteur } from "./erreur.js";
import { cle } from "./texte.js";

/** @template T @param {T} valeur @returns {T} */
const copie = (valeur) => structuredClone(valeur);

/**
 * Moteur de cohérence commun aux deux modes. État en mémoire pour l'instant.
 * Les objets renvoyés sont des copies : l'état ne change que par les méthodes.
 */
export class Moteur {
  /** @type {Record<TypeProjet, Mode>} */
  #modes;
  /** @type {Map<string, Projet>} */
  #projets = new Map();
  /** @type {Map<string, Passage>} */
  #passages = new Map();
  /**
   * Ordre des passages, par projet et chapitre.
   * @type {Map<string, string[]>}
   */
  #ordre = new Map();
  /** @type {Map<string, Reference>} */
  #references = new Map();
  /** @type {Map<string, Enonce>} */
  #enonces = new Map();
  /**
   * Tous les verdicts d'un énoncé ; le dernier est le verdict courant.
   * @type {Map<string, Verdict[]>}
   */
  #verdicts = new Map();
  /** @type {Map<string, Passage[]>} */
  #versionsPassages = new Map();
  /** @type {Map<string, Reference[]>} */
  #versionsReferences = new Map();

  /** @param {Record<TypeProjet, Mode>} modes */
  constructor(modes) {
    this.#modes = modes;
  }

  // --- Projets -----------------------------------------------------------

  /**
   * @param {TypeProjet} type
   * @param {string} titre
   * @returns {Projet}
   */
  creerProjet(type, titre) {
    const projet = { id: crypto.randomUUID(), type, titre };
    this.#projets.set(projet.id, projet);
    return copie(projet);
  }

  /**
   * Reprend un livre déjà enregistré, sans refaire les contrôles.
   * @param {Projet} projet
   * @param {EtatLivre} etat
   */
  charger(projet, etat) {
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

  /**
   * @param {string} projetId
   * @returns {EtatLivre}
   */
  etat(projetId) {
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

  /**
   * @param {string} projetId
   * @param {string} chapitreId
   * @param {string} texte
   * @param {{ moment?: number }} [options]
   * @returns {Passage}
   */
  ajouterPassage(projetId, chapitreId, texte, options = {}) {
    this.#projet(projetId);
    /** @type {Passage} */
    const passage = {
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

  /**
   * @param {string} id
   * @returns {Passage}
   */
  passage(id) {
    return copie(this.#passage(id));
  }

  /**
   * `moment: null` efface le moment du récit.
   * @param {string} id
   * @param {{ texte?: string; moment?: number | null }} changement
   * @returns {Passage}
   */
  modifierPassage(id, changement) {
    const actuel = this.#passageActif(id);
    /** @type {Passage} */
    const suivant = { ...actuel, texte: changement.texte ?? actuel.texte };
    if (changement.moment === null) delete suivant.moment;
    else if (changement.moment !== undefined) suivant.moment = changement.moment;

    if (suivant.texte === actuel.texte && suivant.moment === actuel.moment) return copie(actuel);
    suivant.version++;
    this.#suivre(suivant);
    return copie(suivant);
  }

  /**
   * @param {string} id
   * @returns {Passage | undefined}
   */
  trouverPassage(id) {
    return copie(this.#passages.get(id));
  }

  /**
   * Change la présentation sans créer de version.
   * @param {string} id
   * @param {Forme | undefined} forme
   */
  mettreEnForme(id, forme) {
    const passage = this.#passageActif(id);
    if (forme) passage.forme = copie(forme);
    else delete passage.forme;
  }

  /**
   * Retire un passage du chapitre. Il reste récupérable.
   * @param {string} id
   */
  archiverPassage(id) {
    const passage = this.#passageActif(id);
    const ordre = this.#chapitre(passage.projetId, passage.chapitreId);
    ordre.splice(ordre.indexOf(id), 1);
    this.#suivre({ ...passage, archive: true, version: passage.version + 1 });
  }

  /**
   * Rattache à un autre chapitre les passages archivés d'un chapitre, sans toucher à leur texte ni à leur version :
   * le premier chapitre peut alors être supprimé, et ses passages restent récupérables.
   * @param {string} projetId
   * @param {string} de
   * @param {string} vers
   * @returns {number} le nombre de passages rattachés
   */
  transfererArchives(projetId, de, vers) {
    const concernes = [...this.#passages.values()].filter((p) => p.projetId === projetId && p.chapitreId === de);
    if (concernes.some((p) => !p.archive)) throw new ErreurMoteur("Ce chapitre contient encore du texte.");
    for (const passage of concernes) this.#passages.set(passage.id, { ...passage, chapitreId: vers });
    return concernes.length;
  }

  /**
   * @param {string} id
   * @param {string} chapitreId
   * @param {number} position
   * @returns {Passage}
   */
  restaurerPassage(id, chapitreId, position) {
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

  /**
   * La première partie garde l'identifiant, la seconde en reçoit un nouveau.
   * @param {string} id
   * @param {number} coupure
   * @returns {[Passage, Passage]}
   */
  diviserPassage(id, coupure) {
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

  /**
   * Fusionne deux passages voisins. Le second est archivé.
   * @param {string} premierId
   * @param {string} secondId
   * @param {string} [separateur]
   * @returns {Passage}
   */
  fusionnerPassages(premierId, secondId, separateur = " ") {
    const premier = this.#passageActif(premierId);
    const second = this.#passageActif(secondId);
    const ordre = this.#chapitre(premier.projetId, premier.chapitreId);
    if (premierId === secondId || ordre[ordre.indexOf(premierId) + 1] !== secondId) {
      throw new ErreurMoteur("Seuls deux passages qui se suivent peuvent être fusionnés.");
    }
    const decalage = premier.texte.length + separateur.length;
    /** @type {Passage} */
    const fusion = {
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

  /**
   * Conserve l'identifiant, les énoncés et les verdicts.
   * @param {string} id
   * @param {string} chapitreId
   * @param {number} position
   * @returns {Passage}
   */
  deplacerPassage(id, chapitreId, position) {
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

  /**
   * @param {string} projetId
   * @param {string} chapitreId
   * @returns {Passage[]}
   */
  passagesDuChapitre(projetId, chapitreId) {
    return this.#chapitre(projetId, chapitreId).map((id) => this.passage(id));
  }

  /**
   * @param {string} id
   * @returns {Passage[]}
   */
  versionsDuPassage(id) {
    this.#passage(id);
    return copie(this.#versionsPassages.get(id) ?? []);
  }

  // --- Références --------------------------------------------------------

  /**
   * Une référence est « proposée » par défaut : elle ne sert à rien avant confirmation (R5).
   * @param {string} projetId
   * @param {NouvelleReference} nouvelle
   * @returns {Reference}
   */
  ajouterReference(projetId, nouvelle) {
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

  /**
   * @param {string} id
   * @returns {Reference}
   */
  reference(id) {
    return copie(this.#reference(id));
  }

  /**
   * @param {string} projetId
   * @returns {Reference[]}
   */
  references(projetId) {
    this.#projet(projetId);
    return copie([...this.#references.values()].filter((r) => r.projetId === projetId));
  }

  /**
   * Crée une version, même à contenu égal : le contexte de la référence a pu changer.
   * @param {string} id
   * @param {Partial<Pick<Reference, "contenu" | "faits">>} [changement]
   * @returns {Reference}
   */
  modifierReference(id, changement = {}) {
    const actuelle = this.#reference(id);
    if (actuelle.statut === "retiree") throw new ErreurMoteur("Cette référence a été retirée.");
    return this.#changerReference({ ...actuelle, ...copie(changement) });
  }

  /**
   * @param {string} id
   * @returns {Reference}
   */
  confirmerReference(id) {
    const actuelle = this.#reference(id);
    if (actuelle.statut !== "proposee") {
      throw new ErreurMoteur("Seule une référence proposée peut être confirmée.");
    }
    return this.#changerReference({ ...actuelle, statut: "confirmee" });
  }

  /**
   * Refuse une proposition ou retire une référence confirmée.
   * @param {string} id
   * @returns {Reference}
   */
  retirerReference(id) {
    const actuelle = this.#reference(id);
    if (actuelle.statut === "retiree") return copie(actuelle);
    /** @type {Reference} */
    const retiree = { ...actuelle, statut: "retiree", version: actuelle.version + 1 };
    this.#enregistrerReference(retiree);
    this.#invaliderSelon(retiree);
    return copie(retiree);
  }

  /**
   * @param {string} id
   * @returns {Reference[]}
   */
  versionsDeReference(id) {
    this.#reference(id);
    return copie(this.#versionsReferences.get(id) ?? []);
  }

  // --- Énoncés -----------------------------------------------------------

  /**
   * @param {string} passageId
   * @param {string} texte
   * @param {{ faits?: Fait[]; controlable?: boolean; debut?: number }} [options]
   * @returns {Enonce}
   */
  ajouterEnonce(passageId, texte, options = {}) {
    const passage = this.#passageActif(passageId);
    const debut = options.debut ?? positionUnique(passage.texte, texte);
    if (debut === null || !texte || !passage.texte.startsWith(texte, debut)) {
      throw new ErreurMoteur("L'énoncé doit figurer dans le passage, à une position non ambiguë.");
    }
    /** @type {Enonce} */
    const enonce = {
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

  /**
   * @param {string} id
   * @returns {Enonce}
   */
  enonce(id) {
    return copie(this.#enonce(id));
  }

  /**
   * @param {string} projetId
   * @returns {Enonce[]}
   */
  enonces(projetId) {
    this.#projet(projetId);
    return copie(
      [...this.#enonces.values()].filter((e) => this.#passage(e.passageId).projetId === projetId),
    );
  }

  /**
   * À appeler quand un énoncé obsolète a été remplacé ou n'a plus lieu d'être.
   * @param {string} id
   */
  supprimerEnonce(id) {
    this.#enonce(id);
    this.#enonces.delete(id);
    this.#verdicts.delete(id);
  }

  // --- Contrôle ----------------------------------------------------------

  /**
   * @param {string} enonceId
   * @returns {Promise<Verdict>}
   */
  async controler(enonceId) {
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

    /** @type {Map<string, Lien>} */
    const liens = new Map();
    /** @type {ValeurVerdict[]} */
    const parFait = [];
    for (const fait of enonce.faits) {
      /** @type {Lien["relation"][]} */
      const relations = [];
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

    /** @type {Verdict} */
    const verdict = {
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

  /**
   * @param {string} enonceId
   * @returns {Verdict | undefined}
   */
  verdict(enonceId) {
    this.#enonce(enonceId);
    return copie(this.#verdicts.get(enonceId)?.at(-1));
  }

  /**
   * @param {string} enonceId
   * @returns {Verdict[]}
   */
  historiqueDesVerdicts(enonceId) {
    this.#enonce(enonceId);
    return copie(this.#verdicts.get(enonceId) ?? []);
  }

  /**
   * @param {string} enonceId
   * @param {Decision} decision
   * @returns {Verdict}
   */
  decider(enonceId, decision) {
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

  /**
   * Énoncés qui attendent un contrôle, une nouvelle extraction ou une décision.
   * @param {string} projetId
   * @returns {Enonce[]}
   */
  aTraiter(projetId) {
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

  /**
   * @param {string} id
   * @returns {Projet}
   */
  #projet(id) {
    return trouver(this.#projets, id, "Projet");
  }
  /**
   * @param {string} id
   * @returns {Passage}
   */
  #passage(id) {
    return trouver(this.#passages, id, "Passage");
  }
  /**
   * @param {string} id
   * @returns {Passage}
   */
  #passageActif(id) {
    const passage = this.#passage(id);
    if (passage.archive) throw new ErreurMoteur("Ce passage est archivé.");
    return passage;
  }
  /**
   * @param {string} id
   * @returns {Reference}
   */
  #reference(id) {
    return trouver(this.#references, id, "Référence");
  }
  /**
   * @param {string} id
   * @returns {Enonce}
   */
  #enonce(id) {
    return trouver(this.#enonces, id, "Énoncé");
  }
  /**
   * @param {string} projetId
   * @returns {Mode}
   */
  #mode(projetId) {
    return this.#modes[this.#projet(projetId).type];
  }

  /**
   * @param {string} projetId
   * @param {string} chapitreId
   * @returns {string[]}
   */
  #chapitre(projetId, chapitreId) {
    const identifiant = JSON.stringify([projetId, chapitreId]);
    let ordre = this.#ordre.get(identifiant);
    if (!ordre) this.#ordre.set(identifiant, (ordre = []));
    return ordre;
  }

  /**
   * @param {string} passageId
   * @returns {Enonce[]}
   */
  #enoncesDuPassage(passageId) {
    return [...this.#enonces.values()].filter((e) => e.passageId === passageId);
  }

  /** @param {Passage} passage */
  #enregistrerPassage(passage) {
    this.#passages.set(passage.id, passage);
    const versions = this.#versionsPassages.get(passage.id) ?? [];
    this.#versionsPassages.set(passage.id, [...versions, copie(passage)]);
  }

  /**
   * Enregistre une nouvelle version et y replace les énoncés.
   * @param {Passage} passage
   */
  #suivre(passage) {
    this.#enregistrerPassage(passage);
    for (const enonce of this.#enoncesDuPassage(passage.id)) this.#replacer(enonce, passage);
  }

  /** @param {Reference} reference */
  #enregistrerReference(reference) {
    this.#references.set(reference.id, reference);
    const versions = this.#versionsReferences.get(reference.id) ?? [];
    this.#versionsReferences.set(reference.id, [...versions, copie(reference)]);
  }

  /**
   * @param {Reference} reference
   * @returns {Reference}
   */
  #changerReference(reference) {
    const suivante = this.#mode(reference.projetId).verifierReference({
      ...reference,
      version: reference.version + 1,
    });
    this.#enregistrerReference(suivante);
    this.#invaliderSelon(suivante);
    return copie(suivante);
  }

  /**
   * Après modification du texte, retrouve l'énoncé s'il y figure encore sans ambiguïté.
   * @param {Enonce} enonce
   * @param {Passage} passage
   */
  #replacer(enonce, passage) {
    if (enonce.obsolete) return;
    const debut = positionUnique(passage.texte, enonce.texte);
    if (debut === null) this.#rendreObsolete(enonce);
    else this.#deplacerEnonce(enonce, passage, debut);
  }

  /**
   * @param {Enonce} enonce
   * @param {Passage} passage
   * @param {number} debut
   */
  #deplacerEnonce(enonce, passage, debut) {
    enonce.passageId = passage.id;
    enonce.passageVersion = passage.version;
    enonce.debut = debut;
    enonce.fin = debut + enonce.texte.length;
    this.#perimer(enonce.id);
  }

  /** @param {Enonce} enonce */
  #rendreObsolete(enonce) {
    enonce.obsolete = true;
    this.#perimer(enonce.id);
  }

  /** @param {string} enonceId */
  #perimer(enonceId) {
    const verdict = this.#verdicts.get(enonceId)?.at(-1);
    if (verdict) verdict.aReexaminer = true;
  }

  /** @param {Reference} reference */
  #invaliderSelon(reference) {
    for (const enonce of this.#enonces.values()) {
      if (this.#passage(enonce.passageId).projetId !== reference.projetId) continue;
      const verdict = this.#verdicts.get(enonce.id)?.at(-1);
      if (verdict && this.#estPerime(verdict, enonce)) verdict.aReexaminer = true;
    }
  }

  /**
   * Un verdict est périmé si le passage, ou l'ensemble des références utiles, a changé.
   * @param {Verdict} verdict
   * @param {Enonce} enonce
   * @returns {boolean}
   */
  #estPerime(verdict, enonce) {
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

/**
 * @template T
 * @param {Map<string, T>} objets
 * @param {string} id
 * @param {string} nom
 * @returns {T}
 */
function trouver(objets, id, nom) {
  const objet = objets.get(id);
  if (!objet) throw new ErreurMoteur(`${nom} introuvable : ${id}`);
  return objet;
}

/**
 * @param {string} texte
 * @param {string} recherche
 * @returns {number | null}
 */
function positionUnique(texte, recherche) {
  const debut = texte.indexOf(recherche);
  return debut === -1 || texte.indexOf(recherche, debut + 1) !== -1 ? null : debut;
}

/**
 * @param {Fait} a
 * @param {Fait} b
 * @returns {boolean}
 */
function memeObjet(a, b) {
  return cle(a.sujet) === cle(b.sujet) && cle(a.attribut) === cle(b.attribut);
}

/**
 * @param {Enonce} enonce
 * @param {Reference} reference
 * @returns {boolean}
 */
function partageUnFait(enonce, reference) {
  return enonce.faits.some((a) => reference.faits.some((b) => memeObjet(a, b)));
}

/**
 * Une contradiction n'est jamais masquée par une autre référence favorable (R4).
 * @param {Lien["relation"][]} relations
 * @returns {ValeurVerdict}
 */
function verdictDuFait(relations) {
  if (relations.includes("contredit")) return "contradictoire";
  if (relations.includes("soutient")) return "compatible";
  return relations.length ? "incertain" : "sans_reference";
}

/**
 * Un énoncé n'est compatible que si chacun de ses faits l'est.
 * @param {ValeurVerdict[]} faits
 * @returns {ValeurVerdict}
 */
function verdictGlobal(faits) {
  if (faits.includes("contradictoire")) return "contradictoire";
  if (faits.every((v) => v === "sans_reference")) return "sans_reference";
  return faits.every((v) => v === "compatible") ? "compatible" : "incertain";
}
