// Point d'entrée : session, puis écran correspondant à l'adresse.
import "./noyau/theme.js?v=864b04e8f3";
/** @import { Profil } from "./types.d.ts" */
import { api, ErreurApi } from "./api.js?v=864b04e8f3";
import { acces, reinitialisation } from "./ecrans/acces.js?v=864b04e8f3";
import { bibliotheque } from "./ecrans/bibliotheque.js?v=864b04e8f3";
import { compte } from "./ecrans/compte.js?v=864b04e8f3";
import { ecranLivre } from "./ecrans/livre.js?v=864b04e8f3";
import { h, remplir } from "./noyau/dom.js?v=864b04e8f3";
import { chemin, naviguer, surNavigation } from "./noyau/routeur.js?v=864b04e8f3";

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

const actualiser = () =>
  api("GET", "moi").then((/** @type {Profil} */ p) => (profil = p), (/** @type {ErreurApi} */ e) => {
    if (e.statut === 401) profil = null;
    else throw e;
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
  profil = null;
  affiche = "";
  naviguer("/");
}

surNavigation(afficher);
actualiser().then(afficher, (/** @type {Error} */ e) => remplir(racine, h("p", { class: "attente" }, e.message)));
