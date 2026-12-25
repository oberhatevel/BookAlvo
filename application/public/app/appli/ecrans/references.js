// Références : la bible d'un roman, ou les sources et les preuves d'un documentaire.
/** @import { Reference } from "../../src/index.js?v=a6d7f16f1c" */
/** @import { SourceLivre, Vue } from "../types.d.ts" */
/** @import { Livre } from "../livre/livre.js?v=a6d7f16f1c" */
import { trouverCitation } from "../../src/index.js?v=a6d7f16f1c";
import { decrireFait } from "../livre/etat.js?v=a6d7f16f1c";
import { lireSource } from "../livre/importer.js?v=a6d7f16f1c";
import { champ, date, dire, fichier, formulaire, h, nombre, ouvrirDialogue, pluriel, remplir, tenter, zone } from "../noyau/dom.js?v=a6d7f16f1c";
import { lancerIa } from "./assistance.js?v=a6d7f16f1c";
import { champsFait, lireFait } from "./champs-fait.js?v=a6d7f16f1c";
import { sectionPersonnages } from "./personnages.js?v=a6d7f16f1c";

/** @param {Livre} livre @returns {Vue} */
export const references = (livre) => (livre.fiction ? bible(livre) : sources(livre));

/** @param {Livre} livre @param {Reference} r @param {() => void} [modifier] */
function fiche(livre, r, modifier) {
  const faits = r.faits.map(decrireFait);
  return h("li", null,
    h("p", null, r.type === "extrait" ? `« ${r.contenu} »` : r.contenu, r.localisation?.page !== undefined && h("small", null, ` Page ${r.localisation.page}`)),
    faits.filter((f) => f !== r.contenu).map((f) => h("small", null, f)),
    h("div", { class: "actions" },
      r.statut === "proposee" && h("button", { class: "lien", onclick: () => tenter(() => { livre.moteur.confirmerReference(r.id); livre.change(); }) }, "Confirmer"),
      modifier && h("button", { class: "lien", onclick: modifier }, "Modifier"),
      h("button", { class: "lien danger", onclick: () => tenter(() => { livre.moteur.retirerReference(r.id); livre.change(); dire("Élément retiré. Les passages concernés sont à réexaminer."); }) }, "Retirer"),
    ),
  );
}

// --- Fiction -------------------------------------------------------------------

const TYPES = /** @type {const} */ ({ fiche: "Personnage ou lieu", evenement: "Événement", regle: "Règle du monde" });
const TITRES = { fiche: "Personnages et lieux", evenement: "Événements", regle: "Règles du monde" };

/** @param {Livre} livre @returns {Vue} */
function bible(livre) {
  /** @param {Reference} [edite] */
  const editer = (edite) => ouvrirDialogue({ titre: edite ? "Modifier l'élément" : "Nouvel élément", large: true }, (fermer) =>
    formulaire({
      libelle: "Enregistrer",
      annuler: fermer,
      envoyer: (d) => {
        const premier = lireFait(d);
        const faits = [premier, ...(edite ? edite.faits.slice(1) : [])];
        const contenu = (d["contenu"] ?? "").trim() || decrireFait(premier);
        // L'auteur a saisi lui-même l'élément : sa saisie vaut confirmation.
        if (edite) livre.moteur.modifierReference(edite.id, { contenu, faits });
        else livre.moteur.ajouterReference(livre.id, { type: /** @type {keyof typeof TYPES} */ (d["type"]), contenu, faits, statut: "confirmee" });
        livre.change();
        fermer();
      },
    },
      !edite && h("div", { class: "champ" },
        h("label", { for: "type-fiche" }, "Catégorie"),
        h("select", { id: "type-fiche", name: "type" }, Object.entries(TYPES).map(([v, l]) => h("option", { value: v }, l)))),
      champsFait(livre, { reference: true, fait: edite?.faits[0] }),
      champ({ libelle: "Description", nom: "contenu", lignes: 3, max: 100000, valeur: edite?.contenu ?? "", aide: "Facultatif. Transmise à l'IA lorsqu'elle rédige." }),
    ));

  const element = h("main", { class: "page" });
  const actualiser = zone(element, () => {
    const toutes = livre.moteur.references(livre.id).filter((r) => r.statut !== "retiree");
    const proposees = toutes.filter((r) => r.statut === "proposee");
    const fiches = toutes.filter((r) => r.statut === "confirmee");
    return [
      h("div", { class: "entete" },
        h("h1", null, "Bible"),
        h("div", { class: "actions" },
          h("button", { onclick: () => editer() }, "Ajouter un élément"),
          h("button", { class: "discret", onclick: () => lancerIa(livre, { type: "bible", etapes: [{}] }) }, "Relever dans mon texte avec l'IA"),
        ),
      ),
      sectionPersonnages(livre),
      h("h2", null, "Faits établis"),
      h("p", { class: "note" }, "Ce que le récit établit et que vos chapitres doivent respecter. Ces éléments servent aux contrôles de cohérence."),
      proposees.length > 0 && h("section", null,
        h("h2", null, "Propositions à confirmer"),
        h("p", { class: "note" }, "Elles ne servent à aucun contrôle avant votre confirmation."),
        h("ul", { class: "fiches" }, proposees.map((r) => fiche(livre, r, () => editer(r)))),
      ),
      !toutes.length && h("div", { class: "vide" },
        h("p", null, "Notez ici ce qui est établi dans votre récit : « Léa a 32 ans en 2020 », « la magie est interdite à Orne depuis 1890 ». Vos chapitres y seront comparés.")),
      /** @type {(keyof typeof TYPES)[]} */ (Object.keys(TYPES)).map((type) => {
        const liste = fiches.filter((r) => r.type === type);
        return liste.length > 0 && h("section", null, h("h2", null, TITRES[type]), h("ul", { class: "fiches" }, liste.map((r) => fiche(livre, r, () => editer(r)))));
      }),
    ];
  });
  return { element, actualiser: (contenu) => contenu && actualiser() };
}

// --- Documentaire ----------------------------------------------------------------

/** @param {Livre} livre @returns {Vue} */
function sources(livre) {
  /** @type {string | undefined} */
  let choisie;
  /** @type {ReturnType<typeof lecteur> | undefined} */
  let ouvert;
  const element = h("main", { class: "atelier sources" });
  const actives = () => livre.sources.filter((s) => s.statut !== "retiree");
  const courante = () => actives().find((s) => s.id === choisie) ?? actives()[0];

  /** @param {string} id */
  const choisir = (id) => {
    choisie = id;
    actualiser();
  };
  /** @param {File} f */
  const importer = async (f) => choisir(livre.ajouterSource(f.name.replace(/\.[^.]+$/, "").slice(0, 250) || "Document", await lireSource(f)).id);
  const coller = () => ouvrirDialogue({ titre: "Coller un texte" }, (fermer) =>
    formulaire({
      libelle: "Ajouter la source",
      annuler: fermer,
      envoyer: ({ nom = "", texte = "" }) => {
        if (!texte.trim()) throw new Error("Le texte est vide.");
        if (texte.length > 1_400_000) throw new Error("Texte trop long : découpez-le.");
        choisir(livre.ajouterSource(nom.trim(), { texte }).id);
        fermer();
      },
    },
      champ({ libelle: "Nom de la source", nom: "nom", requis: true, max: 255, aide: `Ex. : Entretien du ${date(new Date().toISOString())}` }),
      champ({ libelle: "Texte", nom: "texte", lignes: 10, requis: true }),
    ));

  const liste = h("ul", { class: "menu" });
  const navigation = h("nav", { class: "colonne", "aria-label": "Sources" },
    h("h1", null, "Sources"),
    liste,
    fichier({ libelle: "Ajouter une source", accepte: ".pdf,.docx,.txt,.md", choisir: importer }),
    h("button", { class: "discret", onclick: coller }, "Coller un texte"),
    h("p", { class: "note" }, "PDF, Word ou texte. Le fichier est lu sur votre ordinateur : seul son texte est enregistré."),
  );
  const vide = h("section", { class: "lecture" }, h("div", { class: "vide" }, h("p", null, "Ajoutez un document pour retrouver les passages qui soutiennent votre texte.")));
  const actualiserListe = zone(liste, () => {
    const source = courante();
    return actives().map((s) => h("li", null, h("button", { "aria-current": String(s === source), onclick: () => choisir(s.id) }, s.nom)));
  });

  function actualiser() {
    actualiserListe();
    const source = courante();
    if (ouvert?.id !== source?.id || !element.hasChildNodes()) {
      ouvert?.fermer();
      ouvert = source && lecteur(source.id);
      element.replaceChildren(navigation, ...(ouvert ? [ouvert.lecture, ouvert.preuves] : [vide]));
    }
    ouvert?.actualiser();
  }

  /** Le texte d'une source et ses preuves. @param {string} id */
  function lecteur(id) {
    const source = () => /** @type {SourceLivre} */ (livre.sources.find((s) => s.id === id));
    const texte = source().texte;
    let visible = 60_000;
    let selection = "";
    const siennes = () => livre.moteur.references(livre.id).filter((r) => r.sourceId === id && r.statut !== "retiree");

    const extraire = () => {
      const extrait = selection;
      ouvrirDialogue({ titre: "Nouvelle preuve", large: true }, (fermer) => [
        h("blockquote", null, extrait),
        trouverCitation(texte, extrait).length > 1 && h("p", { class: "note" }, "Cet extrait apparaît plusieurs fois : aucune page ne sera indiquée. Allongez la sélection pour la préciser."),
        formulaire({
          libelle: "Enregistrer la preuve",
          annuler: fermer,
          envoyer: (d) => {
            livre.moteur.ajouterReference(livre.id, { type: "extrait", contenu: extrait, sourceId: id, faits: [lireFait(d)], statut: "confirmee" });
            livre.change();
            fermer();
          },
        }, h("p", null, "Que prouve cet extrait ?"), champsFait(livre, { reference: true })),
      ]);
    };
    const retirer = () => ouvrirDialogue({ titre: `Retirer « ${source().nom} » ?` }, (fermer) => [
      h("p", null, "Son texte sera effacé et ses preuves retirées. Les affirmations qui s'y appuient seront à réexaminer."),
      formulaire({ danger: true, libelle: "Retirer la source", annuler: fermer, envoyer: () => { fermer(); livre.retirerSource(id); } }),
    ]);

    const utiliser = h("button", { disabled: true, onmousedown: (/** @type {Event} */ e) => e.preventDefault(), onclick: extraire }, "Utiliser la sélection comme preuve");
    const zoneTexte = h("div", { class: "texte-source" });
    const suite = h("div", { style: "display: contents" });
    // Le texte n'est redessiné que si ses preuves changent : la sélection de l'auteur est gardée.
    const actualiserTexte = zone(zoneTexte, () => {
      const reperes = siennes().flatMap((r) => (r.localisation ? [r.localisation] : [])).sort((a, b) => a.debut - b.debut);
      /** @type {HTMLElement[]} */
      const morceaux = [];
      let position = 0;
      for (const { debut, fin } of reperes) {
        if (debut < position || debut > visible) continue;
        morceaux.push(h("span", null, texte.slice(position, debut)), h("mark", null, texte.slice(debut, fin)));
        position = fin;
      }
      morceaux.push(h("span", null, texte.slice(position, Math.max(visible, position))));
      return morceaux;
    }, () => `${visible} ${siennes().map((r) => `${r.id}:${r.version}`).join()}`);
    const actualiserSuite = () => remplir(suite, visible < texte.length
      && h("button", { class: "discret", onclick: () => { visible += 100_000; actualiserTexte(); actualiserSuite(); } }, `Afficher la suite (${nombre(texte.length - visible)} caractères)`));
    actualiserSuite();

    const observer = () => {
      const s = getSelection();
      selection = s?.rangeCount && zoneTexte.contains(s.getRangeAt(0).commonAncestorContainer) ? s.toString().trim() : "";
      utiliser.disabled = !selection;
    };
    document.addEventListener("selectionchange", observer);

    const lecture = h("section", { class: "lecture" },
      h("div", { class: "entete" },
        h("div", null, h("h2", null, source().nom), h("small", null, `${source().statut === "partielle" ? "Texte lu en partie" : "Texte lu"} · ${nombre(texte.length)} caractères`)),
        h("div", { class: "actions" }, utiliser,
          h("button", { class: "discret", onclick: () => lancerIa(livre, { type: "citations", etapes: [{ sourceId: id }] }) }, "Proposer des preuves avec l'IA")),
      ),
      zoneTexte, suite,
    );
    const preuves = h("aside", { class: "colonne" });
    const actualiserPreuves = zone(preuves, () => {
      const liste = siennes();
      return [
        h("h2", null, pluriel(liste.length, "preuve")),
        !liste.length && h("p", { class: "note" }, "Sélectionnez une phrase dans le document pour en faire une preuve."),
        h("ul", { class: "fiches" }, liste.map((r) => fiche(livre, r))),
        h("label", { class: "interrupteur" },
          h("input", { type: "checkbox", checked: source().publique, onchange: (/** @type {Event} */ e) => livre.rendrePublique(id, /** @type {HTMLInputElement} */ (e.target).checked) }),
          h("span", null, "Citer cette source dans le livre", h("small", null, "Son nom apparaîtra en note de bas de page dans l'export Word.")),
        ),
        h("button", { class: "lien danger", onclick: retirer }, "Retirer la source"),
      ];
    });
    return {
      id, lecture, preuves,
      actualiser() {
        actualiserTexte();
        actualiserPreuves();
      },
      fermer: () => document.removeEventListener("selectionchange", observer),
    };
  }

  actualiser();
  return { element, actualiser: (contenu) => contenu && actualiser(), fermer: () => ouvert?.fermer() };
}
