// Compte : crédits, déconnexion, suppression.
/** @import { Profil } from "../types.d.ts" */
import { boutonTheme } from "../noyau/theme.js?v=dce1a697b5";
import { api } from "../api.js?v=dce1a697b5";
import { champ, formulaire, h, signaler } from "../noyau/dom.js?v=dce1a697b5";
import { accueil, lien } from "../noyau/routeur.js?v=dce1a697b5";

/** @param {{ profil: Profil, quitter: () => void }} o */
export function compte({ profil, quitter }) {
  return h("div", { class: "ecran" },
    h("header", { class: "barre" }, accueil(), h("nav", null, lien("/", null, "Vos livres")), boutonTheme()),
    h("main", { class: "page etroite" },
      h("h1", null, "Votre compte"),
      h("p", null, `${profil.name}, ${profil.email}`),
      h("dl", { class: "chiffres" },
        h("div", null, h("dt", null, "Crédits disponibles"), h("dd", null, profil.illimite ? "Illimités (compte de test)" : profil.creditsDisponibles)),
        h("div", null, h("dt", null, "Essais d'IA restants"), h("dd", null, profil.etapesDecouverteRestantes)),
      ),
      h("p", null, "Un crédit permet de rédiger un livre entier avec l'assistance IA. Écrire, vérifier et exporter ne consomme pas de crédit."),
      h("button", { class: "discret", onclick: () => void api("POST", "deconnexion").then(quitter, signaler) }, "Se déconnecter"),
      h("details", { class: "zone-danger" },
        h("summary", null, "Supprimer le compte"),
        h("p", null, "Tous vos livres seront effacés définitivement. Exportez-les d'abord si vous souhaitez les garder."),
        formulaire({ danger: true, libelle: "Supprimer mon compte", envoyer: async (d) => { await api("DELETE", "moi", d); quitter(); } },
          champ({ libelle: "Mot de passe", nom: "password", type: "password", requis: true, autoComplete: "current-password" })),
      ),
    ),
  );
}
