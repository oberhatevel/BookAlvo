// Point d'entrée : session, puis écran correspondant à l'adresse.
import "./noyau/theme.js";
/** @import { Profil } from "./types.d.ts" */
import { api, ErreurApi } from "./api.js";
import { acces, reinitialisation } from "./ecrans/acces.js";
import { bibliotheque } from "./ecrans/bibliotheque.js";
import { compte } from "./ecrans/compte.js";
import { ecranLivre } from "./ecrans/livre.js";
import { h, remplir } from "./noyau/dom.js";
import { preparerHorsLigne } from "./noyau/installation.js";
import { chemin, naviguer, surNavigation } from "./noyau/routeur.js";
import { garderCopie, lireCopie, oublierCopies } from "./livre/copies.js";

const racine = document.getElementById("racine") ?? document.body;
/** @type {Profil | null | undefined} undefined tant que la session n'est pas connue */
let profil;
/** Écran affiché : il n'est reconstruit que si son adresse change. */
let affiche = "";
/** Livre ouvert : il le reste d'un onglet à l'autre. @type {ReturnType<typeof ecranLivre> | undefined} */
let ouvert;

/** @param {Profil | null} nouveau */
function entrer(nouveau) {
  profil = nouveau;
  affiche = "";
  afficher();
}

/** Vrai quand la session affichée vient de la copie de l'appareil, faute de réseau. */
let sansReseau = false;

const actualiser = () =>
  api("GET", "moi").then(async (/** @type {Profil} */ p) => {
    // Un autre compte sur cet appareil : les copies du précédent ne doivent pas lui apparaître.
    /** @type {{ valeur: Profil } | undefined} */
    const garde = await lireCopie("profil");
    if (garde && garde.valeur.email !== p.email) await oublierCopies();
    void garderCopie("profil", JSON.stringify(p));
    sansReseau = false;
    profil = p;
  }, async (/** @type {ErreurApi} */ e) => {
    if (e.statut === 401) {
      profil = null;
      void oublierCopies();
      return;
    }
    // Sans réseau : la dernière session connue de cet appareil, pour atteindre les livres qui y sont gardés.
    /** @type {{ valeur: Profil } | undefined} */
    const garde = e.statut === 0 ? await lireCopie("profil") : undefined;
    if (!garde) throw e;
    sansReseau = true;
    profil ??= garde.valeur;
  });

function afficher() {
  if (profil === undefined) return;
  const ou = chemin();
  const livre = profil ? /^\/livre\/([^/]+)(?:\/([^/]+))?(?:\/([^/]+))?$/.exec(ou) : null;
  if (livre?.[1]) {
    if (ouvert?.id !== livre[1]) {
      ouvert?.fermer();
      document.querySelectorAll("dialog").forEach((d) => d.remove());
      ouvert = ecranLivre({ id: livre[1], racine });
    }
    affiche = "livre";
    return ouvert.aller(livre[2], livre[3]);
  }
  const cle = `${profil ? "session" : "hors"} ${ou}`;
  if (cle === affiche) return;
  affiche = cle;
  ouvert?.fermer();
  ouvert = undefined;
  document.querySelectorAll("dialog").forEach((d) => d.remove());

  if (ou === "/reinitialisation") return remplir(racine, reinitialisation());
  if (!profil) return remplir(racine, acces({ entrer }));
  if (ou === "/") return remplir(racine, bibliotheque({ profil }));
  if (ou === "/compte") {
    // Les crédits ont pu changer depuis l'ouverture.
    void actualiser().then(() => chemin() === "/compte" && profil && remplir(racine, compte({ profil, quitter })), () => {});
    return remplir(racine, compte({ profil, quitter }));
  }
  naviguer("/", { remplacer: true });
}

function quitter() {
  void oublierCopies();
  profil = null;
  affiche = "";
  naviguer("/");
}

/** Sans réseau, l'application s'ouvre quand même : elle dit ce qui attend, et repart seule au retour de la connexion. */
function horsConnexion() {
  const reessayer = () => {
    window.removeEventListener("online", reessayer);
    remplir(racine, h("p", { class: "attente" }, "Ouverture…"));
    demarrer();
  };
  window.addEventListener("online", reessayer);
  remplir(racine, h("main", { class: "page hors-connexion" },
    h("h1", null, "Vous êtes hors connexion"),
    h("p", null, "BookAlvo est ouvert, mais vos livres sont gardés en ligne : ils s'afficheront dès le retour du réseau, sans rien faire."),
    h("p", null, "Le texte que vous avez tapé pendant une coupure est conservé sur cet appareil. Il sera envoyé à la réouverture du livre."),
    h("p", { class: "actions" }, h("button", { onclick: reessayer }, "Réessayer"))));
}

function demarrer() {
  actualiser().then(afficher, (/** @type {Error} */ e) => (e instanceof ErreurApi && e.statut === 0 ? horsConnexion() : remplir(racine, h("p", { class: "attente" }, e.message))));
}

surNavigation(afficher);
// Au retour du réseau, la session est revérifiée : expirée, elle renvoie à la connexion.
window.addEventListener("online", () => {
  if (sansReseau) void actualiser().then(() => { if (!profil) { affiche = ""; afficher(); } }, () => {});
});
preparerHorsLigne();
demarrer();
