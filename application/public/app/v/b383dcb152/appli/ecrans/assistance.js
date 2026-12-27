// Assistance par IA : annonce du coût, lancement après accord, suivi et consommation.
/** @import { Budget, Conditions, Consommation, Demande, Estimation, Generation, TypeGeneration, Vue } from "../types.d.ts" */
/** @import { Livre } from "../livre/livre.js" */
import { ouvrirChangement } from "./changement.js";
import { api, ErreurApi } from "../api.js";
import { annuler, demarrer, estimer, expliquerEchec, poursuivre, rechercher } from "../livre/generation.js";
import { date, dire, euros, h, nombre, ouvrirDialogue, pluriel, signaler, statut, zone } from "../noyau/dom.js";
import { naviguer } from "../noyau/routeur.js";
import { resultatIa } from "./resultat-ia.js";

/** @type {Record<TypeGeneration, { titre: string, effet: string }>} */
/** Dépenses d'IA qui ne passent pas par une demande de cet écran. @type {Record<string, string | undefined>} */
const AUTRES_FONCTIONS = { voix: "Fichier audio (voix en ligne)", audio: "Fichier audio (voix en ligne)" };

export const FONCTIONS = {
  sections: { titre: "Plan détaillé du chapitre", effet: "L'IA propose des sections, avec plusieurs options pour chacune. Vous choisirez ensuite." },
  interactions: { titre: "Interactions entre personnages", effet: "L'IA relit les chapitres choisis, relève qui interagit avec qui et résume chaque relation. Rien n'est gardé sans votre accord." },
  changement: { titre: "Changement dans tout le livre", effet: "Un nom, un âge, un lieu, un détail : l'IA reporte le changement dans le texte, le plan, les résumés et la bible, répercussions comprises. Appliqué directement, avec un rapport et un retour arrière par modification." },
  titres: { titre: "Propositions de titres", effet: "L'IA propose dix titres classés, avec ses raisons et une recommandation. Le titre de votre livre ne change que si vous en choisissez un." },
  couverture: { titre: "Illustration de couverture", effet: "L'IA dessine une illustration. Le titre et le nom d'auteur sont composés par-dessus par BookAlvo." },
  roue: { titre: "Roue Alvo", effet: "L'IA réécrit votre sélection selon le réglage de la roue. Rien ne change sans votre accord." },
  plan: { titre: "Proposition de plan", effet: "L'IA lit votre intention et vos sources, puis propose des chapitres." },
  faits: { titre: "Affirmations repérées", effet: "L'IA relève les phrases qui énoncent un fait vérifiable." },
  citations: { titre: "Preuves proposées", effet: "L'IA relève des extraits dans la source. Chaque extrait est ensuite recherché mot pour mot dans le document." },
  bible: { titre: "Éléments pour la bible", effet: "L'IA relève les personnages, lieux et événements déjà établis dans votre texte." },
  intensite: { titre: "Intensité du chapitre", effet: "L'IA note chaque paragraphe : action, émotion, rythme, style soutenu, complexité, description, et l'impression de naturel du style. Votre texte ne change pas." },
  resume: { titre: "Résumé de chapitre", effet: "L'IA résume le chapitre. Ce résumé l'aidera à rédiger les suivants." },
  verification: { titre: "Avis sur une affirmation", effet: "L'IA compare le sens de votre phrase à vos références confirmées. Son avis ne change pas le résultat du contrôle." },
  coherence: { titre: "Contradictions possibles", effet: "L'IA relit tout le livre et signale les passages qui semblent s'opposer." },
  correction: { titre: "Proposition de correction", effet: "L'IA corrige l'orthographe, la grammaire et la ponctuation." },
  reformulation: { titre: "Proposition de reformulation", effet: "L'IA propose une autre version du paragraphe." },
  extrait: { titre: "Extrait rédigé", effet: "L'IA rédige une section d'essai." },
  chapitre: { titre: "Chapitre rédigé", effet: "L'IA rédige les sections une par une. Le premier chapitre utilise un crédit pour ce livre." },
  revision: { titre: "Révision éditoriale", effet: "L'IA lit le chapitre comme le ferait un éditeur, formule des conseils et relève les détails superflus." },
};
/** @type {Record<Generation["nature"], string>} */
const NATURES = { extraction: "Extraction par l'IA", interpretation: "Interprétation de l'IA", redaction: "Rédaction par l'IA" };
const TYPES = /** @type {TypeGeneration[]} */ (Object.keys(FONCTIONS));

/** @param {Generation} g @param {string} [texte] */
export const nature = (g, texte) => h("p", { class: "nature" }, statut("neutre", NATURES[g.nature]), " ", texte);

/**
 * Annonce le coût, lance la demande après accord, puis montre le résultat sans rien changer au livre.
 * @param {Livre} livre
 * @param {Demande} demande
 * @param {() => void} [alaFermeture]
 */
export function lancerIa(livre, { type, etapes, reprise, aussitot, annonce }, alaFermeture) {
  /** @type {Estimation | undefined} */
  let estimation;
  /** @type {Conditions | undefined} */
  let conditions;
  let accord = false;
  let differe = false;
  /** @type {"estimation" | "pret" | "encours" | "echec"} */
  let etat = reprise ? "encours" : "estimation";
  let erreur = "";
  /** @type {Generation | undefined} */
  let bloquante;
  let g = reprise;
  let ferme = false;
  const { titre, effet } = FONCTIONS[type];
  const corps = h("div", { style: "display: contents" });
  const fermer = ouvrirDialogue({ titre, large: true, alaFermeture: () => { ferme = true; alaFermeture?.(); } }, () => corps);

  /** @param {Generation} depart */
  const suivre = async (depart) => {
    etat = "encours";
    rendre();
    const fin = await poursuivre(livre.id, depart, (x) => { g = x; rendre(); });
    livre.signalerIa();
    if (fin.statut === "echouee" && !fin.etapes.some((e) => e.statut === "reussie")) throw new Error(expliquerEchec(fin));
    if (fin.statut === "annulee") fermer();
    // L'accord donné au lancement vaut pour l'ajout : le texte rejoint le livre dès qu'il est prêt, même fenêtre fermée.
    if (aussitot && fin.statut === "terminee" && fin.etapes.every((e) => e.statut === "reussie")) {
      dire(await aussitot(fin));
      if (!ferme) fermer();
      return;
    }
    rendre();
  };
  const echouer = (/** @type {unknown} */ e) => {
    erreur = e instanceof Error ? e.message : String(e);
    etat = "echec";
    rendre();
  };

  const lancer = async () => {
    erreur = "";
    bloquante = undefined;
    etat = "encours";
    rendre();
    try {
      if (conditions) {
        await api("POST", "ia/conditions", { version: conditions.version });
        conditions = undefined;
      }
      const nouvelle = await demarrer(livre.id, type, etapes, differe);
      if (differe) {
        livre.signalerIa();
        if (nouvelle.statut === "echouee") throw new Error(expliquerEchec(nouvelle));
        dire("Demande envoyée. Le résultat apparaîtra dans l'onglet « Assistance IA ».");
        fermer();
        return;
      }
      await suivre(nouvelle);
    } catch (e) {
      if (e instanceof ErreurApi && e.code === "generation_en_cours" && !differe) {
        [bloquante] = (await rechercher(livre.id, TYPES, ["en_cours"]).catch(() => [])).filter((x) => !x.differe);
      }
      echouer(e);
    }
  };

  const dessiner = () => {
    const fini = g && g.statut !== "en_cours" && etat !== "echec";
    const faites = g?.etapes.filter((e) => e.statut === "reussie").length ?? 0;
    const e = estimation;
    const choix = e && (differe && e.differe ? e.differe : e);
    return [
      etat === "estimation" && h("p", { role: "status" }, "Calcul du coût…"),
      etat === "pret" && e && choix && [
        h("p", null, effet),
        aussitot && h("p", { class: "info" }, annonce ?? "Le texte sera ajouté à sa section dès qu'il sera prêt, sans autre validation. Il reste modifiable, et l'ajout s'annule comme une frappe."),
        e.simulation && h("p", { class: "info" }, "Mode simulation : aucun appel payant, textes fictifs."),
        e.avertissements.map((a) => h("p", { class: "attention" }, a)),
        h("dl", { class: "cout" },
          h("div", null, h("dt", null, "Coût probable"), h("dd", null, euros(choix.probable))),
          h("div", null, h("dt", null, "Au maximum, par essai"), h("dd", null, euros(choix.maximum))),
          h("div", null, h("dt", null, "Modèle"), h("dd", null, e.modele)),
          h("div", null, h("dt", null, "Demandes"), h("dd", null, nombre(e.etapes))),
        ),
        barreBudget(e.budget),
        e.differe && h("label", { class: "interrupteur" },
          h("input", { type: "checkbox", checked: differe, onchange: (/** @type {Event} */ x) => { differe = /** @type {HTMLInputElement} */ (x.target).checked; rendre(); } }),
          h("span", null, "Traiter en différé, à moitié prix", h("small", null, "Résultat le plus souvent dans l'heure, au plus tard le lendemain. Vous pouvez fermer la page.")),
        ),
        conditions && h("fieldset", { class: "conditions" },
          h("legend", null, "Ce que deviennent vos textes"),
          h("ul", null, conditions.points.map((p) => h("li", null, p))),
          h("label", { class: "interrupteur" },
            h("input", { type: "checkbox", checked: accord, onchange: (/** @type {Event} */ x) => { accord = /** @type {HTMLInputElement} */ (x.target).checked; rendre(); } }),
            h("span", null, "J'ai lu ces informations et j'accepte ce traitement."),
          ),
        ),
        !choix.possible
          ? h("p", { class: "attention", role: "alert" }, `Le budget restant ne couvre pas cette demande. Choisissez moins de texte${e.differe && !differe ? " ou le traitement différé" : ""}.`)
          : !differe && e.incertain && h("p", { class: "attention" }, "Le budget pourrait s'épuiser avant la fin. La demande s'arrêterait alors sans dépasser le plafond, et les étapes terminées seraient conservées."),
        h("div", { class: "actions" },
          h("button", { disabled: !choix.possible || (!!conditions && !accord), onclick: () => void lancer() }, "Lancer la demande"),
          h("button", { class: "discret", onclick: fermer }, "Annuler"),
        ),
      ],
      etat === "encours" && !fini && h("div", { class: "progression", role: "status" },
        h("p", null, g && g.etapes.length > 1 ? `${faites} sur ${pluriel(g.etapes.length, "étape terminée", "étapes terminées")}.` : "Demande en cours…"),
        h("progress", g && g.etapes.length > 1 ? { max: g.etapes.length, value: faites } : null),
        h("small", null, "Vous pouvez fermer cette fenêtre et continuer à écrire. Le résultat restera dans l'onglet « Assistance IA »."),
        g && h("button", { class: "discret", onclick: () => g && void annuler(livre.id, g.id).catch(signaler) }, "Arrêter la demande"),
      ),
      etat === "echec" && [
        h("p", { class: "erreur", role: "alert" }, erreur),
        h("div", { class: "actions" },
          bloquante && h("button", { onclick: () => bloquante && void annuler(livre.id, bloquante.id).then(lancer, echouer) }, "Arrêter l'autre demande et lancer celle-ci"),
          h("button", { class: "discret", onclick: fermer }, "Fermer sans relancer"),
        ),
      ],
      fini && g && resultatIa(livre, g, fermer),
    ];
  };
  // Le résultat garde ses cases cochées : il n'est dessiné qu'une fois.
  const redessiner = zone(corps, dessiner, () => (g && g.statut !== "en_cours" && etat !== "echec" ? "resultat" : {}));
  const rendre = () => { if (!ferme) redessiner(); };

  if (reprise) {
    if (reprise.statut === "en_cours" && !reprise.differe) void suivre(reprise).catch(echouer);
  } else {
    (async () => {
      await livre.enregistrer();
      const e = await estimer(livre.id, type, etapes);
      const c = e.conditionsAcceptees ? undefined : /** @type {Conditions} */ (await api("GET", "ia/conditions"));
      estimation = e;
      conditions = c;
      etat = "pret";
      rendre();
    })().catch(echouer);
  }
}

/** @param {Budget} budget */
export function barreBudget(budget) {
  const messages = {
    normal: "", cible_depassee: "La cible de budget est dépassée, le plafond n'est pas atteint.",
    alerte: "Plus de 80 % du plafond est utilisé.", atteint: "Le plafond est atteint : l'assistance IA est suspendue pour ce livre.",
  };
  return h("div", { class: "budget" },
    h("p", null, h("strong", null, euros(budget.cout)), ` utilisés sur ${euros(budget.plafond)} pour ce livre`),
    h("progress", { class: budget.niveau, max: budget.plafond, value: Math.min(budget.cout, budget.plafond), "aria-label": "Budget d'IA utilisé" }),
    budget.niveau !== "normal" && h("p", { class: budget.niveau === "atteint" ? "erreur" : "attention", role: "alert" }, messages[budget.niveau]),
  );
}

/** @typedef {Pick<Generation, "id" | "type" | "statut" | "differe" | "creeLe">} LigneHistorique */
/** @type {Record<Generation["statut"], string>} */
const STATUTS = { en_cours: "En cours", terminee: "Terminée", echouee: "Interrompue", annulee: "Arrêtée" };

/** @param {Livre} livre @returns {Vue} */
export function assistance(livre) {
  /** @type {LigneHistorique[] | undefined} */
  let liste;
  /** @type {Consommation | undefined} */
  let conso;
  /** @type {Conditions | undefined} */
  let conditions;
  let chapitreId = livre.chapitres[0]?.id ?? "";
  let ferme = false;
  let vueIa = livre.versionIa;
  const base = `projets/${livre.id}`;
  const element = h("main", { class: "page" });

  const charger = async () => {
    [liste, conso] = await Promise.all([api("GET", `${base}/generations`), api("GET", `${base}/consommation`)]);
    if (ferme) return;
    actualiser();
    // Une demande différée vient d'apparaître : on la relève sans attendre la minute suivante.
    const attendues = differees().join();
    if (attendues && attendues !== relevees) relever();
  };
  const recharger = () => void charger().catch(signaler);
  // Relève les demandes différées tant que l'écran est ouvert ; sinon la tâche horaire s'en charge.
  let relevees = "";
  const differees = () => liste?.filter((g) => g.differe && g.statut === "en_cours").map((g) => g.id) ?? [];
  const relever = () => {
    const ids = differees();
    relevees = ids.join();
    if (ids.length) void Promise.all(ids.map((id) => api("POST", `${base}/generations/${id}/etape-suivante`))).then(charger).catch(() => {});
  };
  const minuteur = setInterval(relever, 60_000);

  /** @param {string} id */
  const ouvrir = (id) => void api("GET", `${base}/generations/${id}`).then((/** @type {Generation} */ g) => lancerIa(livre, { type: g.type, reprise: g }, recharger), signaler);
  /** @param {TypeGeneration} type @param {unknown[]} [etapes] */
  const lancer = (type, etapes) => lancerIa(livre, { type, ...(etapes && { etapes }) }, recharger);
  /** @param {TypeGeneration} type @param {string} libelle @param {boolean} actif @param {() => void} action */
  const demande = (type, libelle, actif, action) => h("li", null,
    h("div", null, h("strong", null, libelle), h("p", null, FONCTIONS[type].effet)),
    h("button", { class: "discret", disabled: !actif, "aria-label": `Voir le coût : ${libelle}`, onclick: action }, "Voir le coût"));
  /** @param {string} titre @param {{ cle: string | null, appels: number, cout: number }[]} lignes */
  const tableau = (titre, lignes) => h("table", null,
    h("caption", null, titre),
    h("thead", null, h("tr", null, h("th", { scope: "col" }, "Élément"), h("th", { scope: "col" }, "Appels"), h("th", { scope: "col" }, "Coût"))),
    h("tbody", null, lignes.map((l) => h("tr", null, h("th", { scope: "row" }, l.cle), h("td", null, nombre(l.appels)), h("td", null, euros(l.cout))))));
  const nomChapitre = (/** @type {string | null} */ id) => (id ? (livre.chapitres.find((c) => c.id === id)?.titre ?? "Chapitre supprimé") : "Livre entier");

  // Fermé à l'ouverture : la liste n'est demandée que si l'auteur l'ouvre.
  const details = h("details", {
    class: "conditions",
    ontoggle: () => {
      if (!conditions) void api("GET", "ia/conditions").then((/** @type {Conditions} */ c) => { conditions = c; details.lastElementChild?.replaceChildren(...c.points.map((p) => h("li", null, p))); }, signaler);
    },
  }, h("summary", null, "Ce que deviennent vos textes"), h("ul"));

  const contenu = h("div", { style: "display: contents" });
  const actualiser = zone(contenu, () => {
    const chapitre = [{ chapitreId }];
    const texte = livre.chapitres.some((c) => livre.mots(c.id) > 0);
    const actives = livre.sources.filter((s) => s.statut !== "retiree");
    const ecrit = !!chapitreId && livre.mots(chapitreId) > 0;
    return [
      h("div", { class: "entete" }, h("h1", null, "Assistance IA")),
      conso?.simulation && h("p", { class: "info" }, "Mode simulation : aucun appel payant, textes fictifs."),
      conso && barreBudget(conso.budget),
      conso && conso.fournisseurs.choix.length > 1 && h("div", { class: "champ fournisseur-ia" },
        h("label", { for: "fournisseur-ia" }, "Fournisseur d'IA pour ce livre"),
        h("select", {
          id: "fournisseur-ia", disabled: !conso.fournisseurs.ouvert, "aria-describedby": "aide-fournisseur-ia",
          onchange: (/** @type {Event} */ e) => {
            const choix = /** @type {HTMLSelectElement} */ (e.target).value;
            void api("PATCH", `projets/${livre.id}`, { fournisseurIa: choix }).then(() => dire("Fournisseur d'IA modifié pour ce livre."), signaler).finally(recharger);
          },
        }, conso.fournisseurs.choix.map((f) => h("option", { value: f.id, selected: f.id === conso?.fournisseurs.actuel }, f.nom))),
        h("p", { class: "aide", id: "aide-fournisseur-ia" }, conso.fournisseurs.ouvert
          ? "Le budget du livre est en euros : un fournisseur moins cher permet plus de demandes. Les demandes différées ne sont proposées qu'avec le fournisseur par défaut."
          : "Le choix du fournisseur est réservé aux livres payés."),
      ),
      h("section", null,
        h("h2", null, "Livre entier"),
        h("ul", { class: "demandes" },
          demande("faits", "Repérer les affirmations", texte, () => lancer("faits", [{}])),
          demande("coherence", "Chercher les contradictions", texte, () => lancer("coherence")),
          demande("titres", "Proposer dix titres", true, () => lancer("titres", [{}])),
          demande("changement", "Faire un changement partout", texte, () => ouvrirChangement(livre, recharger)),
          h("li", null,
            h("div", null, h("strong", null, "Réviser tout le livre"), h("p", null, "L'IA lit chaque chapitre comme le ferait un éditeur : structure, clarté, rythme, cohérence, et détails superflus à alléger. Rien ne change sans votre accord.")),
            h("button", { class: "discret", disabled: !texte, "aria-label": "Voir le coût : Réviser tout le livre",
              onclick: () => lancer("revision", livre.chapitres.filter((c) => livre.mots(c.id) > 0).slice(0, 50).map((c) => ({ chapitreId: c.id }))) }, "Voir le coût")),
          livre.fiction
            ? demande("bible", "Relever les éléments de la bible", texte, () => lancer("bible", [{}]))
            : demande("citations", "Proposer des preuves dans vos sources", actives.length > 0, () => lancer("citations", actives.slice(0, 50).map((s) => ({ sourceId: s.id })))),
        ),
      ),
      livre.chapitres.length > 0 && h("section", null,
        h("h2", null, "Un chapitre"),
        h("div", { class: "champ" },
          h("label", { for: "chapitre-ia" }, "Chapitre concerné"),
          h("select", { id: "chapitre-ia", onchange: (/** @type {Event} */ e) => { chapitreId = /** @type {HTMLSelectElement} */ (e.target).value; actualiser(); } },
            livre.chapitres.map((c) => h("option", { value: c.id, selected: c.id === chapitreId }, c.titre))),
        ),
        h("ul", { class: "demandes" },
          demande("correction", "Corriger le texte", ecrit, () => lancer("correction", chapitre)),
          demande("revision", "Demander une révision éditoriale", ecrit, () => lancer("revision", chapitre)),
          demande("resume", "Résumer le chapitre", ecrit, () => lancer("resume", chapitre)),
          h("li", null,
            h("div", null, h("strong", null, "Rédiger des sections"), h("p", null, "Dans l'écran « Écrire », panneau « Rédiger ».")),
            h("button", { class: "discret", onclick: () => naviguer(`/livre/${livre.id}/ecrire/${chapitreId}`) }, "Ouvrir le chapitre")),
        ),
      ),
      h("section", null,
        h("h2", null, "Demandes récentes"),
        liste && !liste.length && h("p", { class: "note" }, "Aucune demande pour l'instant."),
        h("ul", { class: "demandes" }, liste?.map((d) =>
          h("li", null,
            h("div", null, h("strong", null, FONCTIONS[d.type]?.titre ?? d.type), h("p", null, `${date(d.creeLe)} · ${STATUTS[d.statut]}${d.differe ? " · En différé" : ""}`)),
            h("div", { class: "actions" },
              d.statut === "en_cours" && h("button", { class: "discret", onclick: () => void annuler(livre.id, d.id).then(charger).catch(signaler) }, "Arrêter"),
              d.statut === "en_cours" && !d.differe && h("button", { class: "discret", onclick: () => ouvrir(d.id) }, "Reprendre"),
              (d.statut === "terminee" || d.statut === "echouee") && h("button", { class: "discret", onclick: () => ouvrir(d.id) }, "Voir le résultat"),
            ),
          ))),
      ),
      conso && conso.parFonction.length > 0 && h("section", null,
        h("h2", null, "Consommation de ce livre"),
        h("p", { class: "note" }, "Coûts réels, essais échoués compris. Un appel sans réponse compte pour son montant maximal, par prudence."),
        h("div", { class: "tableaux" },
          tableau("Par fonction", conso.parFonction.map((l) => ({ ...l, cle: FONCTIONS[l.cle]?.titre ?? AUTRES_FONCTIONS[l.cle] ?? l.cle }))),
          tableau("Par modèle", conso.parModele),
          tableau("Par chapitre", conso.parChapitre.map((l) => ({ ...l, cle: nomChapitre(l.cle) }))),
        ),
      ),
    ];
  });
  element.append(contenu, details);
  recharger();

  return {
    element,
    actualiser(change) {
      if (!change) return;
      if (vueIa !== livre.versionIa) {
        vueIa = livre.versionIa;
        recharger();
      }
      actualiser();
    },
    fermer() {
      ferme = true;
      clearInterval(minuteur);
    },
  };
}
