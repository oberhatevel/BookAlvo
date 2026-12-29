// Le livre ouvert : barre, onglets, état de l'enregistrement et export.
/** @import { Vue } from "../types.d.ts" */
import { FORMATS_PDF, PAPIERS, cotesCouverture, couvertureComposee, exporterCouverture, exporterEpub, exporterPdf, exporterTexte, exporterWord } from "../livre/exporter.js";
import { adresseImage, envoyerImage, reduire } from "../livre/images.js";
import { api } from "../api.js";
import { canonique } from "../editeur/reconcilier.js";
import { chiffresIsbn } from "../livre/isbn.js";
import { Livre } from "../livre/livre.js";
import { boutonTheme } from "../noyau/theme.js";
import { champ, dire, h, ouvrirDialogue, pluriel, remplir, signaler } from "../noyau/dom.js";
import { BASE, accueil, lien, naviguer } from "../noyau/routeur.js";
import { assistance, lancerIa } from "./assistance.js";
import { ecrire } from "./ecrire.js";
import { plan } from "./plan.js";
import { references } from "./references.js";
import { verifier } from "./verifier.js";

const VUES = { plan, ecrire, references, verifier, assistance };
const CONSIGNES = {
  hors_ligne: "Vos modifications sont gardées sur cet appareil et seront envoyées dès le retour de la connexion, même si vous fermez cette page.",
  session: "Reconnectez-vous dans un autre onglet, puis réessayez ici. Vos modifications sont gardées sur cet appareil.",
  conflit: "Téléchargez votre version si vous voulez la garder : recharger la remplace par la version enregistrée.",
  refuse: "Le serveur a refusé vos dernières modifications. Téléchargez votre texte par précaution.",
};

/**
 * Ouvre un livre dans `racine` et le garde ouvert d'un onglet à l'autre.
 * @param {{ id: string, racine: HTMLElement }} o
 */
export function ecranLivre({ id, racine }) {
  /** @type {Livre | undefined} */
  let livre;
  /** @type {(Vue & { onglet: string }) | undefined} */
  let vue;
  /** @type {{ onglet?: string | undefined, chapitreId?: string | undefined }} */
  let route = {};
  let ferme = false;
  let desabonner = () => {};
  /** @type {(() => void) | undefined} */
  let actualiserCadre;

  /** @param {number} date */
  const quand = (date) => new Date(date).toLocaleString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

  /** Le livre a changé ailleurs depuis le brouillon : l'auteur tranche. @param {import("../types.d.ts").Brouillon} b @returns {Promise<boolean>} */
  const demanderReprise = (b) => new Promise((resoudre) => {
    let choix = false;
    ouvrirDialogue({ titre: "Des modifications non envoyées ont été retrouvées", alaFermeture: () => resoudre(choix) }, (fermer) => [
      h("p", null, `Cet appareil garde des modifications du ${quand(b.date)} qui n'ont pas pu être envoyées. Depuis, le livre a été modifié ailleurs.`),
      h("p", null, "Les reprendre remplace les paragraphes concernés par leur version gardée ici. La version actuelle reste dans l'historique de chaque paragraphe."),
      h("p", { class: "actions" },
        h("button", { onclick: () => { choix = true; fermer(); } }, "Reprendre ces modifications"),
        h("button", { class: "discret", onclick: () => fermer() }, "Les abandonner")),
    ]);
  });

  const quitter = (/** @type {BeforeUnloadEvent} */ e) => {
    livre?.vider();
    if (livre?.enAttente) e.preventDefault();
  };
  const masquer = () => {
    if (!document.hidden || !livre) return;
    livre.vider();
    livre.garderBrouillon();
    if (livre.enAttente) void livre.enregistrer().catch(() => {});
  };
  // Retour sur l'onglet : si le livre a changé sur un autre appareil et que rien n'attend ici, il est rechargé.
  let verifieLe = Date.now();
  const CHAMPS = /** @type {const} */ (["titre", "brief", "blocNotes", "personnages", "plansDetailles", "intensites", "interactions", "dictionnaire", "couverture", "edition", "planValideLe"]);
  const revenir = () => {
    const l = livre;
    if (document.hidden || !l || l.enAttente || Date.now() - verifieLe < (l.depuisCopie ? 0 : 15_000)) return;
    verifieLe = Date.now();
    void api("GET", "projets").then((/** @type {import("../types.d.ts").ResumeProjet[]} */ liste) => {
      const serveur = liste.find((p) => p.id === l.id);
      if (!serveur || livre !== l || l.enAttente || document.querySelector("dialog[open]")) return;
      if (serveur.revision === l.revision && CHAMPS.every((c) => canonique(serveur[c]) === canonique(l.projet[c]))) {
        // La copie de l'appareil était à jour : le livre continue, en ligne.
        if (l.depuisCopie) { l.depuisCopie = undefined; actualiserCadre?.(); }
        return;
      }
      dire(l.depuisCopie ? "La connexion est revenue : ce livre avait changé ailleurs, il vient d'être rechargé." : "Ce livre a été modifié sur un autre appareil : il vient d'être rechargé.");
      recharger();
    }, () => {});
  };
  // Retour du réseau : ce qui attend part aussitôt ; sinon on vérifie que la copie ouverte est toujours la bonne.
  const reseau = () => {
    if (livre?.enAttente) void livre.enregistrer().catch(() => {});
    else revenir();
  };
  addEventListener("online", reseau);
  const fermerPage = () => livre?.garderBrouillon();
  addEventListener("pagehide", fermerPage);
  addEventListener("beforeunload", quitter);
  document.addEventListener("visibilitychange", masquer);
  document.addEventListener("visibilitychange", revenir);
  addEventListener("focus", revenir);

  function ouvrir() {
    remplir(racine, h("p", { class: "attente" }, "Ouverture du livre…"));
    Livre.ouvrir(id, demanderReprise).then((l) => {
      if (ferme) return;
      livre = l;
      cadre(l);
      afficher();
    }, (/** @type {Error} */ e) => {
      if (!ferme) remplir(racine, h("main", { class: "page" }, h("h1", null, "Livre indisponible"), h("p", null, e.message), lien("/", null, "Revenir à vos livres")));
    });
  }

  function recharger() {
    desabonner();
    vue?.fermer?.();
    vue = undefined;
    // Recharger après un conflit, c'est renoncer à sa version : son brouillon ne doit pas revenir.
    const abandon = livre?.sauvegarde.etat === "conflit" ? livre.abandonnerBrouillon() : undefined;
    livre?.fermer();
    livre = undefined;
    void Promise.resolve(abandon).then(ouvrir);
  }

  /** @param {Livre} l */
  function cadre(l) {
    const base = `/livre/${l.id}`;
    const titre = h("p", { class: "titre-livre" });
    const pastille = h("span", { class: "pastille" });
    const sauvegarde = h("p", { class: "sauvegarde", role: "status" });
    const alerte = h("div", { style: "display: contents" });
    const retrouve = h("p", { class: "info retrouve", role: "status", hidden: true });
    const copie = h("p", { class: "info copie-locale", role: "status", hidden: true });
    const zoneVue = h("div", { style: "display: contents" });
    let heure = "";
    let etatVu = l.sauvegarde.etat;
    let contenuVu = l.contenu;
    let messageVu = "";

    const logo = accueil();
    logo.addEventListener("click", (e) => {
      if ("message" in l.sauvegarde && !confirm("Vos dernières modifications ne sont pas enregistrées. Quitter quand même ?")) e.preventDefault();
    }, true);
    /** @type {Record<string, HTMLAnchorElement>} */
    const onglets = {
      plan: lien(`${base}/plan`, null, "Plan"),
      ecrire: lien(`${base}/ecrire`, null, "Écrire"),
      references: lien(`${base}/references`, null, l.fiction ? "Bible" : "Sources"),
      verifier: lien(`${base}/verifier`, null, "Contrôle", pastille),
      assistance: lien(`${base}/assistance`, null, "Assistance IA"),
    };

    const actualiser = () => {
      const { etat } = l.sauvegarde;
      if (etat !== etatVu && etat === "enregistre") heure = new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }).replace(":", "\u00a0h\u00a0");
      etatVu = etat;
      titre.textContent = l.projet.titre;
      sauvegarde.className = `sauvegarde ${etat}`;
      sauvegarde.textContent = etat === "enregistre" ? `Enregistré${heure ? ` à ${heure}` : ""}`
        : etat === "en_attente" || etat === "en_cours" ? "Enregistrement…" : "Enregistrement impossible";
      const aTraiter = l.moteur.aTraiter(l.id).length;
      pastille.hidden = !aTraiter;
      pastille.textContent = String(aTraiter);
      pastille.setAttribute("aria-label", `${aTraiter} à traiter`);
      for (const [nom, a] of Object.entries(onglets)) {
        a.classList.toggle("active", nom === route.onglet);
        if (nom === route.onglet) a.setAttribute("aria-current", "page");
        else a.removeAttribute("aria-current");
      }

      const s = l.sauvegarde;
      const message = "message" in s ? `${s.etat} ${s.message}` : "";
      if (message !== messageVu) {
        messageVu = message;
        remplir(alerte, "message" in s && h("div", { class: "alerte", role: "alert" },
          h("p", null, h("strong", null, s.message), ` ${CONSIGNES[s.etat]}`),
          s.etat !== "conflit" && h("button", { onclick: () => void l.enregistrer().catch(() => {}) }, "Réessayer"),
          s.etat === "session" && h("a", { class: "bouton discret", href: BASE, target: "_blank", rel: "noreferrer" }, "Se reconnecter"),
          h("button", { class: "discret", onclick: () => exporterTexte(l) }, "Télécharger mon texte"),
          s.etat === "conflit" && h("button", { class: "discret", onclick: recharger }, "Recharger le livre"),
        ));
      }
      if (l.retrouve && etat === "enregistre") l.retrouve = undefined;
      copie.hidden = !l.depuisCopie;
      if (l.depuisCopie) copie.textContent = `Hors connexion : vous travaillez sur la copie de ce livre gardée sur cet appareil le ${quand(l.depuisCopie)}. Vos modifications y restent et partiront au retour du réseau. L'IA, l'orthographe, les images et les sources attendent la connexion.`;
      retrouve.hidden = !l.retrouve || "message" in s || !!l.depuisCopie;
      if (l.retrouve) retrouve.textContent = `Des modifications du ${quand(l.retrouve.date)}, gardées sur cet appareil, ont été retrouvées. Elles sont en cours d'enregistrement.`;
    };
    actualiserCadre = actualiser;

    desabonner = l.abonner(() => {
      actualiser();
      const change = contenuVu !== l.contenu;
      contenuVu = l.contenu;
      vue?.actualiser?.(change);
    });

    remplir(racine, h("div", { class: "livre" },
      h("header", { class: "barre" },
        logo, titre,
        h("nav", { class: "onglets" }, Object.values(onglets)),
        sauvegarde,
        boutonTheme(),
        h("button", { class: "discret", onclick: () => exporter(l) }, "Exporter"),
      ),
      alerte, copie, retrouve, zoneVue,
    ));
    montrer = (v) => remplir(zoneVue, v);
    actualiser();
  }
  /** @type {(v: HTMLElement) => void} */
  let montrer = () => {};

  function afficher() {
    if (!livre || ferme) return;
    const { onglet, chapitreId } = route;
    if (!onglet || !(onglet in VUES)) {
      const premier = livre.chapitres[0];
      return naviguer(premier ? `/livre/${livre.id}/ecrire/${premier.id}` : `/livre/${livre.id}/plan`, { remplacer: true });
    }
    try {
      if (vue?.onglet !== onglet) {
        vue?.fermer?.();
        vue = undefined;
        // Les dernières frappes rejoignent le moteur avant que l'écran suivant ne le lise.
        livre.vider();
        vue = { ...VUES[/** @type {keyof typeof VUES} */ (onglet)](livre), onglet };
        montrer(vue.element);
        scrollTo(0, 0);
      }
      actualiserCadre?.();
      vue.aller?.(chapitreId);
    } catch (e) {
      // Jamais de page vide : l'auteur voit ce qui s'est passé et peut le transmettre.
      console.error(e);
      try { vue?.fermer?.(); } catch { /* l'écran était déjà en défaut */ }
      vue = undefined;
      actualiserCadre?.();
      montrer(ecranEnDefaut(e));
    }
  }

  ouvrir();
  return {
    id,
    /** @param {string} [onglet] @param {string} [chapitreId] */
    aller(onglet, chapitreId) {
      route = { onglet, chapitreId };
      afficher();
    },
    fermer() {
      ferme = true;
      removeEventListener("beforeunload", quitter);
      removeEventListener("pagehide", fermerPage);
      removeEventListener("online", reseau);
      document.removeEventListener("visibilitychange", masquer);
      document.removeEventListener("visibilitychange", revenir);
      removeEventListener("focus", revenir);
      desabonner();
      vue?.fermer?.();
      livre?.fermer();
    },
  };
}

/**
 * Remplace un écran qui n'a pas pu s'afficher. Le détail ne contient que le message et les lignes de code en cause.
 * @param {unknown} erreur
 */
function ecranEnDefaut(erreur) {
  const e = erreur instanceof Error ? erreur : new Error(String(erreur));
  const lieux = (e.stack ?? "").split("\n").filter((l) => /\.js/.test(l)).slice(0, 6)
    .map((l) => l.trim().replace(/https?:\/\/[^/]+/g, "").replace(/\?v=[0-9a-f]+/g, ""));
  const detail = [`${e.name} : ${e.message}`.slice(0, 300), ...lieux].join("\n");
  return h("main", { class: "page" },
    h("h1", null, "Cet écran n'a pas pu s'afficher"),
    h("p", null, "Votre livre n'est pas touché : ce qui était enregistré le reste. Rechargez la page pour continuer."),
    h("p", { class: "actions" },
      h("button", { onclick: () => location.reload() }, "Recharger la page"),
      h("button", { class: "discret", onclick: () => void navigator.clipboard?.writeText(detail).then(() => dire("Détail copié.")) }, "Copier le détail")),
    h("p", { class: "note" }, "Détail technique, à transmettre pour corriger le défaut :"),
    h("pre", { class: "detail-erreur" }, detail),
  );
}

/** @param {Livre} livre */
function exporter(livre) {
  livre.vider();
  const restants = livre.moteur.aTraiter(livre.id).length;
  const vides = livre.chapitres.filter((c) => !livre.mots(c.id)).length;
  const mots = livre.chapitres.reduce((n, c) => n + livre.mots(c.id), 0);
  const notes = livre.sources.filter((s) => s.publique && s.statut !== "retiree").length;
  const avertissements = [
    restants > 0 && `${pluriel(restants, "affirmation reste", "affirmations restent")} à traiter dans « Contrôle ».`,
    vides > 0 && `${pluriel(vides, "chapitre est vide", "chapitres sont vides")}.`,
    !livre.fiction && !notes && "Aucune source n'est rendue publique : le document n'aura pas de notes de bas de page.",
  ].filter((a) => a !== false);
  const edition = livre.projet.edition ?? {};
  const auteur = champ({ libelle: "Nom d'auteur sur la page de titre (facultatif)", nom: "auteur", valeur: edition.auteur ?? localStorage.getItem("bookalvo.auteur") ?? "", max: 120 });
  // Publication : ce que l'auteur déclare, repris tel quel dans la page de mentions et sur la couverture à plat.
  const saisies = {
    isbnPapier: champ({ libelle: "ISBN du livre imprimé", nom: "isbnPapier", valeur: edition.isbnPapier ?? "", max: 20, aide: "Treize chiffres, délivrés par l'AFNIL. Il donne le code-barres de la quatrième de couverture." }),
    isbnNumerique: champ({ libelle: "ISBN du livre numérique", nom: "isbnNumerique", valeur: edition.isbnNumerique ?? "", max: 20 }),
    depotLegal: champ({ libelle: "Dépôt légal", nom: "depotLegal", valeur: edition.depotLegal ?? "", max: 60, aide: "Par exemple : mars 2027." }),
    imprimeur: champ({ libelle: "Imprimeur : nom et adresse", nom: "imprimeur", valeur: edition.imprimeur ?? "", max: 300 }),
    prix: champ({ libelle: "Prix du livre imprimé", nom: "prix", valeur: edition.prix ?? "", max: 30, aide: "Par exemple : 14,90 €." }),
    quatrieme: champ({ libelle: "Texte de la quatrième de couverture", nom: "quatrieme", valeur: edition.quatrieme ?? "", max: 2000, lignes: 5 }),
    pages: champ({ libelle: "Nombre de pages du livre imprimé", nom: "pages", type: "number", valeur: edition.pages ?? "", aide: "Celui du PDF intérieur, pages blanches comprises. Il fixe la largeur du dos." }),
  };
  /** @param {keyof typeof saisies | "auteur"} nom */
  const saisi = (nom) => /** @type {HTMLInputElement | HTMLTextAreaElement} */ ((nom === "auteur" ? auteur : saisies[nom]).querySelector("input, textarea")).value.trim();
  const papier = h("select", { id: "papier" }, Object.entries(PAPIERS).map(([valeur, nom]) => h("option", { value: valeur, selected: Number(valeur) === (edition.papier ?? 0.0572) }, nom)));
  const cotes = h("p", { class: "note", "aria-live": "polite" });
  /** @returns {import("../types.d.ts").Edition} */
  const declare = () => ({
    auteur: saisi("auteur") || null, isbnPapier: saisi("isbnPapier") || null, isbnNumerique: saisi("isbnNumerique") || null, depotLegal: saisi("depotLegal") || null,
    imprimeur: saisi("imprimeur") || null, prix: saisi("prix") || null, quatrieme: saisi("quatrieme") || null,
    pages: Math.round(Number(saisi("pages"))) || null, papier: Number(papier.value), fondPerdu: edition.fondPerdu ?? 3,
  });
  const direCotes = () => {
    const e = declare();
    const c = cotesCouverture(/** @type {Livre} */ ({ projet: { edition: e } }), formatChoisi());
    const mm = (/** @type {number} */ n) => String(n).replace(".", ",");
    const invalide = [e.isbnPapier, e.isbnNumerique].some((i) => i && !chiffresIsbn(i));
    cotes.textContent = (e.pages ? `Dos : ${mm(c.dos)} mm. Couverture à plat : ${mm(c.total[0])} × ${mm(c.total[1])} mm, fonds perdus de ${mm(c.fond)} mm compris.${c.dos < 8 ? " Dos trop étroit pour un titre : il restera uni." : ""}` : "Indiquez le nombre de pages pour calculer le dos.")
      + (invalide ? " Un ISBN saisi n'est pas valide : vérifiez ses treize chiffres." : "");
  };
  const publication = h("details", { class: "publication" },
    h("summary", null, "Publication : mentions légales et impression"),
    h("p", { class: "note" }, "Tout est facultatif. Ces informations sont reprises telles quelles : BookAlvo ne vérifie ni l'ISBN auprès de l'AFNIL, ni vos obligations légales."),
    saisies.isbnPapier, saisies.isbnNumerique, saisies.depotLegal, saisies.imprimeur, saisies.prix, saisies.quatrieme, saisies.pages,
    h("div", { class: "champ" }, h("label", { for: "papier" }, "Papier de l'intérieur"), papier), cotes);
  publication.addEventListener("input", direCotes);
  const format = h("div", { class: "champ" }, h("label", { for: "format-pdf" }, "Format du PDF"),
    h("select", { id: "format-pdf" }, Object.entries(FORMATS_PDF).map(([valeur, nom]) => h("option", { value: valeur }, nom))));
  const formatChoisi = () => /** @type {keyof typeof FORMATS_PDF} */ (/** @type {HTMLSelectElement} */ (format.querySelector("select")).value);
  format.addEventListener("change", () => direCotes());
  direCotes();
  const image = h("input", { type: "file", id: "image-couverture", accept: "image/jpeg,image/png,image/webp", "aria-label": "Image de couverture (JPEG, PNG ou WebP)" });
  // L'image choisie est réduite, envoyée et gardée avec le livre : elle sera reprise aux exports suivants.
  image.onchange = () => {
    const fichier = image.files?.[0];
    if (!fichier) return;
    image.disabled = true;
    void reduire(fichier, 1600, 2400).then((blob) => envoyerImage(livre.id, "couverture", blob))
      .then(({ id }) => livre.modifierProjet({ couverture: { imageId: id, creeLe: new Date().toISOString() } }))
      .then(() => dire("Image de couverture enregistrée avec le livre."), signaler)
      .finally(() => { image.disabled = false; image.value = ""; dessinerCouverture(); });
  };
  const indications = h("input", { type: "text", id: "indications-couverture", maxlength: 300, placeholder: "Par exemple : bord de mer, tons chauds, style épuré" });
  const apercu = h("div", { class: "apercu-couverture" });
  /** @type {"composee" | "image" | "ia"} */
  let choix = livre.projet.couverture?.imageId ? "image" : livre.projet.couverture?.svg ? "ia" : "composee";
  const montrerApercu = () => {
    const svg = livre.projet.couverture?.svg;
    const importee = livre.projet.couverture?.imageId;
    remplir(apercu);
    if (choix === "image" && importee) remplir(apercu, h("img", { src: adresseImage(livre.id, importee), alt: "Image de couverture enregistrée" }));
    if (choix !== "ia" || !svg) return;
    void couvertureComposee(livre.projet.titre, /** @type {HTMLInputElement} */ (auteur.querySelector("input")).value, svg).then((blob) => {
      const vue = h("img", { src: URL.createObjectURL(blob), alt: `Couverture : ${livre.projet.couverture?.description ?? livre.projet.titre}` });
      vue.onload = () => URL.revokeObjectURL(vue.src);
      remplir(apercu, vue);
    }, signaler);
  };
  /** @param {typeof choix} valeur @param {string} nom @param {import("../noyau/dom.js").Enfant} [detail] */
  const option = (valeur, nom, detail) => {
    const radio = h("input", { type: "radio", name: "couverture", value: valeur, checked: choix === valeur, onchange: () => { choix = valeur; dessinerCouverture(); } });
    return h("div", { class: "option-couverture" }, h("label", null, radio, h("span", null, nom)), choix === valeur && detail);
  };
  // L'IA qui dessine : celle du livre, au choix entre les fournisseurs proposés (livres payés).
  /** @type {{ actuel: string, choix: { id: string, nom: string }[], ouvert: boolean } | undefined} */
  let fournisseurs;
  const lireFournisseurs = () => api("GET", `projets/${livre.id}/consommation`).then((c) => { fournisseurs = c.fournisseurs; dessinerCouverture(); }, () => {});
  const dessinateur = () => fournisseurs && fournisseurs.choix.length > 1 && h("div", { class: "champ" },
    h("label", { for: "ia-couverture" }, "Illustration dessinée par"),
    h("select", { id: "ia-couverture", disabled: !fournisseurs.ouvert, "aria-describedby": "aide-ia-couverture",
      onchange: (/** @type {Event} */ e) => void api("PATCH", `projets/${livre.id}`, { fournisseurIa: /** @type {HTMLSelectElement} */ (e.target).value })
        .then(() => dire("IA modifiée pour ce livre."), signaler).finally(lireFournisseurs) },
      fournisseurs.choix.map((f) => h("option", { value: f.id, selected: f.id === fournisseurs?.actuel }, f.nom))),
    h("p", { class: "note", id: "aide-ia-couverture" }, fournisseurs.ouvert
      ? "Ce choix vaut pour toutes les demandes d'IA de ce livre, pas seulement la couverture. Il se change aussi dans « Assistance IA »."
      : "Le choix de l'IA est réservé aux livres payés."));
  const couverture = h("fieldset", { class: "choix-couverture" });
  function dessinerCouverture() {
    remplir(couverture,
      h("legend", null, "Couverture"),
      option("composee", "Composée avec le titre et le nom d'auteur"),
      option("image", "Importer une image", [apercu, image, h("p", { class: "note" }, "Format portrait conseillé (1 600 × 2 400 px). L'image est réduite si besoin, puis conservée avec le livre. Elle remplace l'illustration de l'IA.")]),
      option("ia", "Générer une illustration par IA", [
        choix === "ia" && apercu,
        dessinateur(),
        h("div", { class: "champ" }, h("label", { for: "indications-couverture" }, "Indications pour l'IA (facultatif)"), indications),
        h("button", { class: "discret", type: "button", onclick: () => { fermerExport?.(); lancerIa(livre, { type: "couverture", etapes: [{ indications: indications.value.trim() }] }); } },
          livre.projet.couverture?.svg ? "Générer une autre illustration" : "Générer l'illustration"),
        h("p", { class: "note" }, "L'IA dessine une illustration stylisée, pas une photographie. Le coût s'affiche avant l'envoi. Le titre et le nom d'auteur sont composés par-dessus."),
      ]),
    );
    montrerApercu();
  }
  dessinerCouverture();
  void lireFournisseurs();
  /** @type {(() => void) | undefined} */
  let fermerExport;
  const options = () => {
    const nom = /** @type {HTMLInputElement} */ (auteur.querySelector("input")).value.trim();
    localStorage.setItem("bookalvo.auteur", nom);
    return { auteur: nom, couverture: choix, format: formatChoisi() };
  };
  /** Garde les déclarations avec le livre avant tout export. */
  const garder = async () => {
    const e = declare();
    const cles = /** @type {(keyof typeof e)[]} */ (Object.keys(e));
    if (cles.some((c) => (e[c] ?? null) !== (livre.projet.edition?.[c] ?? (c === "papier" ? 0.0572 : c === "fondPerdu" ? 3 : null)))) await livre.modifierProjet({ edition: e });
  };
  const nomsDeSections = h("input", { type: "checkbox" });
  ouvrirDialogue({ titre: "Exporter le livre" }, (fermer) => [
    (fermerExport = fermer, null),
    h("p", null, `${livre.projet.titre} · ${pluriel(livre.chapitres.length, "chapitre")} · ${pluriel(mots, "mot")}, dans leur état actuel.`),
    avertissements.length > 0 && h("div", { class: "attention" }, h("p", null, "À savoir avant l'export :"), h("ul", { class: "puces" }, avertissements.map((a) => h("li", null, a)))),
    h("div", { class: "actions" },
      h("button", {
        onclick: () => void exporterWord(livre).then(() => {
          dire(restants ? "Document Word créé, avec des affirmations encore à traiter." : "Document Word créé.");
          fermer();
        }, signaler),
      }, "Créer le document Word"),
      h("button", { class: "discret", onclick: () => { exporterTexte(livre, { sections: nomsDeSections.checked }); fermer(); } }, "Créer un fichier texte"),
    ),
    h("label", { class: "interrupteur" }, nomsDeSections, h("span", null, "Fichier texte : écrire le nom des sections", h("small", null, "À la place de « *** », chaque section du plan détaillé est précédée de son numéro et de son titre."))),
    h("h3", null, "Livre numérique et PDF"),
    auteur, couverture, format, publication,
    h("div", { class: "actions" },
      h("button", {
        class: "discret", onclick: () => void garder().then(() => exporterEpub(livre, options())).then(() => { dire("Livre numérique EPUB créé."); fermer(); }, signaler),
      }, "Créer l'EPUB"),
      h("button", {
        class: "discret", onclick: () => void garder().then(() => exporterPdf(livre, options())).then(() => { dire("Dans la fenêtre d'impression, choisissez « Enregistrer au format PDF »."); fermer(); }, signaler),
      }, "Mettre en page pour le PDF"),
      h("button", {
        class: "discret", onclick: () => void garder().then(() => exporterCouverture(livre, options())).then(() => { dire("Dans la fenêtre d'impression, choisissez « Enregistrer au format PDF », marges « Aucune »."); fermer(); }, signaler),
      }, "Couverture à plat pour l'imprimeur"),
    ),
    h("p", { class: "note" }, "L'EPUB se lit sur liseuse, téléphone et tablette. Le PDF passe par l'impression de votre navigateur : choisissez « Enregistrer au format PDF » comme imprimante, sans en-têtes ni pieds de page du navigateur."),
  ]);
}
