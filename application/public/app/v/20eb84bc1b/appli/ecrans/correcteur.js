// Orthographe et grammaire du chapitre, par LanguageTool. Rien n'est envoyé avant l'accord de l'auteur,
// et aucune correction n'est appliquée sans son clic.
import { api, ErreurApi } from "../api.js";
import { decaler, filtrer, lots, nomsPropres, repartir } from "../livre/correcteur.js";
import { h, ouvrirDialogue, remplir, signaler } from "../noyau/dom.js";

/** @typedef {import("../livre/correcteur.js").Signalement} Signalement */
/** @typedef {{ mode: "absent" | "direct" | "serveur", adresse: string | null, caracteresMax: number }} Service */

const CLE = "bookalvo.correcteur";
const CLE_CONTINU = "bookalvo.correcteur.continu";
export const accordDonne = () => {
  try {
    return localStorage.getItem(CLE) === "accepte";
  } catch {
    return false;
  }
};

/** Souligner les fautes pendant l'écriture : oui par défaut, une fois l'envoi à LanguageTool accepté. */
export const continuVoulu = () => {
  try {
    return accordDonne() && localStorage.getItem(CLE_CONTINU) !== "non";
  } catch {
    return false;
  }
};

/** @param {Service} service @param {string} texte @param {string} langue */
export async function interroger(service, texte, langue) {
  if (service.mode === "serveur") return (await api("POST", "correcteur", { texte, langue })).matches;
  for (let essai = 0; ; essai++) {
    /** @type {Response} */
    let reponse;
    try {
      // Sans cookie ni identifiant : le service ne reçoit que le texte et la langue.
      reponse = await fetch(/** @type {string} */ (service.adresse), { method: "POST", credentials: "omit", referrerPolicy: "no-referrer",
        headers: { Accept: "application/json" }, body: new URLSearchParams({ text: texte, language: langue }) });
    } catch {
      throw new ErreurApi(0, "Le service de vérification est injoignable. Vérifiez votre accès à Internet.");
    }
    if (reponse.ok) return (await reponse.json()).matches ?? [];
    // Le service public limite le nombre de demandes par minute : une attente suffit souvent.
    if (reponse.status !== 429 || essai >= 1) throw new ErreurApi(reponse.status, reponse.status === 429 ? "Le service de vérification est très demandé. Réessayez dans une minute." : "Le service de vérification ne répond pas.");
    await new Promise((r) => setTimeout(r, 8000));
  }
}

/**
 * @param {import("../livre/livre.js").Livre} livre
 * @param {{ titre: string, passages: () => { id: string, texte: string }[], textesDuLivre: () => string[], montrer: (passageId: string) => void, alaFermeture?: () => void }} options
 */
export function ouvrirCorrecteur(livre, { titre, passages, textesDuLivre, montrer, alaFermeture }) {
  let ferme = false;
  ouvrirDialogue({ titre: "Orthographe et grammaire", large: true, alaFermeture: () => { ferme = true; alaFermeture?.(); } }, (fermer) => {
    /** @type {Service | undefined} */
    let service;
    /** @type {Signalement[]} */
    let signalements = [];
    let corriges = 0;
    /** Noms propres du livre, relevés une fois par vérification. @type {Set<string>} */
    let noms = new Set();
    const dictionnaire = () => livre.projet.dictionnaire ?? [];
    /** @param {string[]} mots */
    const garderDictionnaire = (mots) => livre.modifierProjet({ dictionnaire: mots }).then(lister, signaler);
    const corps = h("div", { class: "correcteur" });
    const etat = h("p", { role: "status" });

    const accueil = () => remplir(corps,
      h("p", null, `« ${titre} » : le texte de ce chapitre sera envoyé à LanguageTool, un service en ligne de vérification, pour y être analysé.`),
      h("ul", { class: "points" },
        h("li", null, service?.mode === "serveur" ? "L'envoi passe par BookAlvo, sans votre nom ni votre adresse." : "L'envoi part de votre navigateur, sans votre nom ni votre compte ; le service voit votre adresse IP."),
        h("li", null, "LanguageTool est exploité par une société allemande. Nous ne garantissons ni le lieu du traitement ni sa durée de conservation."),
        h("li", null, "Rien n'est modifié sans votre accord : chaque correction se décide une à une."),
        h("li", null, "Les fautes seront ensuite soulignées pendant l'écriture : les paragraphes modifiés sont alors envoyés au fil de l'eau. Ce réglage se coupe en bas de cette fenêtre.")),
      etat,
      h("p", { class: "boutons" },
        h("button", { type: "button", onclick: () => { try { localStorage.setItem(CLE, "accepte"); } catch { /* accord non gardé */ } void verifier(); } }, "Vérifier ce chapitre"),
        h("button", { type: "button", class: "discret", onclick: () => fermer() }, "Annuler")));

    async function verifier() {
      if (!service) return;
      // La dernière frappe rejoint le livre avant l'envoi : le texte vérifié est celui de l'écran.
      livre.vider();
      const envois = lots(passages(), service.caracteresMax);
      remplir(corps, etat, h("progress", { max: Math.max(1, envois.length), value: 0, "aria-label": "Avancement de la vérification" }));
      const barre = /** @type {HTMLProgressElement} */ (corps.querySelector("progress"));
      signalements = [];
      corriges = 0;
      noms = nomsPropres(textesDuLivre(), livre.projet.personnages.flatMap((p) => [p.prenom ?? "", p.nom ?? ""]));
      try {
        for (const [i, lot] of envois.entries()) {
          etat.textContent = envois.length > 1 ? `Vérification, partie ${i + 1} sur ${envois.length}…` : "Vérification…";
          signalements.push(...repartir(lot, await interroger(service, lot.texte, "fr")));
          if (ferme) return;
          barre.value = i + 1;
          // Le service public compte les demandes : une courte attente entre deux envois.
          if (service.mode === "direct" && i + 1 < envois.length) await new Promise((r) => setTimeout(r, 1200));
        }
      } catch (e) {
        etat.textContent = e instanceof ErreurApi ? e.message : "La vérification a échoué.";
        return void remplir(corps, etat, h("p", { class: "boutons" }, h("button", { type: "button", onclick: () => void verifier() }, "Réessayer"), h("button", { type: "button", class: "discret", onclick: () => fermer() }, "Fermer")));
      }
      lister();
    }

    /** Le signalement vaut-il encore pour le texte actuel ? @param {Signalement} s */
    const intact = (s) => {
      const p = livre.moteur.trouverPassage(s.passageId);
      return !!p && !p.archive && p.texte.slice(s.debut, s.fin) === s.avant;
    };

    /** @param {Signalement} s @param {string} remplacement */
    function appliquer(s, remplacement) {
      if (!intact(s)) return lister();
      livre.vider();
      // Sans éditeur ouvert sur ce paragraphe, il est réécrit en entier.
      if (!livre.remplacer?.(s.passageId, s.debut, s.fin, s.avant, remplacement)) {
        const texte = livre.moteur.passage(s.passageId).texte;
        livre.reecrire(s.passageId, texte.slice(0, s.debut) + remplacement + texte.slice(s.fin));
      }
      // La frappe de l'éditeur rejoint le livre tout de suite : les extraits affichés et les positions suivantes en dépendent.
      livre.vider();
      signalements = decaler(signalements, s, remplacement);
      corriges++;
      lister();
    }

    function lister() {
      signalements = signalements.filter(intact);
      const tri = filtrer(signalements, { dictionnaire: dictionnaire(), noms });
      const visibles = tri.gardes;
      const ecartes = [tri.noms && `${tri.noms} nom${tri.noms > 1 ? "s" : ""} propre${tri.noms > 1 ? "s" : ""} récurrent${tri.noms > 1 ? "s" : ""}`, tri.dictionnaire && `${tri.dictionnaire} mot${tri.dictionnaire > 1 ? "s" : ""} de votre dictionnaire`].filter(Boolean);
      etat.textContent = visibles.length === 0
        ? (corriges ? `Plus rien à signaler : ${corriges} correction${corriges > 1 ? "s" : ""} appliquée${corriges > 1 ? "s" : ""}.` : "Aucune faute signalée dans ce chapitre.")
        : `${visibles.length} signalement${visibles.length > 1 ? "s" : ""}${corriges ? `, ${corriges} correction${corriges > 1 ? "s" : ""} appliquée${corriges > 1 ? "s" : ""}` : ""}.`;
      remplir(corps, etat,
        ecartes.length > 0 && h("p", { class: "aide" }, `Non signalé${tri.noms + tri.dictionnaire > 1 ? "s" : ""} : ${ecartes.join(" et ")}.`),
        h("ol", { class: "signalements" }, visibles.map((s) => {
          const libre = h("input", { type: "text", value: s.avant, "aria-label": `Autre correction pour « ${s.avant} »`, spellcheck: true,
            onkeydown: (/** @type {KeyboardEvent} */ e) => { if (e.key === "Enter") { e.preventDefault(); corrigerLibrement(); } } });
          const corrigerLibrement = () => { if (libre.value.trim() && libre.value !== s.avant) appliquer(s, libre.value); };
          const texte = livre.moteur.passage(s.passageId).texte;
          const [avant, apres] = [texte.slice(Math.max(0, s.debut - 60), s.debut), texte.slice(s.fin, s.fin + 60)];
          return h("li", null,
            h("p", { class: "contexte" }, s.debut > 60 && "…", avant, h("mark", null, s.avant), apres, s.fin + 60 < texte.length && "…"),
            h("p", { class: "motif" }, s.message, s.categorie && h("small", null, s.categorie)),
            h("div", { class: "actions" },
              s.propositions.map((p) => h("button", { type: "button", "aria-label": `Remplacer « ${s.avant} » par « ${p} »`, onclick: () => appliquer(s, p) }, p)),
              h("button", { type: "button", class: "discret", onclick: () => { signalements = signalements.filter((x) => x !== s); lister(); } }, "Ignorer"),
              h("button", { type: "button", class: "discret", onclick: () => { fermer(); montrer(s.passageId); } }, "Voir le passage"),
              // Un mot inconnu du service, mais voulu : il ne sera plus signalé nulle part dans ce livre.
              s.orthographe && h("button", { type: "button", class: "discret", "aria-label": `Ajouter « ${s.avant} » au dictionnaire du livre`,
                onclick: () => void garderDictionnaire([...new Set([...dictionnaire(), s.avant])]) }, "Ajouter au dictionnaire")),
            h("div", { class: "correction-libre" }, libre, h("button", { type: "button", class: "discret", onclick: corrigerLibrement }, "Remplacer par ce texte")));
        })),
        dictionnaire().length > 0 && h("details", { class: "dictionnaire" },
          h("summary", null, `Dictionnaire du livre : ${dictionnaire().length} mot${dictionnaire().length > 1 ? "s" : ""}`),
          h("ul", null, dictionnaire().map((mot) => h("li", null, mot, " ",
            h("button", { type: "button", class: "icone discret", "aria-label": `Retirer « ${mot} » du dictionnaire`, onclick: () => void garderDictionnaire(dictionnaire().filter((m) => m !== mot)) }, "✕"))))),
        h("label", { class: "option-continu" },
          h("input", { type: "checkbox", checked: continuVoulu(), onchange: (/** @type {Event} */ e) => { try { localStorage.setItem(CLE_CONTINU, /** @type {HTMLInputElement} */ (e.target).checked ? "oui" : "non"); } catch { /* réglage non gardé */ } } }),
          h("span", null, "Souligner les fautes pendant l'écriture", h("small", null, "Les paragraphes modifiés sont envoyés à LanguageTool au fil de l'écriture."))),
        h("p", { class: "boutons" },
          h("button", { type: "button", class: "discret", onclick: () => void verifier() }, "Vérifier à nouveau"),
          h("button", { type: "button", class: "discret", onclick: () => fermer() }, "Fermer")));
    }

    remplir(corps, h("p", { role: "status" }, "Préparation…"));
    void api("GET", "correcteur").then((/** @type {Service} */ s) => {
      service = s;
      if (s.mode === "absent") return remplir(corps, h("p", null, "La vérification d'orthographe et de grammaire n'est pas proposée pour le moment. Le correcteur de votre navigateur reste actif dans le texte."));
      if (passages().length === 0) return remplir(corps, h("p", null, "Ce chapitre ne contient pas encore de texte."));
      if (accordDonne()) void verifier();
      else accueil();
    }).catch(() => remplir(corps, h("p", null, "La vérification n'a pas pu démarrer. Réessayez dans un instant.")));
    return corps;
  });
}
