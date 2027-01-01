// Ce que l'IA propose. Rien n'entre dans le livre sans un geste de l'auteur.
/** @import { Fait } from "../../src/index.js" */
/** @import { Enfant, Ton } from "../noyau/dom.js" */
/** @import { Generation, Resultats } from "../types.d.ts" */
/** @import { Livre } from "../livre/livre.js" */
import { nomChapitre } from "../livre/parties.js";
import { rapportChangement } from "./changement.js";
import { trouverCitation } from "../../src/index.js";
import { decrireFait } from "../livre/etat.js";
import { couvertureComposee } from "../livre/exporter.js";
import { dire, h, pluriel, remplir, signaler, statut, zone } from "../noyau/dom.js";
import { lien } from "../noyau/routeur.js";
import { lancerIa, nature } from "./assistance.js";
import { ajouterASection, garderPlan } from "./plan-detaille.js";
import { garderMesures } from "./intensite.js";
import { decrireReglage, ouvrirRoue } from "./roue.js";

/** @param {Livre} livre @param {Generation} g @param {() => void} fermer @returns {Enfant} */
export function resultatIa(livre, g, fermer) {
  /** @template {keyof Resultats} T @param {T} _forme @returns {Resultats[T][]} */
  const lire = (_forme) => g.etapes.filter((e) => e.statut === "reussie" && e.resultat).map((e) => /** @type {any} */ (e.resultat));
  const reussies = g.etapes.filter((e) => e.statut === "reussie");
  const ecartes = reussies.reduce((n, e) => n + Number(e.resultat?.["ecartes"] ?? 0), 0);
  if (!reussies.length) return h("p", null, "Cette demande n'a produit aucun résultat.");

  const contenu = () => {
    switch (g.type) {
      case "plan": return plan(livre, lire("plan").flatMap((r) => r.chapitres), fermer);
      case "roue": return roue(livre, g, lire("roue")[0], fermer);
      case "couverture": return couverture(livre, g, lire("couverture")[0], fermer);
      case "titres": return titres(livre, lire("titres")[0], fermer);
      case "interactions": return interactions(livre, g, fermer);
      case "sections": return sections(livre, g, lire("sections").flatMap((r) => r.sections), fermer);
      case "faits": return faits(livre, lire("faits").flatMap((r) => r.enonces), fermer);
      case "citations": return citations(livre, lire("citations"), fermer);
      case "bible": return bible(livre, lire("bible").flatMap((r) => r.elements), fermer);
      case "intensite": return intensite(livre, g, lire("intensite").flatMap((r) => r.paragraphes), fermer);
      case "resume": return resume(livre, g, lire("resume")[0]?.resume ?? "", fermer);
      case "verification": return avis(livre, lire("verification")[0]);
      case "coherence": return ecarts(livre, lire("coherence").flatMap((r) => r.ecarts), fermer);
      case "correction": case "reformulation": return reecritures(livre, lire("paragraphes").flatMap((r) => r.paragraphes), fermer);
      case "extrait": case "chapitre": return redaction(livre, g, lire("redaction"), fermer);
      case "revision": return revisions(livre, g, fermer);
      case "changement": return rapportChangement(livre, g, fermer);
    }
  };
  return [
    nature(g, g.type === "changement" ? "L'IA peut se tromper. Ces modifications ont été appliquées à votre demande : chacune peut être annulée ci-dessous." : "L'IA peut se tromper. Rien ne change dans votre livre sans votre accord."),
    reussies.length < g.etapes.length && h("p", { class: "attention" }, `${pluriel(reussies.length, "étape a abouti", "étapes ont abouti")} sur ${g.etapes.length}. Le résultat est incomplet.`),
    ecartes > 0 && h("p", { class: "note" }, `${pluriel(ecartes, "élément écarté", "éléments écartés")} : citation introuvable ou référence inconnue.`),
    contenu(),
  ];
}

/**
 * Liste à cocher. Rien n'est coché d'avance.
 * @template T
 * @param {{ elements: T[], rendu: (e: T) => Enfant, libelle: string, vide: string, valider: (choisis: T[]) => void | Promise<void> }} o
 */
function choix({ elements, rendu, libelle, vide, valider }) {
  if (!elements.length) return h("p", null, vide);
  /** @type {Set<number>} */
  let choisis = new Set();
  const bloc = h("div", { style: "display: contents" });
  const actualiser = zone(bloc, () => {
    const tous = choisis.size === elements.length;
    return [
      h("button", { class: "lien", onclick: () => { choisis = new Set(tous ? [] : elements.keys()); actualiser(); } }, tous ? "Tout décocher" : "Tout cocher"),
      h("ul", { class: "cases" }, elements.map((e, i) =>
        h("li", null, h("label", null,
          h("input", { type: "checkbox", checked: choisis.has(i), onchange: () => { if (!choisis.delete(i)) choisis.add(i); actualiser(); } }),
          h("span", null, rendu(e)))))),
      h("div", { class: "actions" },
        h("button", { disabled: !choisis.size, onclick: () => void Promise.resolve().then(() => valider(elements.filter((_, i) => choisis.has(i)))).catch(signaler) },
          libelle, choisis.size > 0 && ` (${choisis.size})`)),
    ];
  });
  return bloc;
}

const descriptions = (/** @type {Fait[]} */ liste) => liste.map((f) => h("small", null, decrireFait(f)));
const chiffres = (/** @type {string[]} */ valeurs) => valeurs.length > 0
  && h("p", { class: "attention" }, `Chiffres sans origine connue : ${valeurs.join(", ")}. Vérifiez-les ou retirez-les.`);

/** @param {Livre} livre @param {string} id @param {() => void} fermer */
function lienPassage(livre, id, fermer) {
  const p = livre.moteur.trouverPassage(id);
  if (!p || p.archive) return null;
  const a = lien(`/livre/${livre.id}/ecrire/${p.chapitreId}#${id}`, { class: "lien" }, "Voir le passage");
  a.addEventListener("click", fermer);
  return a;
}

/** @param {Livre} livre @param {Resultats["plan"]["chapitres"]} chapitres @param {() => void} fermer */
const plan = (livre, chapitres, fermer) => choix({
  elements: chapitres, vide: "Aucun chapitre proposé.", libelle: "Ajouter les chapitres choisis",
  rendu: (c) => [h("strong", null, c.titre), c.objectif],
  valider: (l) => {
    for (const c of l) livre.ajouterChapitre(c.titre, c.objectif);
    dire(`${pluriel(l.length, "chapitre ajouté", "chapitres ajoutés")}.`);
    fermer();
  },
});

/** @param {Livre} livre @param {Resultats["faits"]["enonces"]} enonces @param {() => void} fermer */
function faits(livre, enonces, fermer) {
  const connus = new Set(livre.moteur.enonces(livre.id).filter((e) => !e.obsolete).map((e) => `${e.passageId}|${e.texte}`));
  return choix({
    elements: enonces.filter((e) => e.controlable && !connus.has(`${e.passageId}|${e.texte}`)),
    vide: "Aucune nouvelle affirmation vérifiable.", libelle: "Vérifier les affirmations choisies",
    rendu: (e) => [h("strong", { class: "citation" }, e.texte), descriptions(e.faits)],
    valider: async (l) => {
      livre.vider();
      let ecartes = 0;
      const ajoutes = l.flatMap((e) => {
        // Le texte a pu changer depuis l'analyse, ou la phrase figurer deux fois.
        try {
          return [livre.moteur.ajouterEnonce(e.passageId, e.texte, { controlable: true, faits: e.faits })];
        } catch {
          ecartes++;
          return [];
        }
      });
      await livre.controler(ajoutes);
      dire(`${pluriel(ajoutes.length, "affirmation ajoutée", "affirmations ajoutées")}.${ecartes ? ` ${pluriel(ecartes, "autre ne correspond", "autres ne correspondent")} plus au texte.` : ""}`);
      fermer();
    },
  });
}

/** @param {Livre} livre @param {Resultats["citations"][]} lots @param {() => void} fermer */
function citations(livre, lots, fermer) {
  const connues = new Set(livre.moteur.references(livre.id).filter((r) => r.statut !== "retiree").map((r) => `${r.sourceId}|${r.contenu}`));
  // Le moteur refait la recherche : le navigateur ne fait pas confiance au seul serveur.
  const elements = lots.flatMap((l) => {
    const source = livre.sources.find((s) => s.id === l.sourceId);
    if (!source || source.statut === "retiree") return [];
    return l.citations.filter((c) => !connues.has(`${source.id}|${c.extrait}`) && trouverCitation(source.texte, c.extrait).length > 0).map((c) => ({ ...c, source }));
  });
  return choix({
    elements, vide: "Aucune nouvelle preuve trouvée.", libelle: "Enregistrer les preuves choisies",
    rendu: (c) => [statut("bon", "Citation retrouvée"), h("strong", { class: "citation" }, `« ${c.extrait} »`), h("small", null, c.source.nom), descriptions(c.faits)],
    valider: (l) => {
      for (const c of l) livre.moteur.ajouterReference(livre.id, { type: "extrait", contenu: c.extrait, sourceId: c.source.id, faits: c.faits, statut: "confirmee" });
      livre.change();
      dire(`${pluriel(l.length, "preuve enregistrée", "preuves enregistrées")}.`);
      fermer();
    },
  });
}

/** @param {Livre} livre @param {Generation} g @param {Resultats["roue"] | undefined} r @param {() => void} fermer */
function roue(livre, g, r, fermer) {
  if (!r) return null;
  const e = g.etapes[0]?.entree ?? {};
  const reglage = { x: e.x ?? 0, y: e.y ?? 0, idee: e.idee ?? "", avant: e.avant !== false, apres: e.apres !== false };
  const cible = { passageId: r.passageId, debut: r.debut, fin: r.fin, texte: r.avant };
  const element = h("div", { class: "roue-alvo" });
  const rendre = (applique = false) => {
    const p = livre.moteur.trouverPassage(r.passageId);
    const intact = !!p && !p.archive && p.texte.slice(r.debut, r.fin) === r.avant;
    remplir(element,
      h("p", { class: "note" }, decrireReglage(reglage), reglage.idee && ` Idée ajoutée : « ${reglage.idee} ».`),
      h("div", null, h("small", null, "Texte original"), h("p", { class: "citation" }, r.avant)),
      h("div", null, h("small", null, "Proposition"), h("p", { class: "citation proposition-roue" }, r.texte)),
      h("p", { class: "note" }, r.explication),
      chiffres(r.chiffresAjoutes),
      applique ? statut("bon", "Sélection remplacée. La version précédente reste dans l'historique.")
        : !intact ? h("p", { class: "attention" }, "Ce passage a changé depuis la demande. La proposition ne peut plus s'appliquer.")
        : h("div", { class: "actions" },
            h("button", {
              onclick: () => {
                livre.vider();
                // Sans éditeur ouvert sur ce chapitre, le paragraphe est réécrit en entier.
                if (!livre.remplacer?.(r.passageId, r.debut, r.fin, r.avant, r.texte)) {
                  const texte = livre.moteur.passage(r.passageId).texte;
                  livre.reecrire(r.passageId, texte.slice(0, r.debut) + r.texte + texte.slice(r.fin));
                }
                livre.vider();
                rendre(true);
              },
            }, "Remplacer la sélection"),
            h("button", { class: "discret", onclick: () => { fermer(); lancerIa(livre, { type: "roue", etapes: [{ passageIds: [r.passageId], debut: r.debut, fin: r.fin, ...reglage }] }); } }, "Autre proposition"),
            h("button", { class: "discret", onclick: () => { fermer(); ouvrirRoue(livre, cible, reglage); } }, "Changer le réglage"),
          ),
    );
  };
  rendre();
  return element;
}

/** @param {Livre} livre @param {Generation} g @param {Resultats["sections"]["sections"]} proposees @param {() => void} fermer */
function sections(livre, g, proposees, fermer) {
  const id = g.etapes[0]?.entree.chapitreId;
  if (!proposees.length) return h("p", null, "Aucune section proposée.");
  return [
    h("ol", { class: "fiches" }, proposees.map((s) => h("li", null,
      h("strong", null, s.titre),
      h("ul", null, s.options.map((o) => h("li", null, h("em", null, o.titre), " : ", o.resume)))))),
    h("div", { class: "actions" },
      id && livre.chapitres.some((c) => c.id === id) && h("button", {
        onclick: () => void garderPlan(livre, id, proposees).then(() => {
          dire("Plan détaillé gardé. Choisissez une option par section dans l'onglet « Rédiger ».");
          fermer();
        }, signaler),
      }, "Garder ce plan détaillé")),
  ];
}

/** @param {Livre} livre @param {Resultats["bible"]["elements"]} elements @param {() => void} fermer */
function bible(livre, elements, fermer) {
  const connus = new Set(livre.moteur.references(livre.id).filter((r) => r.statut !== "retiree").map((r) => r.contenu));
  return choix({
    elements: elements.filter((e) => !connus.has(e.contenu)), vide: "Aucun nouvel élément.", libelle: "Ajouter aux propositions de la bible",
    rendu: (e) => [h("strong", null, e.contenu), h("small", null, `Dans votre texte : « ${e.preuve} »`), descriptions(e.faits)],
    valider: (l) => {
      for (const { type, contenu, faits: f } of l) livre.moteur.ajouterReference(livre.id, { type, contenu, faits: f, statut: "proposee" });
      livre.change();
      dire("Propositions ajoutées. Confirmez-les dans la bible pour qu'elles servent aux contrôles.");
      fermer();
    },
  });
}

/** @param {Livre} livre @param {Generation} g @param {string} texte @param {() => void} fermer */
function resume(livre, g, texte, fermer) {
  const id = g.etapes[0]?.entree.chapitreId;
  return [
    h("p", null, texte),
    h("div", { class: "actions" },
      id && livre.chapitres.some((c) => c.id === id) && h("button", { onclick: () => { livre.modifierChapitre(id, { resume: texte }); dire("Résumé enregistré avec le chapitre."); fermer(); } }, "Enregistrer ce résumé"),
      h("button", { class: "discret", onclick: fermer }, "Ignorer"),
    ),
  ];
}

/** Relevé des interactions, chapitre par chapitre : gardé d'un bloc, à la place du relevé précédent de ces chapitres. @param {Livre} livre @param {Generation} g @param {() => void} fermer */
function interactions(livre, g, fermer) {
  const nom = (/** @type {string} */ id) => {
    const p = livre.projet.personnages.find((x) => x.id === id);
    return p ? [p.prenom, p.nom].filter(Boolean).join(" ") : "Personnage retiré";
  };
  const releves = g.etapes.flatMap((e) => (e.statut === "reussie" && e.resultat && typeof e.entree.chapitreId === "string"
    ? [{ chapitreId: e.entree.chapitreId, releve: /** @type {Resultats["interactions"]} */ (/** @type {unknown} */ (e.resultat)) }] : []));
  const echanges = releves.reduce((n, r) => n + r.releve.echanges.length, 0);
  return [
    h("p", null, `${pluriel(echanges, "interaction relevée", "interactions relevées")} dans ${pluriel(releves.length, "chapitre")}.`),
    h("ul", { class: "fiches" }, releves.filter((r) => r.releve.relations.length > 0).map(({ chapitreId, releve }) => {
      const chapitre = livre.chapitres.find((c) => c.id === chapitreId);
      return h("li", null,
        h("h3", null, chapitre ? `${nomChapitre(livre.chapitres, chapitre)} « ${chapitre.titre} »` : "Chapitre retiré"),
        releve.relations.map((r) => h("p", null, h("strong", null, `${nom(r.a)} ↔ ${nom(r.b)} : `), r.resume)));
    })),
    h("p", { class: "note" }, "L'IA peut se tromper sur qui parle à qui. Le relevé remplace celui de ces chapitres dans la bible ; il ne change rien à votre texte."),
    h("div", { class: "actions" },
      h("button", {
        disabled: releves.length === 0,
        onclick: () => {
          const analyseLe = new Date().toISOString();
          const garde = Object.fromEntries(releves.filter((r) => livre.chapitres.some((c) => c.id === r.chapitreId)).map((r) => [r.chapitreId, { analyseLe, ...r.releve }]));
          void livre.modifierProjet({ interactions: { ...livre.projet.interactions, ...garde } }).then(() => { dire("Interactions gardées dans la bible."); fermer(); }, signaler);
        },
      }, "Garder ce relevé"),
      h("button", { class: "discret", onclick: fermer }, "Ne pas garder")),
  ];
}

/** Dix titres classés : l'auteur en choisit un, ou aucun. @param {Livre} livre @param {Resultats["titres"] | undefined} r @param {() => void} fermer */
function titres(livre, r, fermer) {
  if (!r?.titres.length) return h("p", null, "Aucun titre proposé.");
  return [
    h("p", { class: "note" }, `Titre actuel : « ${livre.projet.titre} ». Il ne change que si vous choisissez une proposition.`),
    h("div", { class: "info" }, h("strong", null, "Recommandation"), h("p", null, r.recommandation)),
    h("ol", { class: "titres-proposes" }, r.titres.map((t) => h("li", null,
      h("div", null,
        h("strong", null, t.titre), t.sousTitre && h("span", { class: "sous-titre" }, t.sousTitre),
        h("p", null, t.raison)),
      h("span", { class: "note-titre", "aria-label": `Note : ${t.note} sur 10` }, `${t.note}/10`),
      h("button", { class: "discret", "aria-label": `Choisir le titre « ${t.titre} »`, disabled: t.titre === livre.projet.titre,
        onclick: () => void livre.modifierProjet({ titre: t.titre }).then(() => { dire(`Titre du livre : « ${t.titre} ».`); fermer(); }, signaler) }, t.titre === livre.projet.titre ? "Titre actuel" : "Choisir")))),
    h("p", { class: "note" }, "L'IA ne peut pas vérifier si un titre est déjà pris : cherchez-le chez les libraires en ligne avant de le retenir."),
    h("div", { class: "actions" }, h("button", { class: "discret", onclick: fermer }, "Garder le titre actuel")),
  ];
}

/** @param {Livre} livre @param {Generation} g @param {Resultats["couverture"] | undefined} r @param {() => void} fermer */
function couverture(livre, g, r, fermer) {
  if (!r) return h("p", null, "L'IA n'a pas proposé d'illustration.");
  const apercu = h("div", { class: "apercu-couverture" }, h("p", { class: "note" }, "Composition de la couverture…"));
  void couvertureComposee(livre.projet.titre, localStorage.getItem("bookalvo.auteur") ?? "", r.svg).then((blob) => {
    const vue = h("img", { src: URL.createObjectURL(blob), alt: `Couverture proposée : ${r.description}` });
    vue.onload = () => URL.revokeObjectURL(vue.src);
    remplir(apercu, vue);
  }, () => remplir(apercu, h("p", { class: "attention" }, "Cette illustration ne peut pas être affichée. Demandez une autre proposition.")));
  return [
    apercu,
    h("p", null, r.description),
    h("div", { class: "actions" },
      h("button", {
        onclick: () => void livre.modifierProjet({ couverture: { svg: r.svg, description: r.description, creeLe: new Date().toISOString() } })
          .then(() => { dire("Illustration gardée. Elle est proposée dans « Exporter »."); fermer(); }, signaler),
      }, "Utiliser cette illustration"),
      h("button", { class: "discret", onclick: () => { fermer(); lancerIa(livre, { type: "couverture", etapes: [{ ...g.etapes[0]?.entree }] }); } }, "Autre proposition"),
      h("button", { class: "discret", onclick: fermer }, "Ignorer"),
    ),
  ];
}

/** @type {Record<string, [Ton, string]>} */
const RELATIONS = { soutient: ["bon", "Semble soutenir"], nuance: ["doute", "Soutient en partie"], contredit: ["doute", "Semble contredire"] };

/** @param {Livre} livre @param {Resultats["verification"] | undefined} resultat */
function avis(livre, resultat) {
  const enonce = livre.moteur.enonces(livre.id).find((e) => e.id === resultat?.enonceId);
  const liste = resultat?.avis ?? [];
  return [
    enonce && h("blockquote", null, enonce.texte),
    !liste.length && h("p", null, "L'IA n'a trouvé aucune référence confirmée qui porte sur cette affirmation."),
    h("ul", { class: "fiches" }, liste.map((a) => {
      const [ton, libelle] = RELATIONS[a.relation] ?? ["doute", a.relation];
      return h("li", null, statut(ton, libelle), h("p", { class: "citation" }, `« ${a.extrait} »`), h("p", null, a.explication));
    })),
    h("p", { class: "note" }, "C'est un avis, pas une validation. Votre décision se prend sur l'affirmation elle-même."),
  ];
}

/** @param {Livre} livre @param {Resultats["coherence"]["ecarts"]} liste @param {() => void} fermer */
function ecarts(livre, liste, fermer) {
  if (!liste.length) return h("p", null, "L'IA n'a signalé aucune contradiction. Cela ne garantit pas qu'il n'y en ait aucune.");
  const references = new Map(livre.moteur.references(livre.id).map((r) => [r.id, r.contenu]));
  return h("ul", { class: "fiches" }, liste.map((e) =>
    h("li", null,
      statut("doute", e.certitude === "probable" ? "Contradiction probable" : "Contradiction possible"),
      h("p", null, e.explication),
      e.extraits.map((x) => h("div", { class: "preuve" }, h("p", { class: "citation" }, `« ${x.extrait} »`), lienPassage(livre, x.passageId, fermer))),
      e.referenceIds.map((id) => h("div", { class: "preuve" }, h("small", null, livre.fiction ? "Bible" : "Preuve"), h("p", { class: "citation" }, references.get(id) ?? "Référence retirée"))),
    )));
}

/**
 * Un avant et un après. L'ancienne version reste dans l'historique.
 * @param {Livre} livre
 * @param {{ passageId: string, avant: string, texte: string, chiffres: string[] }} p
 * @param {() => void} fermer
 * @param {...Enfant} entete
 */
function proposition(livre, { passageId, avant, texte, chiffres: valeurs }, fermer, ...entete) {
  const element = h("li");
  const rendre = (ignoree = false) => {
    const p = livre.moteur.trouverPassage(passageId);
    const actuel = p && !p.archive ? p.texte : undefined;
    if (ignoree) return remplir(element, h("p", { class: "note" }, "Proposition ignorée."));
    remplir(element,
      entete,
      h("div", { class: "avant-apres" },
        h("div", null, h("small", null, "Votre texte"), h("p", { class: "citation" }, avant)),
        h("div", null, h("small", null, "Proposition"), h("p", { class: "citation" }, texte)),
      ),
      chiffres(valeurs),
      actuel === texte ? statut("bon", "Appliquée")
        : actuel !== avant ? h("p", { class: "attention" }, "Ce paragraphe a changé depuis la demande. La proposition ne peut plus s'appliquer.")
        : h("div", { class: "actions" },
            h("button", { onclick: () => { livre.vider(); livre.reecrire(passageId, texte); dire("Proposition appliquée. La version précédente reste dans l'historique."); rendre(); } }, "Appliquer"),
            h("button", { class: "discret", onclick: () => rendre(true) }, "Ignorer"),
            lienPassage(livre, passageId, fermer),
          ),
    );
  };
  rendre();
  return element;
}

/** @param {Livre} livre @param {Resultats["paragraphes"]["paragraphes"]} liste @param {() => void} fermer */
function reecritures(livre, liste, fermer) {
  if (!liste.length) return h("p", null, "L'IA ne propose aucun changement.");
  return h("ul", { class: "fiches" }, liste.map((p) =>
    proposition(livre, { passageId: p.passageId, avant: p.avant, texte: p.texte, chiffres: p.chiffresAjoutes }, fermer, h("p", null, p.explication))));
}

/** @type {Record<string, string>} */
const CATEGORIES = { superflu: "Détail superflu", structure: "Structure", clarte: "Clarté", rythme: "Rythme", style: "Style", repetition: "Répétition", coherence: "Cohérence", preuve: "Preuve" };

/** Une révision par chapitre ; pour tout le livre, chacune sous le titre de son chapitre. @param {Livre} livre @param {Generation} g @param {() => void} fermer */
function revisions(livre, g, fermer) {
  const faites = g.etapes.filter((e) => e.statut === "reussie" && e.resultat);
  if (faites.length <= 1) return revision(livre, /** @type {Resultats["revision"] | undefined} */ (/** @type {unknown} */ (faites[0]?.resultat)), fermer);
  const superflus = faites.reduce((n, e) => n + /** @type {Resultats["revision"]} */ (/** @type {unknown} */ (e.resultat)).remarques.filter((r) => r.categorie === "superflu").length, 0);
  return [
    h("p", null, `${pluriel(faites.length, "chapitre révisé", "chapitres révisés")}${superflus ? `, ${pluriel(superflus, "détail superflu relevé", "détails superflus relevés")}` : ""}.`),
    faites.map((e) => {
      const rang = livre.chapitres.findIndex((c) => c.id === e.entree.chapitreId);
      return h("details", { class: "revision-chapitre", open: faites.length <= 3 },
        h("summary", null, rang < 0 ? "Chapitre retiré" : `Chapitre ${rang + 1} « ${livre.chapitres[rang]?.titre} »`),
        revision(livre, /** @type {Resultats["revision"]} */ (/** @type {unknown} */ (e.resultat)), fermer));
    }),
  ];
}

/** @param {Livre} livre @param {Resultats["revision"] | undefined} resultat @param {() => void} fermer */
function revision(livre, resultat, fermer) {
  if (!resultat) return null;
  return [
    h("p", null, resultat.synthese),
    h("ul", { class: "fiches" }, resultat.remarques.map((r) => {
      const entete = () => [h("strong", null, CATEGORIES[r.categorie] ?? r.categorie), h("p", null, r.conseil)];
      return r.proposition !== null
        ? proposition(livre, { passageId: r.passageId, avant: r.avant, texte: r.proposition, chiffres: r.chiffresAjoutes }, fermer, entete())
        : h("li", null, entete(), h("p", { class: "citation" }, `« ${r.extrait} »`), lienPassage(livre, r.passageId, fermer));
    })),
  ];
}

/** @param {Livre} livre @param {Generation} g @param {Resultats["redaction"][]} resultats @param {() => void} fermer */
function redaction(livre, g, resultats, fermer) {
  const chapitreId = g.etapes[0]?.entree.chapitreId;
  const sectionId = g.etapes.length === 1 ? g.etapes[0]?.entree.sectionId : undefined;
  const dansUneSection = !!chapitreId && !!sectionId && !!livre.projet.plansDetailles[chapitreId]?.sections.some((s) => s.id === sectionId);
  // Dans un chapitre encore vide, il n'y a pas de « fin » : le libellé le dit simplement.
  const vide = !chapitreId || !livre.moteur.passagesDuChapitre(livre.id, chapitreId).some((p) => p.texte.trim());
  const paragraphes = resultats.flatMap((r) => r.paragraphes);
  const manques = resultats.flatMap((r) => r.manques);
  const references = new Map(livre.moteur.references(livre.id).map((r) => [r.id, r.faits[0] ? decrireFait(r.faits[0]) : r.contenu]));
  return [
    manques.length > 0 && h("div", { class: "attention" }, h("p", null, "Informations absentes de vos références, à compléter :"), h("ul", { class: "puces" }, manques.map((m) => h("li", null, m)))),
    h("div", { class: "prose brouillon" }, paragraphes.map((p) =>
      h("div", null,
        h("p", null, p.texte),
        p.referenceIds.length > 0 && h("small", null, `D'après : ${p.referenceIds.map((id) => references.get(id) ?? "référence retirée").join(" ; ")}`),
        chiffres(p.chiffresAjoutes),
      ))),
    h("p", { class: "note" }, "Les références indiquées sont celles que l'IA déclare avoir suivies. Vérifiez les affirmations après l'ajout."),
    h("div", { class: "actions" },
      h("button", {
        disabled: !chapitreId || !livre.chapitres.some((c) => c.id === chapitreId),
        onclick: () => {
          if (!chapitreId) return;
          void ajouterASection(livre, chapitreId, sectionId, paragraphes.map(({ texte }) => ({ texte }))).then((rangee) => {
            dire(rangee ? "Texte ajouté à sa place, dans la couleur de sa section." : vide ? "Texte ajouté au chapitre." : "Texte ajouté à la fin du chapitre.");
            fermer();
          }, signaler);
        },
      }, dansUneSection ? "Ajouter dans cette section" : vide ? "Ajouter au chapitre" : "Ajouter à la fin du chapitre"),
      h("button", { class: "discret", onclick: fermer }, "Garder pour plus tard"),
    ),
  ];
}

/** @param {Livre} livre @param {Generation} g @param {Resultats["intensite"]["paragraphes"]} lignes @param {() => void} fermer */
function intensite(livre, g, lignes, fermer) {
  const chapitreId = g.etapes[0]?.entree.chapitreId;
  return [
    h("p", null, `L'IA a noté ${pluriel(lignes.length, "paragraphe", "paragraphes")} sur six mesures. Ces notes remplacent l'estimation tant que le paragraphe n'est pas modifié.`),
    h("div", { class: "actions" },
      h("button", {
        disabled: !chapitreId || lignes.length === 0,
        onclick: () => chapitreId && void garderMesures(livre, chapitreId, lignes).then(() => { dire("Mesures de l'IA affichées dans « Intensité »."); fermer(); }, signaler),
      }, "Utiliser ces mesures"),
      h("button", { class: "discret", onclick: fermer }, "Garder l'estimation")),
  ];
}
