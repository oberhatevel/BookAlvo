// Liste des livres : créer, reprendre, archiver, supprimer.
/** @import { EtatServeur, Profil, ResumeProjet } from "../types.d.ts" */
import { cleLivre, garderCopie, lireCopie, livresGardes } from "../livre/copies.js";
import { installable, installer, surInstallable } from "../noyau/installation.js";
import { boutonTheme } from "../noyau/theme.js";
import { api, ErreurApi } from "../api.js";
import { champ, date, formulaire, h, ouvrirDialogue, pluriel, remplir, signaler } from "../noyau/dom.js";
import { accueil, lien, naviguer } from "../noyau/routeur.js";

/** Nombre de livres mis de côté d'avance pour le travail sans réseau. */
const PREPARES_MAX = 12;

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
  /** Livres gardés sur cet appareil, et vrai si la liste affichée vient elle aussi de l'appareil. */
  let gardes = new Set();
  let horsLigne = false;
  const charger = () => api("GET", "projets").then(async (/** @type {ResumeProjet[]} */ liste) => {
    projets = liste;
    horsLigne = false;
    void garderCopie("liste", JSON.stringify(liste));
    gardes = await livresGardes();
    rendre();
    void preparer(liste);
  }, async (/** @type {ErreurApi} */ e) => {
    /** @type {{ valeur: ResumeProjet[] } | undefined} */
    const copie = e.statut === 0 ? await lireCopie("liste") : undefined;
    if (!copie) return signaler(e);
    projets = copie.valeur;
    horsLigne = true;
    gardes = await livresGardes();
    rendre();
    addEventListener("online", () => page.isConnected && void charger(), { once: true });
  });

  /** Met de côté, en arrière-plan, les livres pas encore gardés sur l'appareil ou dépassés : ils s'ouvriront sans réseau. */
  const preparer = async (/** @type {ResumeProjet[]} */ liste) => {
    if (/** @type {{ connection?: { saveData?: boolean } }} */ (navigator).connection?.saveData) return;
    for (const p of liste.filter((x) => !x.archiveLe).slice(0, PREPARES_MAX)) {
      if (!page.isConnected) return;
      /** @type {{ valeur: EtatServeur } | undefined} */
      const copie = await lireCopie(cleLivre(p.id));
      if (copie?.valeur.projet.revision === p.revision && copie.valeur.projet.modifieLe === p.modifieLe) continue;
      try {
        await garderCopie(cleLivre(p.id), JSON.stringify(await api("GET", `projets/${p.id}`)));
        gardes.add(p.id);
      } catch {
        return;
      }
    }
    if (page.isConnected) rendre();
  };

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
      horsLigne && h("p", { class: "info", role: "status" }, "Hors connexion : cette liste vient de cet appareil. Les livres marqués « sur cet appareil » s'ouvrent et se modifient ; vos changements partiront au retour du réseau."),
      projets && !visibles.length && h("div", { class: "vide" },
        h("p", null, archives ? "Aucun livre archivé." : "Aucun livre pour l'instant. Partez d'une idée, de vos documents ou d'un manuscrit existant.")),
      h("ul", { class: "livres" }, visibles.map((p, i) =>
        h("li", null,
          h("div", null,
            lien(`/livre/${p.id}`, null, p.titre),
            h("p", null, `${p.type === "fiction" ? "Fiction" : "Documentaire"} · Modifié le ${date(p.modifieLe)} · ${p.planValideLe ? "Rédaction" : "Plan en préparation"}${gardes.has(p.id) ? " · Gardé sur cet appareil" : horsLigne ? " · Pas sur cet appareil" : ""}`),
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
