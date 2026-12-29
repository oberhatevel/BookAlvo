// Changement reporté partout dans le livre par l'IA : texte des chapitres, plan, résumés, fiches, bible, interactions, notes.
// L'accord est donné au lancement : les modifications s'appliquent dès le résultat. Le rapport, dans les demandes récentes,
// permet de revenir sur chacune. L'état d'une modification se lit dans le livre lui-même : rien d'autre n'est mémorisé.
/** @import { Livre } from "../livre/livre.js" */
/** @import { Generation, Resultats } from "../types.d.ts" */
import { champ, dire, formulaire, h, ouvrirDialogue, pluriel, remplir, signaler, statut } from "../noyau/dom.js";
import { lien } from "../noyau/routeur.js";
import { lancerIa } from "./assistance.js";

/** @typedef {Resultats["changement"]["modifications"][number]} Modification */
/** @typedef {{ lire: () => string | undefined, ecrire: (texte: string) => void }} Acces */

const RUBRIQUES = /** @type {const} */ ({ prenom: ["prénom", 200], nom: ["nom", 200], age: ["âge", 200], lieu: ["lieu", 200], physique: ["physique", 2000], qualites: ["qualités", 2000],
  defauts: ["défauts", 2000], loisirs: ["goûts", 2000], description: ["description", 2000] });
const BRIEF = /** @type {const} */ ({ sujet: "sujet", public: "lecteurs visés", objectif: "objectif", ton: "ton" });
const DU_CHAPITRE = /** @type {const} */ ({ titre: ["titre", 255], objectif: ["objectif", 10000], resume: ["résumé", 5000] });

/**
 * Lit et écrit les éléments du livre par leur clé. Les données du projet sont modifiées sur une copie,
 * enregistrée d'un bloc par `terminer`.
 * @param {Livre} livre
 */
function atelier(livre) {
  const p = structuredClone({ titre: livre.projet.titre, brief: livre.projet.brief ?? {}, personnages: livre.projet.personnages, interactions: livre.projet.interactions ?? {},
    plansDetailles: livre.projet.plansDetailles ?? {}, blocNotes: livre.projet.blocNotes ?? [] });
  /** @type {Set<keyof typeof p>} */
  const sales = new Set();
  /** @param {Record<string, any> | undefined} objet @param {string} nom @param {keyof typeof p} cle @returns {Acces | undefined} */
  const dans = (objet, nom, cle) => (objet ? { lire: () => String(objet[nom] ?? ""), ecrire: (t) => { objet[nom] = t; sales.add(cle); } } : undefined);
  const reference = (/** @type {string} */ id) => livre.moteur.references(livre.id).find((r) => r.id === id && r.statut !== "retiree");

  /** @param {string} cle @returns {Acces | undefined} */
  const acces = (cle) => {
    const [sorte, a = "", b = "", c = "", d = ""] = cle.split(":");
    switch (sorte) {
      case "passage": return { lire: () => { const x = livre.moteur.trouverPassage(a); return x && !x.archive ? x.texte : undefined; }, ecrire: (t) => livre.reecrire(a, t) };
      case "titre": return dans(p, "titre", "titre");
      case "brief": return b === "" && a in BRIEF ? dans(p.brief, a, "brief") : undefined;
      case "chapitre": {
        const chapitre = () => livre.chapitres.find((x) => x.id === a);
        if (!chapitre() || !(b in DU_CHAPITRE)) return undefined;
        const nom = /** @type {keyof typeof DU_CHAPITRE} */ (b);
        return { lire: () => chapitre()?.[nom] ?? "", ecrire: (t) => livre.modifierChapitre(a, { [nom]: t }) };
      }
      case "personnage": return b in RUBRIQUES ? dans(p.personnages.find((x) => x.id === a), b, "personnages") : undefined;
      case "relation": return dans(p.interactions[a]?.relations[Number(b)], "resume", "interactions");
      case "echange": return dans(p.interactions[a]?.echanges[Number(b)], "resume", "interactions");
      case "section": return dans(p.plansDetailles[a]?.sections.find((s) => s.id === b), "titre", "plansDetailles");
      case "option": return d === "titre" || d === "resume" ? dans(p.plansDetailles[a]?.sections.find((s) => s.id === b)?.options.find((o) => o.id === c), d, "plansDetailles") : undefined;
      case "note": return b === "titre" || b === "texte" ? dans(p.blocNotes.find((n) => n.id === a), b, "blocNotes") : undefined;
      case "reference": {
        if (!reference(a)) return undefined;
        if (b === "contenu") return { lire: () => reference(a)?.contenu, ecrire: (t) => { livre.moteur.modifierReference(a, { contenu: t }); livre.change(); } };
        const rang = Number(c);
        if (b !== "fait" || (d !== "sujet" && d !== "valeur")) return undefined;
        return {
          lire: () => { const v = reference(a)?.faits[rang]?.[d]; return v === undefined ? undefined : String(v); },
          ecrire: (t) => {
            const faits = (reference(a)?.faits ?? []).map((f, i) => (i !== rang ? f
              // Une valeur chiffrée reste un nombre quand la nouvelle en est un.
              : { ...f, [d]: d === "valeur" && typeof f.valeur === "number" && /^-?\d+(?:[.,]\d+)?$/.test(t.trim()) ? Number(t.trim().replace(",", ".")) : t }));
            livre.moteur.modifierReference(a, { faits });
            livre.change();
          },
        };
      }
      default: return undefined;
    }
  };
  return { acces, terminer: async () => { if (sales.size) await livre.modifierProjet(Object.fromEntries([...sales].map((k) => [k, p[k]]))); } };
}

/** Tout ce qui, hors du texte des chapitres, peut porter le changement. @param {Livre} livre */
export function elementsDuLivre(livre) {
  /** @type {{ cle: string, libelle: string, texte: string, max: number }[]} */
  const liste = [];
  /** @param {string} cle @param {string} libelle @param {unknown} texte @param {number} max */
  const ajouter = (cle, libelle, texte, max) => {
    const t = typeof texte === "number" ? String(texte) : typeof texte === "string" ? texte.trim() : "";
    if (t && t.length <= 20000) liste.push({ cle, libelle, texte: t, max });
  };
  const { projet } = livre;
  ajouter("titre", "Titre du livre", projet.titre, 255);
  for (const [k, nom] of Object.entries(BRIEF)) ajouter(`brief:${k}`, `Présentation du livre : ${nom}`, projet.brief?.[/** @type {keyof typeof BRIEF} */ (k)], 2000);
  livre.chapitres.forEach((c, i) => {
    for (const [k, [nom, max]] of Object.entries(DU_CHAPITRE)) ajouter(`chapitre:${c.id}:${k}`, `Chapitre ${i + 1} : ${nom}`, c[/** @type {keyof typeof DU_CHAPITRE} */ (k)], max);
    const plan = projet.plansDetailles?.[c.id];
    plan?.sections.forEach((s, n) => {
      ajouter(`section:${c.id}:${s.id}`, `Chapitre ${i + 1}, section ${n + 1} du plan : titre`, s.titre, 300);
      for (const o of s.options) {
        ajouter(`option:${c.id}:${s.id}:${o.id}:titre`, `Chapitre ${i + 1}, section ${n + 1} du plan : option`, o.titre, 300);
        ajouter(`option:${c.id}:${s.id}:${o.id}:resume`, `Chapitre ${i + 1}, section ${n + 1} du plan : résumé d'une option`, o.resume, 2000);
      }
    });
    const releve = projet.interactions?.[c.id];
    releve?.relations.forEach((r, n) => ajouter(`relation:${c.id}:${n}`, `Chapitre ${i + 1} : résumé d'une relation entre personnages`, r.resume, 2000));
    releve?.echanges.forEach((e, n) => ajouter(`echange:${c.id}:${n}`, `Chapitre ${i + 1} : résumé d'un échange entre personnages`, e.resume, 1000));
  });
  for (const x of projet.personnages) {
    const qui = [x.prenom, x.nom].filter(Boolean).join(" ") || "sans nom";
    for (const [k, [nom, max]] of Object.entries(RUBRIQUES)) ajouter(`personnage:${x.id}:${k}`, `Fiche du personnage ${qui} : ${nom}`, x[/** @type {keyof typeof RUBRIQUES} */ (k)], max);
  }
  for (const r of livre.moteur.references(livre.id)) {
    if (r.statut === "retiree" || r.type === "extrait") continue;
    ajouter(`reference:${r.id}:contenu`, "Élément de la bible", r.contenu, 5000);
    r.faits.forEach((f, n) => {
      ajouter(`reference:${r.id}:fait:${n}:sujet`, "Élément de la bible : de qui ou de quoi il s'agit", f.sujet, 200);
      ajouter(`reference:${r.id}:fait:${n}:valeur`, `Élément de la bible : ${f.attribut} de ${f.sujet}`, f.valeur, 500);
    });
  }
  for (const n of projet.blocNotes ?? []) {
    ajouter(`note:${n.id}:titre`, "Bloc-notes : titre d'une note", n.titre, 200);
    ajouter(`note:${n.id}:texte`, "Bloc-notes : note", n.texte, 20000);
  }
  return liste;
}

/** @param {Generation} g @returns {Modification[]} */
const modificationsDe = (g) => g.etapes.flatMap((e) => (e.statut === "reussie" && e.resultat ? /** @type {Resultats["changement"]} */ (/** @type {unknown} */ (e.resultat)).modifications : []));

/**
 * Porte chaque modification vers sa nouvelle version, ou revient à l'ancienne. Un élément retouché entre-temps est laissé tel quel.
 * @param {Livre} livre @param {Modification[]} modifications @param {"apres" | "avant"} vers
 */
async function porter(livre, modifications, vers) {
  livre.vider();
  const { acces, terminer } = atelier(livre);
  let [faites, laissees] = [0, 0];
  for (const m of modifications) {
    try {
      const x = acces(m.cle);
      const actuel = x?.lire();
      if (x && actuel === (vers === "apres" ? m.avant : m.apres)) {
        x.ecrire(m[vers]);
        faites++;
      } else if (actuel !== m[vers]) laissees++;
    } catch {
      laissees++;
    }
  }
  await terminer();
  return { faites, laissees };
}

/** Où en est une modification, d'après le livre. @param {Modification} m @param {ReturnType<typeof atelier>} a */
const etatDe = (m, a) => {
  const actuel = a.acces(m.cle)?.lire();
  return actuel === undefined ? "absent" : actuel === m.apres ? "apres" : actuel === m.avant ? "avant" : "autre";
};

/** Demande le changement à l'auteur, puis lance l'IA sur tout le livre. @param {Livre} livre @param {() => void} [alaFermeture] */
export function ouvrirChangement(livre, alaFermeture) {
  ouvrirDialogue({ titre: "Changement dans tout le livre", large: true }, (fermer) => formulaire({
    libelle: "Voir le coût",
    annuler: fermer,
    envoyer: ({ consigne = "" }) => {
      const texte = consigne.trim();
      if (texte.length < 3) throw new Error("Décrivez le changement à faire.");
      livre.vider();
      const chapitres = livre.chapitres.filter((c) => livre.mots(c.id) > 0).map((c) => ({ consigne: texte, chapitreId: c.id }));
      // Le dossier du livre part par lots, pour que chaque demande reste courte.
      /** @type {ReturnType<typeof elementsDuLivre>[]} */
      const lots = [];
      let taille = 0;
      for (const e of elementsDuLivre(livre)) {
        const lot = lots.at(-1);
        if (!lot || lot.length >= 150 || taille + e.texte.length > 15000) {
          lots.push([e]);
          taille = e.texte.length;
        } else {
          lot.push(e);
          taille += e.texte.length;
        }
      }
      const etapes = [...chapitres, ...lots.map((elements) => ({ consigne: texte, elements }))];
      if (etapes.length > 120) throw new Error("Ce livre est trop long pour un changement global en une seule demande.");
      fermer();
      lancerIa(livre, {
        type: "changement", etapes,
        annonce: "Les modifications seront appliquées dès qu'elles seront prêtes, sans autre validation. Le rapport, dans les demandes récentes, permet de revenir sur chacune.",
        aussitot: async (g) => {
          const { faites } = await porter(livre, modificationsDe(g), "apres");
          return faites ? `${pluriel(faites, "modification appliquée", "modifications appliquées")}. Le rapport est dans les demandes récentes : « Voir le résultat ».` : "L'IA n'a trouvé aucun texte à modifier pour ce changement.";
        },
      }, alaFermeture);
    },
  },
    champ({ libelle: "Changement à faire partout", nom: "consigne", lignes: 3, requis: true, max: 600,
      aide: "Ex. : « Arthur s'appelle désormais Victor. » « Léa a 35 ans, et non 28. » « L'histoire se passe à Brest, plus à Nantes. »" }),
    h("p", { class: "note" }, "L'IA relit le texte de tous les chapitres, le plan, les résumés, les fiches de personnages, la bible, les interactions et le bloc-notes, et réécrit ce que le changement touche, répercussions comprises."),
    h("p", { class: "attention" }, "Les modifications sont appliquées sans vous être soumises une à une. Un rapport les liste ensuite et permet d'annuler chacune. L'IA peut se tromper : relisez le rapport."),
  ));
}

/** Le rapport d'un changement : ce qui a été modifié, et un retour arrière pour chaque ligne. @param {Livre} livre @param {Generation} g @param {() => void} fermer */
export function rapportChangement(livre, g, fermer) {
  const modifications = modificationsDe(g);
  const consigne = String(g.etapes[0]?.entree["consigne"] ?? "");
  const echecs = g.etapes.filter((e) => e.statut !== "reussie").length;
  const element = h("div", { class: "rapport-changement" });

  /** @param {Modification} m */
  const ou = (m) => {
    if (!m.cle.startsWith("passage:")) return { libelle: m.libelle ?? "Élément du livre", lien: null };
    const id = m.cle.slice(8);
    const p = livre.moteur.trouverPassage(id);
    const rang = p ? livre.chapitres.findIndex((c) => c.id === p.chapitreId) : -1;
    if (!p || p.archive || rang < 0) return { libelle: "Paragraphe supprimé depuis", lien: null };
    const numero = livre.moteur.passagesDuChapitre(livre.id, p.chapitreId).findIndex((x) => x.id === id) + 1;
    const a = lien(`/livre/${livre.id}/ecrire/${p.chapitreId}#${id}`, { class: "lien" }, "Voir le passage");
    a.addEventListener("click", fermer);
    return { libelle: `Chapitre ${rang + 1} « ${livre.chapitres[rang]?.titre} », paragraphe ${numero}`, lien: a };
  };
  /** @param {Modification[]} liste @param {"apres" | "avant"} vers */
  const agir = (liste, vers) => void porter(livre, liste, vers).then(({ faites, laissees }) => {
    dire(`${pluriel(faites, vers === "apres" ? "modification appliquée" : "modification annulée", vers === "apres" ? "modifications appliquées" : "modifications annulées")}`
      + (laissees ? `, ${pluriel(laissees, "élément laissé tel quel car retouché depuis", "éléments laissés tels quels car retouchés depuis")}.` : "."));
    rendre();
  }, signaler);

  const rendre = () => {
    livre.vider();
    const a = atelier(livre);
    const etats = modifications.map((m) => etatDe(m, a));
    const [enPlace, enAttente] = [modifications.filter((_, i) => etats[i] === "apres"), modifications.filter((_, i) => etats[i] === "avant")];
    remplir(element,
      h("p", { class: "citation" }, `« ${consigne} »`),
      h("p", { role: "status" }, modifications.length
        ? `${pluriel(modifications.length, "modification")} : ${enPlace.length} en place, ${enAttente.length} non appliquée${enAttente.length > 1 ? "s" : ""}${modifications.length - enPlace.length - enAttente.length ? `, ${modifications.length - enPlace.length - enAttente.length} sur un texte retouché ou supprimé depuis` : ""}.`
        : "L'IA n'a trouvé aucun texte à modifier pour ce changement."),
      echecs > 0 && h("p", { class: "attention" }, `${pluriel(echecs, "partie du livre n'a pas pu être relue", "parties du livre n'ont pas pu être relues")} : le changement peut y manquer.`),
      modifications.length > 0 && h("div", { class: "actions" },
        enAttente.length > 0 && h("button", { onclick: () => agir(enAttente, "apres") }, `Appliquer ${enAttente.length > 1 ? `les ${enAttente.length} modifications` : "la modification"} en attente`),
        enPlace.length > 0 && h("button", { class: "discret", onclick: () => { if (confirm(`Annuler ${pluriel(enPlace.length, "modification")} de ce changement ?`)) agir(enPlace, "avant"); } }, "Tout annuler")),
      h("ul", { class: "fiches" }, modifications.map((m, i) => {
        const { libelle, lien: versPassage } = ou(m);
        const etat = etats[i];
        return h("li", null,
          h("strong", null, libelle), h("p", null, m.raison),
          h("div", { class: "avant-apres" },
            h("div", null, h("small", null, "Avant"), h("p", { class: "citation" }, m.avant)),
            h("div", null, h("small", null, "Après"), h("p", { class: "citation" }, m.apres))),
          h("div", { class: "actions" },
            etat === "apres" ? statut("bon", "En place") : etat === "avant" ? statut("neutre", "Non appliquée") : statut("doute", etat === "absent" ? "Élément supprimé depuis" : "Retouché depuis"),
            etat === "apres" && h("button", { class: "lien", "aria-label": `Annuler la modification : ${libelle}`, onclick: () => agir([m], "avant") }, "Annuler cette modification"),
            etat === "avant" && h("button", { class: "lien", "aria-label": `Appliquer la modification : ${libelle}`, onclick: () => agir([m], "apres") }, "Appliquer"),
            versPassage));
      })),
      modifications.length > 0 && h("p", { class: "note" }, "Chaque paragraphe modifié garde son ancienne version dans son historique ; le gras et l'italique y sont à remettre. Les affirmations déjà contrôlées dans ces paragraphes sont à réexaminer."),
    );
  };
  rendre();
  return element;
}
