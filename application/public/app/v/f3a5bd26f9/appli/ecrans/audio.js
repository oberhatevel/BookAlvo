// Fichier audio d'un chapitre. Deux voix au choix : Kokoro, calculée sur l'appareil (gratuite, lente, rien n'est envoyé),
// ou la voix en ligne du fournisseur (rapide, payante, le texte lui est envoyé), réservée aux livres payés.
import { api, ErreurApi } from "../api.js";
import { h, ouvrirDialogue, remplir } from "../noyau/dom.js";
import { enWav, LICENCES, ouvrirVoix } from "../voix/moteur.js";
import { morceauxAVoix, PAUSE } from "./voix.js";

/**
 * @typedef {{ disponible: boolean, motif: string | null, fournisseur: string, voix: { id: string, nom: string }[], microEurosParCaractere: number,
 *   caracteresMax: number, depense: number, plafond: number, conditionsAcceptees: boolean }} VoixEnLigne
 */

/** Durée lisible. @param {number} secondes */
const duree = (secondes) => (secondes < 90 ? `${Math.max(1, Math.round(secondes))} s` : `${Math.round(secondes / 60)} min`);
/** @param {number} microEuros */
const euros = (microEuros) => `${(Math.max(microEuros, 10000) / 1e6).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const CLE = "bookalvo.audio";

/** Les phrases regroupées en envois d'au plus `max` caractères. @param {string[]} phrases @param {number} max */
export function envois(phrases, max) {
  /** @type {string[]} */
  const blocs = [];
  for (const phrase of phrases.flatMap((p) => (p.length <= max ? [p] : (p.match(new RegExp(`.{1,${max}}(\\s|$)`, "gs")) ?? [p.slice(0, max)])))) {
    const dernier = blocs[blocs.length - 1];
    if (dernier !== undefined && dernier.length + 1 + phrase.length <= max) blocs[blocs.length - 1] = `${dernier} ${phrase.trim()}`;
    else blocs.push(phrase.trim());
  }
  return blocs.filter(Boolean);
}

/** @param {{ titre: string, passages: { id: string, texte: string }[], projetId?: string, chapitreId?: string }} options */
export function ouvrirAudio({ titre, passages, projetId, chapitreId }) {
  const kokoro = ouvrirVoix("kokoro");
  const phrases = passages.map((p) => morceauxAVoix(p.texte));
  const caracteres = phrases.reduce((a, p) => a + p.reduce((b, x) => b + x.length, 0), 0);
  const mots = passages.reduce((a, p) => a + p.texte.split(/\s+/).filter(Boolean).length, 0);
  // Ordres de grandeur : 160 mots par minute d'écoute ; sur l'appareil, un calcul deux fois plus long que le son produit.
  const ecoute = (mots / 160) * 60;
  let enCours = false;
  let ferme = false;
  /** @type {string | undefined} */
  let adresse;
  /** @type {AudioContext | undefined} */
  let contexte;

  ouvrirDialogue({ titre: "Fichier audio du chapitre", alaFermeture: () => { ferme = true; kokoro.arreter(); void contexte?.close(); if (adresse) URL.revokeObjectURL(adresse); } }, (fermer) => {
    /** @type {VoixEnLigne | undefined} */
    let enLigne;
    /** @type {{ version: string, points: string[] } | undefined} */
    let conditions;
    let mode = "appareil";
    let voix = "";
    try {
      const garde = JSON.parse(localStorage.getItem(CLE) ?? "{}");
      if (garde.mode === "enligne") mode = "enligne";
      if (typeof garde.voix === "string") voix = garde.voix;
    } catch { /* réglage illisible */ }
    // Reprise après une interruption : ce qui est déjà produit est gardé tant que la fenêtre reste ouverte.
    /** @type {{ mode: string, sons: Float32Array[], suivant: number, frequence: number } | undefined} */
    let acquis;

    const etat = h("p", { role: "status" });
    const barre = h("progress", { max: 1, value: 0, hidden: true, "aria-label": "Avancement du fichier audio" });
    const resultat = h("div", { class: "resultat-audio" });
    const choix = h("div", { class: "choix-audio" });
    const lancer = h("button", { type: "button", disabled: caracteres === 0, onclick: () => void generer() }, "Générer le fichier audio");
    const annuler = h("button", { type: "button", class: "discret", onclick: () => fermer() }, "Annuler");
    const accord = h("input", { type: "checkbox", onchange: () => rendre() });

    const coutEnLigne = () => Math.ceil(caracteres * (enLigne?.microEurosParCaractere ?? 0));
    const reste = () => (enLigne ? enLigne.plafond - enLigne.depense : 0);

    function rendre() {
      if (enCours) return;
      const possible = enLigne?.disponible === true;
      if (!possible) mode = "appareil";
      const tropCher = possible && coutEnLigne() > reste();
      /** @param {string} valeur @param {string} nom @param {string} detail @param {boolean} [inactif] */
      const option = (valeur, nom, detail, inactif = false) => h("label", { class: "option-audio" },
        h("input", { type: "radio", name: "voix-audio", value: valeur, checked: mode === valeur, disabled: inactif, onchange: () => { mode = valeur; acquis = undefined; rendre(); } }),
        h("span", null, h("strong", null, nom), h("br"), detail));
      remplir(choix,
        option("appareil", "Sur cet appareil", `Gratuit, sans envoi du texte. Environ ${duree(ecoute * 2)} de calcul sur un ordinateur récent, davantage sur un téléphone ; voix d'environ 110 Mo téléchargée au premier usage.`),
        possible && enLigne && option("enligne", `Voix ${enLigne.fournisseur}, en ligne`,
          tropCher ? `Environ ${euros(coutEnLigne())} : le budget audio de ce livre (${euros(enLigne.plafond)}, dont ${euros(enLigne.depense)} dépensés) ne le permet pas.`
            : `Environ ${euros(coutEnLigne())}, compté dans le budget audio de ce livre (${euros(enLigne.depense)} sur ${euros(enLigne.plafond)}). Quelques minutes ; le texte du chapitre est envoyé à ${enLigne.fournisseur}.`, tropCher),
        possible && enLigne && mode === "enligne" && h("label", { class: "champ" }, "Voix ",
          h("select", { onchange: (/** @type {Event} */ e) => { voix = /** @type {HTMLSelectElement} */ (e.target).value; acquis = undefined; } },
            enLigne.voix.map((v) => h("option", { value: v.id, selected: v.id === voix }, v.nom)))),
        enLigne && !possible && enLigne.motif === "livre_non_paye" && h("p", { class: "aide" }, `Une voix en ligne plus rapide (${enLigne.fournisseur}) est proposée pour les livres payés.`),
        mode === "enligne" && conditions && h("fieldset", { class: "conditions" },
          h("legend", null, "Conditions de traitement"),
          h("ul", null, conditions.points.map((p) => h("li", null, p))),
          h("label", null, accord, " J'ai lu ces conditions et je les accepte.")));
      lancer.disabled = caracteres === 0 || (mode === "enligne" && (tropCher || (!!conditions && !accord.checked)));
      lancer.textContent = acquis ? "Reprendre" : "Générer le fichier audio";
    }

    if (projetId) {
      void api("GET", `projets/${projetId}/voix`).then(async (/** @type {VoixEnLigne} */ e) => {
        if (e.disponible && !e.conditionsAcceptees) conditions = await api("GET", "ia/conditions");
        enLigne = e;
        if (!e.voix.some((v) => v.id === voix)) voix = e.voix[0]?.id ?? "";
        rendre();
      }).catch(() => { /* la voix de l'appareil reste proposée */ });
    }

    /** Le son d'un envoi par la voix en ligne. @param {string} texte @returns {Promise<Float32Array>} */
    async function direEnLigne(texte) {
      for (let essai = 0; ; essai++) {
        try {
          /** @type {{ audio: string, depense: number }} */
          const r = await api("POST", `projets/${projetId}/voix`, { texte, voix, chapitreId });
          if (enLigne) enLigne.depense = r.depense;
          const octets = Uint8Array.from(atob(r.audio), (c) => c.charCodeAt(0));
          contexte ??= new AudioContext({ sampleRate: 24000 });
          return (await contexte.decodeAudioData(octets.buffer)).getChannelData(0).slice();
        } catch (e) {
          // Une panne passagère est retentée deux fois ; le reste remonte, et la reprise est proposée.
          if (!(e instanceof ErreurApi) || !e.passagere || essai >= 2 || ferme) throw e;
          await new Promise((r) => setTimeout(r, 2000 * (essai + 1)));
        }
      }
    }

    async function generer() {
      if (enCours) return;
      try {
        localStorage.setItem(CLE, JSON.stringify({ mode, voix }));
      } catch { /* réglage non gardé */ }
      if (mode === "enligne" && conditions) {
        await api("POST", "ia/conditions", { version: conditions.version });
        conditions = undefined;
      }
      enCours = true;
      lancer.style.display = "none";
      choix.hidden = true;
      barre.hidden = false;
      const max = enLigne?.caracteresMax ?? 1200;
      // Un envoi par phrase sur l'appareil ; par blocs en ligne, où la voix marque elle-même les pauses.
      const blocs = phrases.flatMap((paragraphe) => (mode === "enligne" ? envois(paragraphe, max) : paragraphe).map((texte, i, tous) => ({ texte, fin: i === tous.length - 1 })));
      acquis = acquis?.mode === mode ? acquis : { mode, sons: [], suivant: 0, frequence: 24000 };
      const travail = acquis;
      const depart = travail.suivant;
      const debut = performance.now();
      try {
        if (mode === "appareil") {
          etat.textContent = "Préparation de la voix…";
          await kokoro.charger((part) => { etat.textContent = `Téléchargement de la voix : ${Math.round(part * 100)} %`; });
        }
        while (travail.suivant < blocs.length) {
          const bloc = /** @type {{ texte: string, fin: boolean }} */ (blocs[travail.suivant]);
          const faits = travail.suivant - depart;
          const encore = faits > 0 ? ` · encore ${duree(((performance.now() - debut) / 1000 / faits) * (blocs.length - travail.suivant))} environ` : "";
          etat.textContent = `Passage ${travail.suivant + 1} sur ${blocs.length}${encore}`;
          /** @type {Float32Array} */
          let son;
          if (mode === "enligne") son = await direEnLigne(bloc.texte);
          else {
            const r = await kokoro.dire(bloc.texte);
            travail.frequence = r.frequence;
            son = r.son;
          }
          if (ferme) return;
          // Un court silence après chaque passage, le double en fin de paragraphe.
          travail.sons.push(son, new Float32Array(Math.round((travail.frequence * PAUSE * (bloc.fin ? 2 : 1)) / 1000)));
          barre.value = ++travail.suivant / blocs.length;
        }
        const fichier = enWav(travail.sons, travail.frequence);
        adresse = URL.createObjectURL(fichier);
        const nom = `${titre.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || "chapitre"}.wav`;
        barre.hidden = true;
        etat.textContent = `Fichier prêt : ${duree(travail.sons.reduce((a, s) => a + s.length, 0) / travail.frequence)} d'écoute, ${(fichier.size / 1e6).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Mo.`;
        annuler.textContent = "Fermer";
        acquis = undefined;
        remplir(resultat, h("audio", { controls: true, src: adresse }),
          h("p", { class: "boutons" }, h("a", { class: "bouton", href: adresse, download: nom }, "Télécharger le fichier (WAV)")));
      } catch (e) {
        if (/** @type {Error} */ (e).message === "arrêt" || ferme) return;
        barre.hidden = true;
        choix.hidden = false;
        lancer.style.display = "";
        etat.textContent = mode === "enligne"
          ? `${e instanceof ErreurApi ? e.message : "La voix en ligne n'a pas pu produire ce passage."} ${travail.suivant > 0 ? `Les ${travail.suivant} premiers passages sont gardés : « Reprendre » continue sans les refaire.` : ""}`
          : "Le fichier audio n'a pas pu être produit sur cet appareil. La mémoire disponible est peut-être insuffisante.";
        if (travail.suivant === 0) acquis = undefined;
      } finally {
        enCours = false;
        rendre();
      }
    }

    rendre();
    return h("div", { class: "audio-chapitre" },
      caracteres === 0 ? h("p", null, "Ce chapitre ne contient pas encore de texte.") : h("p", null, `« ${titre} » : environ ${duree(ecoute)} d'écoute.`),
      choix,
      h("p", { class: "aide" }, "Gardez cette fenêtre ouverte pendant la production. ", h("a", { href: LICENCES, target: "_blank", rel: "noreferrer" }, "Licences des voix")),
      etat, barre, resultat, h("p", { class: "boutons" }, lancer, annuler));
  });
}
