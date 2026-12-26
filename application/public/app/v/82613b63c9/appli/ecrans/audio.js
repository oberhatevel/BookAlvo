// Fichier audio d'un chapitre. Deux voix au choix : Kokoro, calculée sur l'appareil (gratuite, lente, rien n'est envoyé),
// ou la voix en ligne du fournisseur (rapide, payante, le texte lui est envoyé), réservée aux livres payés.
// Pour un chapitre ou pour le livre entier, en MP3 ou en WAV.
import { api, ErreurApi } from "../api.js";
import { h, ouvrirDialogue, remplir } from "../noyau/dom.js";
import { Mp3Encoder } from "../bibliotheques/lamejs.js";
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

/** Durée longue lisible. @param {number} secondes */
const longue = (secondes) => (secondes < 5400 ? duree(secondes) : `${Math.floor(secondes / 3600)} h ${String(Math.round((secondes % 3600) / 60)).padStart(2, "0")}`);

/**
 * Reçoit le son au fil de l'eau et rend le fichier. En MP3, chaque passage est encodé dès son arrivée :
 * un livre entier ne tient pas en mémoire sous forme de son brut.
 * @param {"mp3" | "wav"} format @param {number} frequence
 */
export function fichierSon(format, frequence) {
  let echantillons = 0;
  /** @type {Float32Array[]} */
  const bruts = [];
  /** @type {Uint8Array<ArrayBuffer>[]} */
  const encodes = [];
  // 64 kbit/s en mono : transparent pour une voix.
  const encodeur = format === "mp3" ? new Mp3Encoder(1, frequence, 64) : undefined;
  return {
    get secondes() { return echantillons / frequence; },
    /** @param {Float32Array} son */
    ajouter(son) {
      echantillons += son.length;
      if (!encodeur) return void bruts.push(son);
      const entiers = new Int16Array(son.length);
      for (let i = 0; i < son.length; i++) entiers[i] = Math.max(-1, Math.min(1, son[i] ?? 0)) * 32767;
      const octets = encodeur.encodeBuffer(entiers);
      if (octets.length) encodes.push(new Uint8Array(octets));
    },
    /** À appeler une seule fois. */
    terminer() {
      if (!encodeur) return enWav(bruts, frequence);
      const fin = encodeur.flush();
      if (fin.length) encodes.push(new Uint8Array(fin));
      return new Blob(encodes, { type: "audio/mpeg" });
    },
  };
}

/**
 * @typedef {{ chapitreId?: string, titre: string, passages: { id: string, texte: string }[] }} Partie
 * @param {{ titre: string, passages: { id: string, texte: string }[], projetId?: string, chapitreId?: string, livreEntier?: () => { titre: string, parties: Partie[] } }} options
 */
export function ouvrirAudio({ titre, passages, projetId, chapitreId, livreEntier }) {
  const kokoro = ouvrirVoix("kokoro");
  const livre = livreEntier?.();
  let etendue = "chapitre";
  /** @type {"mp3" | "wav"} */
  let format = "mp3";
  /** Ce qui sera dit : un chapitre, ou tous, chacun annoncé par son titre. */
  const parties = () => (etendue === "livre" && livre ? livre.parties.filter((p) => p.passages.length > 0) : [{ chapitreId, titre, passages }]);
  const mesures = () => {
    const toutes = parties();
    const textes = toutes.flatMap((p) => [...(etendue === "livre" ? [p.titre] : []), ...p.passages.map((x) => x.texte)]);
    const mots = textes.reduce((a, t) => a + t.split(/\s+/).filter(Boolean).length, 0);
    // Ordres de grandeur : 160 mots par minute d'écoute ; sur l'appareil, un calcul deux fois plus long que le son produit.
    return { caracteres: textes.reduce((a, t) => a + t.replace(/\s+/g, " ").trim().length, 0), ecoute: (mots / 160) * 60, chapitres: toutes.length };
  };
  let enCours = false;
  let ferme = false;
  /** @type {string | undefined} */
  let adresse;
  /** @type {AudioContext | undefined} */
  let contexte;

  ouvrirDialogue({ titre: "Fichier audio", alaFermeture: () => { ferme = true; kokoro.arreter(); void contexte?.close(); if (adresse) URL.revokeObjectURL(adresse); } }, (fermer) => {
    /** @type {VoixEnLigne | undefined} */
    let enLigne;
    /** @type {{ version: string, points: string[] } | undefined} */
    let conditions;
    let mode = "appareil";
    let voix = "";
    try {
      const garde = JSON.parse(localStorage.getItem(CLE) ?? "{}");
      if (garde.mode === "enligne") mode = "enligne";
      if (garde.format === "wav") format = "wav";
      if (typeof garde.voix === "string") voix = garde.voix;
    } catch { /* réglage illisible */ }
    // Reprise après une interruption : ce qui est déjà produit est gardé tant que la fenêtre reste ouverte.
    /** @type {{ cle: string, fichier: ReturnType<typeof fichierSon>, suivant: number, frequence: number } | undefined} */
    let acquis;

    const resume = h("p");
    const etat = h("p", { role: "status" });
    const barre = h("progress", { max: 1, value: 0, hidden: true, "aria-label": "Avancement du fichier audio" });
    const resultat = h("div", { class: "resultat-audio" });
    const choix = h("div", { class: "choix-audio" });
    const lancer = h("button", { type: "button", onclick: () => void generer() }, "Générer le fichier audio");
    const annuler = h("button", { type: "button", class: "discret", onclick: () => fermer() }, "Annuler");
    const accord = h("input", { type: "checkbox", onchange: () => rendre() });

    const coutEnLigne = () => Math.ceil(mesures().caracteres * (enLigne?.microEurosParCaractere ?? 0));
    const reste = () => (enLigne ? enLigne.plafond - enLigne.depense : 0);

    function rendre() {
      if (enCours) return;
      const m = mesures();
      const possible = enLigne?.disponible === true;
      if (!possible) mode = "appareil";
      // Un livre entier en WAV dépasserait la mémoire du navigateur.
      if (etendue === "livre") format = "mp3";
      const tropCher = possible && coutEnLigne() > reste();
      /** @param {string} groupe @param {string} valeur @param {boolean} coche @param {() => void} choisir @param {string} nom @param {string} [detail] @param {boolean} [inactif] */
      const option = (groupe, valeur, coche, choisir, nom, detail, inactif = false) => h("label", { class: detail ? "option-audio" : "option-courte" },
        h("input", { type: "radio", name: groupe, value: valeur, checked: coche, disabled: inactif, onchange: () => { choisir(); acquis = undefined; rendre(); } }),
        detail ? h("span", null, h("strong", null, nom), h("br"), detail) : h("span", null, nom));
      resume.textContent = m.caracteres === 0 ? (etendue === "livre" ? "Ce livre ne contient pas encore de texte." : "Ce chapitre ne contient pas encore de texte.")
        : etendue === "livre" ? `« ${livre?.titre ?? "Livre"} » : ${m.chapitres} chapitre${m.chapitres > 1 ? "s" : ""}, environ ${longue(m.ecoute)} d'écoute. Chaque chapitre est annoncé par son titre.`
          : `« ${titre} » : environ ${longue(m.ecoute)} d'écoute.`;
      remplir(choix,
        livre && livre.parties.length > 1 && h("fieldset", { class: "choix-court" }, h("legend", null, "Étendue"),
          option("etendue-audio", "chapitre", etendue === "chapitre", () => { etendue = "chapitre"; }, "Ce chapitre"),
          option("etendue-audio", "livre", etendue === "livre", () => { etendue = "livre"; }, "Le livre entier")),
        h("fieldset", { class: "choix-court" }, h("legend", null, "Format"),
          option("format-audio", "mp3", format === "mp3", () => { format = "mp3"; }, "MP3"),
          option("format-audio", "wav", format === "wav", () => { format = "wav"; }, etendue === "livre" ? "WAV (chapitre seul)" : "WAV, sans compression", undefined, etendue === "livre")),
        option("voix-audio", "appareil", mode === "appareil", () => { mode = "appareil"; }, "Sur cet appareil",
          `Gratuit, sans envoi du texte. Environ ${longue(m.ecoute * 2)} de calcul sur un ordinateur récent, davantage sur un téléphone ; voix d'environ 110 Mo téléchargée au premier usage.`),
        possible && enLigne && option("voix-audio", "enligne", mode === "enligne", () => { mode = "enligne"; }, `Voix ${enLigne.fournisseur}, en ligne`,
          tropCher ? `Environ ${euros(coutEnLigne())} : le budget audio de ce livre (${euros(enLigne.plafond)}, dont ${euros(enLigne.depense)} dépensés) ne le permet pas.`
            : `Environ ${euros(coutEnLigne())}, compté dans le budget audio de ce livre (${euros(enLigne.depense)} sur ${euros(enLigne.plafond)}). Environ ${longue(Math.max(20, m.ecoute / 4))} ; le texte est envoyé à ${enLigne.fournisseur}.`, tropCher),
        possible && enLigne && mode === "enligne" && h("label", { class: "champ" }, "Voix ",
          h("select", { onchange: (/** @type {Event} */ e) => { voix = /** @type {HTMLSelectElement} */ (e.target).value; acquis = undefined; } },
            enLigne.voix.map((v) => h("option", { value: v.id, selected: v.id === voix }, v.nom)))),
        enLigne && !possible && enLigne.motif === "livre_non_paye" && h("p", { class: "aide" }, `Une voix en ligne plus rapide (${enLigne.fournisseur}) est proposée pour les livres payés.`),
        mode === "enligne" && conditions && h("fieldset", { class: "conditions" },
          h("legend", null, "Conditions de traitement"),
          h("ul", null, conditions.points.map((p) => h("li", null, p))),
          h("label", null, accord, " J'ai lu ces conditions et je les accepte.")));
      lancer.disabled = m.caracteres === 0 || (mode === "enligne" && (tropCher || (!!conditions && !accord.checked)));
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

    /** Le son d'un envoi par la voix en ligne. @param {string} texte @param {string | undefined} chapitre @returns {Promise<Float32Array>} */
    async function direEnLigne(texte, chapitre) {
      for (let essai = 0; ; essai++) {
        try {
          /** @type {{ audio: string, depense: number }} */
          const r = await api("POST", `projets/${projetId}/voix`, { texte, voix, chapitreId: chapitre });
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
        localStorage.setItem(CLE, JSON.stringify({ mode, voix, format }));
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
      // Silence après chaque envoi : court entre deux phrases, double en fin de paragraphe, long après un titre et en fin de chapitre.
      /** @type {{ texte: string, chapitre: string | undefined, silence: number }[]} */
      const blocs = [];
      for (const partie of parties()) {
        if (etendue === "livre") blocs.push({ texte: partie.titre.trim() || "Chapitre", chapitre: partie.chapitreId, silence: PAUSE * 5 });
        for (const passage of partie.passages) {
          const phrases = morceauxAVoix(passage.texte);
          (mode === "enligne" ? envois(phrases, max) : phrases).forEach((texte, i, tous) => blocs.push({ texte, chapitre: partie.chapitreId, silence: i === tous.length - 1 ? PAUSE * 2 : PAUSE }));
        }
        const dernier = blocs[blocs.length - 1];
        if (etendue === "livre" && dernier) dernier.silence = PAUSE * 8;
      }
      const cle = [mode, voix, format, etendue].join(" ");
      acquis = acquis?.cle === cle ? acquis : { cle, fichier: fichierSon(format, 24000), suivant: 0, frequence: 24000 };
      const travail = acquis;
      const depart = travail.suivant;
      const debut = performance.now();
      try {
        if (mode === "appareil") {
          etat.textContent = "Préparation de la voix…";
          await kokoro.charger((part) => { etat.textContent = `Téléchargement de la voix : ${Math.round(part * 100)} %`; });
        }
        while (travail.suivant < blocs.length) {
          const bloc = /** @type {{ texte: string, chapitre: string | undefined, silence: number }} */ (blocs[travail.suivant]);
          const faits = travail.suivant - depart;
          const encore = faits > 0 ? ` · encore ${longue(((performance.now() - debut) / 1000 / faits) * (blocs.length - travail.suivant))} environ` : "";
          etat.textContent = `Passage ${travail.suivant + 1} sur ${blocs.length}${encore}`;
          /** @type {Float32Array} */
          let son;
          if (mode === "enligne") son = await direEnLigne(bloc.texte, bloc.chapitre);
          else {
            const r = await kokoro.dire(bloc.texte);
            if (r.frequence !== travail.frequence && travail.suivant === 0) {
              travail.frequence = r.frequence;
              travail.fichier = fichierSon(format, r.frequence);
            }
            son = r.son;
          }
          if (ferme) return;
          travail.fichier.ajouter(son);
          travail.fichier.ajouter(new Float32Array(Math.round((travail.frequence * bloc.silence) / 1000)));
          barre.value = ++travail.suivant / blocs.length;
        }
        const secondes = travail.fichier.secondes;
        const fichier = travail.fichier.terminer();
        adresse = URL.createObjectURL(fichier);
        // Nom sans accent ni signe : certains navigateurs remplacent sinon tout le nom.
        const base = (etendue === "livre" ? (livre?.titre ?? "livre") : titre).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9 _-]+/g, " ").trim().replace(/\s+/g, "-").slice(0, 80) || "audio";
        barre.hidden = true;
        etat.textContent = `Fichier prêt : ${longue(secondes)} d'écoute, ${(fichier.size / 1e6).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Mo.`;
        annuler.textContent = "Fermer";
        acquis = undefined;
        remplir(resultat, h("audio", { controls: true, src: adresse }),
          h("p", { class: "boutons" }, h("a", { class: "bouton", href: adresse, download: `${base}.${format}` }, `Télécharger le fichier (${format.toUpperCase()})`)));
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
      resume, choix,
      h("p", { class: "aide" }, "Gardez cette fenêtre ouverte pendant la production. ", h("a", { href: LICENCES, target: "_blank", rel: "noreferrer" }, "Licences des voix")),
      etat, barre, resultat, h("p", { class: "boutons" }, lancer, annuler));
  });
}
