// Plan : chapitres, import d'un manuscrit, intention du livre.
/** @import { Chapitre, Vue } from "../types.d.ts" */
/** @import { Livre } from "../livre/livre.js" */
import { PARTIES, roleDe } from "../livre/parties.js";
/** @import { Role } from "../livre/parties.js" */
import { lireManuscrit } from "../livre/importer.js";
import { champ, dire, fichier, formulaire, h, ouvrirDialogue, pluriel, signaler, zone } from "../noyau/dom.js";
import { lien } from "../noyau/routeur.js";
import { lancerIa } from "./assistance.js";

/** @type {Record<Chapitre["etat"], string>} */
export const ETATS = { a_rediger: "À rédiger", brouillon: "Brouillon", en_revision: "En révision", valide: "Validé" };

/** @param {Livre} livre @returns {Vue} */
export function plan(livre) {
  /** @param {File} f */
  const importer = async (f) => {
    const chapitres = await lireManuscrit(f);
    for (const c of chapitres) {
      const cree = livre.ajouterChapitre(c.titre);
      if (c.blocs.length) livre.ajouterBlocs(cree.id, c.blocs);
    }
    dire(`${pluriel(chapitres.length, "chapitre importé", "chapitres importés")}.`);
  };

  /** @param {Chapitre} [edite] */
  const editer = (edite) => ouvrirDialogue({ titre: edite ? "Modifier le chapitre" : "Nouveau chapitre" }, (fermer) => [
    formulaire({
      libelle: "Enregistrer",
      annuler: fermer,
      envoyer: ({ titre = "", objectif, etat, resume, citation, citationAuteur }) => {
        if (edite) livre.modifierChapitre(edite.id, { titre: titre.trim(), objectif: objectif?.trim() || null, resume: resume?.trim() || null, citation: citation?.trim() || null, citationAuteur: citation?.trim() ? citationAuteur?.trim() || null : null, etat: /** @type {Chapitre["etat"]} */ (etat) });
        else livre.ajouterChapitre(titre.trim(), objectif?.trim() || null);
        fermer();
      },
    },
      champ({ libelle: "Titre", nom: "titre", requis: true, max: 255, valeur: edite?.titre ?? "" }),
      champ({ libelle: "Ce que le chapitre doit accomplir", nom: "objectif", lignes: 4, max: 10000, valeur: edite?.objectif ?? "" }),
      edite && champ({ libelle: "Citation en tête du chapitre", nom: "citation", lignes: 2, max: 2000, valeur: edite.citation ?? "", aide: "Facultative. Elle paraît sous le titre du chapitre, dans le livre exporté." }),
      edite && champ({ libelle: "Auteur ou source de la citation", nom: "citationAuteur", max: 300, valeur: edite.citationAuteur ?? "" }),
      edite && champ({ libelle: "Résumé du chapitre", nom: "resume", lignes: 4, max: 5000, valeur: edite.resume ?? "", aide: "Écrit par vous ou proposé par l'IA. Il sert de contexte quand l'IA rédige les chapitres suivants." }),
      edite && h("div", { class: "champ" },
        h("label", { for: "etat-chapitre" }, "Avancement"),
        h("select", { id: "etat-chapitre", name: "etat" }, Object.entries(ETATS).map(([v, l]) => h("option", { value: v, selected: v === edite.etat }, l))),
      ),
    ),
    edite && h("button", { class: "lien danger", onclick: () => { fermer(); supprimer(edite); } }, "Supprimer ce chapitre"),
  ]);

  /** Un chapitre vide disparaît ; s'il a du texte, ses paragraphes passent dans les « paragraphes supprimés » du chapitre voisin. @param {Chapitre} c */
  const supprimer = (c) => {
    const mots = livre.mots(c.id);
    const hote = livre.chapitreHote(c.id);
    const aDuTexte = !livre.chapitreVide(c.id);
    ouvrirDialogue({ titre: `Supprimer « ${c.titre} » ?` }, (fermer) => [
      !aDuTexte && h("p", null, "Ce chapitre est vide : il quitte simplement le plan."),
      aDuTexte && !hote && h("p", { class: "attention" }, "C'est le seul chapitre du livre. Ajoutez-en un autre d'abord : son texte y restera récupérable."),
      aDuTexte && hote && h("p", null, `Ce chapitre et son texte (${pluriel(mots, "mot")}) quittent le livre et ses exports. Son plan détaillé, ses mesures d'intensité et son relevé d'interactions sont effacés.`),
      aDuTexte && hote && h("p", null, `Le texte n'est pas détruit : ses paragraphes se retrouvent dans l'historique du chapitre « ${hote.titre} », parmi les paragraphes supprimés, d'où vous pouvez les restaurer un par un.`),
      h("p", { class: "actions" },
        h("button", { class: "detruire", disabled: aDuTexte && !hote, onclick: () => {
          try {
            livre.supprimerChapitre(c.id);
          } catch (e) {
            return signaler(e);
          }
          fermer();
          dire(`Chapitre « ${c.titre} » supprimé.`);
          // Ce qui n'appartenait qu'à ce chapitre ne doit pas rester dans le livre.
          const sans = (/** @type {Record<string, unknown>} */ o) => Object.fromEntries(Object.entries(o ?? {}).filter(([id]) => id !== c.id));
          const p = livre.projet;
          if ([p.plansDetailles, p.intensites, p.interactions].some((o) => o && c.id in o)) {
            void livre.modifierProjet({ plansDetailles: sans(p.plansDetailles), intensites: sans(p.intensites), interactions: sans(p.interactions) }).catch(signaler);
          }
        } }, "Supprimer le chapitre"),
        h("button", { class: "discret", onclick: () => fermer() }, "Annuler")),
    ]);
  };

  const basculer = async () => {
    await livre.enregistrer();
    await livre.modifierProjet({ planValide: !livre.projet.planValideLe });
  };

  const section = h("section");
  // Parties facultatives, hors numérotation des chapitres : chacune une seule fois, rangée à sa place d'usage.
  const parties = () => ouvrirDialogue({ titre: "Ajouter une partie au livre" }, (fermer) => [
    h("p", null, "Ces parties sont facultatives. Elles s'écrivent comme un chapitre, ne sont pas numérotées et paraissent dans les exports sous leur titre."),
    h("ul", { class: "parties-du-livre" }, /** @type {Role[]} */ (Object.keys(PARTIES)).map((role) => {
      const presente = livre.chapitres.some((c) => roleDe(c) === role);
      return h("li", null,
        h("div", null, h("strong", null, PARTIES[role].nom), h("p", null, PARTIES[role].aide, " ", PARTIES[role].fin ? "Placée après le dernier chapitre." : "Placée avant le premier chapitre.")),
        h("button", { class: "discret", disabled: presente, "aria-label": `Ajouter : ${PARTIES[role].nom}`, onclick: () => {
          livre.ajouterPartie(role);
          dire(`${PARTIES[role].nom} ajoutée au plan. Vous pouvez la renommer, la déplacer ou la supprimer comme un chapitre.`);
          fermer();
        } }, presente ? "Déjà dans le livre" : "Ajouter"));
    })),
  ]);

  const actualiser = zone(section, () => {
    const total = livre.chapitres.reduce((n, c) => n + livre.mots(c.id), 0);
    const valide = !!livre.projet.planValideLe;
    return [
      h("div", { class: "entete" }, h("h1", null, "Plan"), h("p", { class: "compte" }, pluriel(total, "mot"))),
      !livre.chapitres.length && h("div", { class: "vide" },
        h("p", null, "Commencez par un premier chapitre, importez un manuscrit, ou complétez l'intention puis demandez une proposition de plan.")),
      h("ol", { class: "chapitres" }, livre.chapitres.map((c, i) =>
        h("li", { class: roleDe(c) && "hors-numero" },
          h("div", null,
            lien(`/livre/${livre.id}/ecrire/${c.id}`, null, c.titre),
            roleDe(c) && h("small", { class: "partie" }, `${PARTIES[/** @type {Role} */ (roleDe(c))].nom} · hors numérotation`),
            c.objectif && h("p", null, c.objectif),
            h("small", null, `${ETATS[c.etat]}, ${pluriel(livre.mots(c.id), "mot")}`),
          ),
          h("div", { class: "actions" },
            h("button", { class: "lien", disabled: i === 0, "aria-label": `Monter ${c.titre}`, onclick: () => livre.deplacerChapitre(c.id, -1) }, "Monter"),
            h("button", { class: "lien", disabled: i === livre.chapitres.length - 1, "aria-label": `Descendre ${c.titre}`, onclick: () => livre.deplacerChapitre(c.id, 1) }, "Descendre"),
            h("button", { class: "lien", "aria-label": `Modifier ${c.titre}`, onclick: () => editer(c) }, "Modifier"),
            h("button", { class: "lien danger", "aria-label": `Supprimer ${c.titre}`, onclick: () => supprimer(c) }, "Supprimer"),
          ),
        ))),
      h("div", { class: "actions" },
        h("button", { class: "discret", onclick: () => editer() }, "Ajouter un chapitre"),
        h("button", { class: "discret", onclick: parties }, "Préface, prologue, conclusion…"),
        fichier({ libelle: "Importer un manuscrit", accepte: ".docx,.txt,.md", choisir: importer }),
        h("button", { class: "discret", onclick: () => lancerIa(livre, { type: "plan" }) }, "Proposer un plan avec l'IA"),
      ),
      livre.chapitres.length > 0 && h("div", { class: "validation" },
        h("p", null, valide ? "Plan validé : l'IA peut rédiger des chapitres. Vous pouvez encore le modifier." : "Validez le plan pour permettre à l'IA de rédiger des chapitres."),
        h("button", { class: valide && "discret", onclick: () => void basculer().catch(signaler) }, valide ? "Rouvrir le plan" : "Valider le plan"),
      ),
    ];
  });

  const b = livre.projet.brief ?? {};
  const intention = h("aside", { class: "intention" },
    h("h2", null, "Intention"),
    formulaire({
      secondaire: true,
      libelle: "Enregistrer l'intention",
      envoyer: async ({ titre, ...brief }) => {
        await livre.modifierProjet({ titre, brief });
        dire("Intention enregistrée.");
      },
    },
      champ({ libelle: "Titre", nom: "titre", requis: true, max: 255, valeur: livre.projet.titre }),
      champ({ libelle: livre.fiction ? "Synopsis" : "Sujet", nom: "sujet", lignes: livre.fiction ? 6 : 3, max: 10000, valeur: b.sujet }),
      champ({ libelle: "Lecteurs visés", nom: "public", max: 1000, valeur: b.public }),
      !livre.fiction && champ({ libelle: "Ce que le lecteur doit en retirer", nom: "objectif", lignes: 2, max: 2000, valeur: b.objectif }),
      champ({ libelle: livre.fiction ? "Point de vue, temps et style" : "Ton", nom: "ton", lignes: 2, max: 2000, valeur: b.ton }),
    ),
  );
  return { element: h("main", { class: "page deux-colonnes" }, section, intention), actualiser: (contenu) => contenu && actualiser() };
}
