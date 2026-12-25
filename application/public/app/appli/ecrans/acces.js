// Écrans hors session : présentation, connexion, inscription, mot de passe oublié ou à redéfinir.
/** @import { Profil } from "../types.d.ts" */
import { api } from "../api.js?v=5815727596";
import { champ, dire, formulaire, h, remplir, statut } from "../noyau/dom.js?v=5815727596";
import { BASE, chemin, lien, naviguer, parametres } from "../noyau/routeur.js?v=5815727596";

/** @param {...import("../noyau/dom.js?v=5815727596").Enfant} enfants */
const cadre = (...enfants) =>
  h("main", { class: "acces" }, h("img", { src: `${BASE}charte/logo.svg`, alt: "BookAlvo", width: 165, height: 40 }), h("section", null, enfants));

const courriel = () => champ({ libelle: "Adresse e-mail", nom: "email", type: "email", autoComplete: "email", requis: true });

/** @param {(mode: "connexion" | "inscription") => void} aller */
function presentation(aller) {
  return h("main", { class: "vitrine" },
    h("header", null,
      h("img", { src: `${BASE}charte/inverse.svg`, alt: "BookAlvo", width: 165, height: 40 }),
      h("button", { class: "sur-encre", onclick: () => aller("connexion") }, "Se connecter"),
    ),
    h("section", null,
      h("div", null,
        h("h1", null, "Transformez vos documents en livre sourcé"),
        h("p", null, "Écrivez votre livre et gardez, à côté de chaque affirmation, l'extrait qui la soutient."),
        h("div", { class: "actions" },
          h("button", { onclick: () => aller("inscription") }, "Essayer sur un chapitre"),
          h("button", { class: "lien", onclick: () => aller("inscription") }, "Écrire un roman"),
        ),
      ),
      h("figure", null,
        h("p", { class: "prose" }, "Selon notre enquête, ", h("mark", null, "62 % des entreprises françaises"), " ont revu leur organisation."),
        h("figcaption", null,
          statut("doute", "Partiel / ambigu"),
          h("blockquote", null, "« 62 % des 100 répondants ont revu leur organisation. »"),
          h("p", null, "La source décrit les répondants. Limitez la conclusion à cet échantillon."),
          h("small", null, "Exemple fictif"),
        ),
      ),
    ),
  );
}

/** @param {{ entrer: (p: Profil) => void }} o */
export function acces({ entrer }) {
  const racine = h("div", { class: "ecran" });
  /** @param {"accueil" | "connexion" | "inscription" | "oubli"} mode */
  const afficher = (mode) => {
    if (mode === "accueil") return remplir(racine, presentation(afficher));
    if (mode === "oubli") {
      return remplir(racine, cadre(
        h("h1", null, "Mot de passe oublié"),
        formulaire({
          libelle: "Recevoir un lien",
          annuler: () => afficher("connexion"),
          envoyer: async (d) => {
            await api("POST", "mot-de-passe/oubli", d);
            dire("Si un compte existe à cette adresse, un lien vient d'être envoyé.");
            afficher("connexion");
          },
        }, courriel()),
      ));
    }
    const nouveau = mode === "inscription";
    remplir(racine, cadre(
      h("h1", null, nouveau ? "Créer un compte" : "Se connecter"),
      formulaire({ libelle: nouveau ? "Créer mon compte" : "Se connecter", envoyer: async (d) => entrer(await api("POST", mode, d)) },
        nouveau && champ({ libelle: "Nom", nom: "name", autoComplete: "name", requis: true, max: 255 }),
        courriel(),
        champ({ libelle: "Mot de passe", nom: "password", type: "password", requis: true, autoComplete: nouveau ? "new-password" : "current-password",
          ...(nouveau && { min: 10, aide: "10 caractères au minimum." }) }),
      ),
      h("p", { class: "alternatives" },
        h("button", { class: "lien", onclick: () => afficher(nouveau ? "connexion" : "inscription") }, nouveau ? "J'ai déjà un compte" : "Créer un compte"),
        !nouveau && h("button", { class: "lien", onclick: () => afficher("oubli") }, "Mot de passe oublié"),
      ),
    ));
  };
  afficher(chemin() === "/" ? "accueil" : "connexion");
  return racine;
}

export function reinitialisation() {
  const recus = parametres();
  return cadre(
    h("h1", null, "Nouveau mot de passe"),
    formulaire({
      libelle: "Enregistrer",
      envoyer: async ({ password }) => {
        await api("POST", "mot-de-passe/reinitialisation", { password, email: recus.get("email"), token: recus.get("token") });
        dire("Mot de passe modifié. Vous pouvez vous connecter.");
        naviguer("/", { remplacer: true });
      },
    }, champ({ libelle: "Mot de passe", nom: "password", type: "password", requis: true, min: 10, aide: "10 caractères au minimum.", autoComplete: "new-password" })),
    h("p", { class: "alternatives" }, lien("/", null, "Retour à la connexion")),
  );
}
