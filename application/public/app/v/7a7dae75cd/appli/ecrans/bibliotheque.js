// Liste des livres : créer, reprendre, archiver, supprimer.
/** @import { Profil, ResumeProjet } from "../types.d.ts" */
import { installable, installer, surInstallable } from "../noyau/installation.js";
import { boutonTheme } from "../noyau/theme.js";
import { api } from "../api.js";
import { champ, date, formulaire, h, ouvrirDialogue, pluriel, remplir, signaler } from "../noyau/dom.js";
import { accueil, lien, naviguer } from "../noyau/routeur.js";

/** Choix fait sur la page d'accueil du site. */
function romanChoisi() {
  try {
    return localStorage.getItem("bookalvo.parcours") === "fiction";
  } catch {
    return false;
  }
}

/** @param {{ profil: Profil }} o */
export function bibliotheque({ profil }) {
  /** @type {ResumeProjet[] | undefined} */
  let projets;
  let archives = false;
  const page = h("main", { class: "page" });
  // Proposée seulement quand le navigateur accepte l'installation ; elle disparaît une fois faite.
  const zoneInstallation = h("div", { class: "installation" });
  const proposer = () => remplir(zoneInstallation, installable() && [
    h("p", null, h("strong", null, "Installer BookAlvo sur cet appareil"), " : une icône, une fenêtre à part, et l'application s'ouvre même sans connexion."),
    h("button", { class: "discret", onclick: () => void installer() }, "Installer l'application")]);
  proposer();
  const oublier = surInstallable(() => (zoneInstallation.isConnected ? proposer() : oublier()));
  const charger = () => api("GET", "projets").then((/** @type {ResumeProjet[]} */ liste) => { projets = liste; rendre(); }, signaler);

  const creer = () => ouvrirDialogue({ titre: "Créer un livre" }, (fermer) =>
    formulaire({
      libelle: "Créer le livre",
      annuler: fermer,
      envoyer: async ({ titre, type }) => {
        /** @type {ResumeProjet} */
        const p = await api("POST", "projets", { titre, type });
        fermer();
        naviguer(`/livre/${p.id}/plan`);
      },
    },
      champ({ libelle: "Titre provisoire", nom: "titre", requis: true, max: 255 }),
      h("fieldset", { class: "choix" },
        h("legend", null, "Type de livre"),
        h("label", null, h("input", { type: "radio", name: "type", value: "documentaire", checked: !romanChoisi() }),
          h("span", null, h("strong", null, "Documentaire"), "Guide, essai, livre d'expert. Vos affirmations sont reliées à des sources.")),
        h("label", null, h("input", { type: "radio", name: "type", value: "fiction", checked: romanChoisi() }),
          h("span", null, h("strong", null, "Fiction"), "Roman, nouvelle. Votre récit est comparé à une bible des personnages et des lieux.")),
      ),
    ));

  /** @param {ResumeProjet} p */
  const supprimer = (p) => ouvrirDialogue({ titre: `Supprimer « ${p.titre} » ?` }, (fermer) => [
    h("p", null, "Le texte, les sources et l'historique seront effacés définitivement."),
    formulaire({
      danger: true,
      libelle: "Supprimer définitivement",
      annuler: fermer,
      envoyer: async () => {
        await api("DELETE", `projets/${p.id}`);
        await charger();
        fermer();
      },
    }),
  ]);

  function rendre() {
    const visibles = projets?.filter((p) => !!p.archiveLe === archives) ?? [];
    const nbArchives = projets?.filter((p) => p.archiveLe).length ?? 0;
    remplir(page,
      h("div", { class: "entete" }, h("h1", null, archives ? "Livres archivés" : "Vos livres"), h("button", { onclick: creer }, "Créer un livre")),
      zoneInstallation,
      projets && !visibles.length && h("div", { class: "vide" },
        h("p", null, archives ? "Aucun livre archivé." : "Aucun livre pour l'instant. Partez d'une idée, de vos documents ou d'un manuscrit existant.")),
      h("ul", { class: "livres" }, visibles.map((p, i) =>
        h("li", null,
          h("div", null,
            lien(`/livre/${p.id}`, null, p.titre),
            h("p", null, `${p.type === "fiction" ? "Fiction" : "Documentaire"} · Modifié le ${date(p.modifieLe)} · ${p.planValideLe ? "Rédaction" : "Plan en préparation"}`),
          ),
          h("div", { class: "actions" },
            !archives && i === 0 && lien(`/livre/${p.id}`, { class: "bouton" }, "Reprendre"),
            h("button", { class: "lien", onclick: () => void api("PATCH", `projets/${p.id}`, { archive: !p.archiveLe }).then(charger, signaler) }, p.archiveLe ? "Remettre" : "Archiver"),
            h("button", { class: "lien danger", onclick: () => supprimer(p) }, "Supprimer"),
          ),
        ))),
      (nbArchives > 0 || archives) && h("button", { class: "lien", onclick: () => { archives = !archives; rendre(); } },
        archives ? "Revenir aux livres" : `Voir ${pluriel(nbArchives, "livre archivé", "livres archivés")}`),
    );
  }

  rendre();
  void charger();
  return h("div", { class: "ecran" }, h("header", { class: "barre" }, accueil(), h("nav", null, lien("/compte", null, profil.name)), boutonTheme()), page);
}
