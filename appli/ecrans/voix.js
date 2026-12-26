// Lecture à voix haute du chapitre, par la voix du navigateur : gratuite, sans envoi par BookAlvo.
// La voix en ligne « Google français » est la seule proposée quand le navigateur l'offre. Ailleurs, la voix naturelle embarquée (Piper)
// est calculée sur l'appareil après un téléchargement accepté par l'auteur ; à défaut, une voix de l'appareil.
// Un paragraphe est dit phrase par phrase, avec un court silence entre deux phrases et le double entre deux paragraphes.
// La pause et le changement de vitesse reprennent à la phrase en cours.
import { h } from "../noyau/dom.js";
import { LICENCES, ouvrirVoix, voixEmbarquees } from "../voix/moteur.js";
import { ouvrirAudio } from "./audio.js";

const CLE = "bookalvo.voix";
const VITESSES = /** @type {const} */ ({ "0.8": "Lente", "1": "Normale", "1.2": "Rapide", "1.5": "Très rapide" });

/** Silence entre deux phrases, en millisecondes ; le double entre deux paragraphes. */
export const PAUSE = 200;

/**
 * Les phrases d'un paragraphe, une par morceau. Une phrase de plus de 300 caractères est coupée à une virgule :
 * les voix limitent la longueur de ce qu'elles disent d'un trait.
 * @param {string} texte
 */
export function morceauxAVoix(texte) {
  const phrases = texte.replace(/\s+/g, " ").trim().match(/[^.!?…]+[.!?…]*["»”)]*\s*/g) ?? [];
  /** @type {string[]} */
  const morceaux = [];
  for (const phrase of phrases) {
    if (phrase.length <= 300) { morceaux.push(phrase); continue; }
    let courant = "";
    for (const part of phrase.match(/[^,;:]+[,;:]*\s*/g) ?? [phrase]) {
      if (courant && courant.length + part.length > 300) { morceaux.push(courant); courant = ""; }
      courant += part;
    }
    if (courant) morceaux.push(courant);
  }
  return morceaux.map((m) => m.trim()).filter(Boolean);
}

function reglages() {
  try {
    const r = JSON.parse(localStorage.getItem(CLE) ?? "{}");
    return { voix: typeof r.voix === "string" ? r.voix : "", vitesse: r.vitesse in VITESSES ? String(r.vitesse) : "1", telechargee: r.telechargee === true };
  } catch {
    return { voix: "", vitesse: "1", telechargee: false };
  }
}

/**
 * @param {{
 *   passages: () => { id: string, texte: string }[],
 *   depart: () => { passageId: string | null, selection: string },
 *   surligner: (passageId: string | null) => void,
 *   langue?: string,
 *   titre?: () => string,
 *   livre?: () => { projetId: string, chapitreId: string, livreEntier?: () => { titre: string, parties: { chapitreId?: string, titre: string, passages: { id: string, texte: string }[] }[] } },
 * }} options
 *   `passages` : les paragraphes du chapitre, dans l'ordre, relus à chaque paragraphe (le texte peut changer pendant l'écoute).
 *   `depart` : le paragraphe du curseur et le texte sélectionné au moment du clic.
 */
export function lecteurVoix({ passages, depart, surligner, langue = "fr", titre = () => "chapitre", livre }) {
  const synthese = "speechSynthesis" in window && "SpeechSynthesisUtterance" in window ? window.speechSynthesis : null;
  // Voix naturelle embarquée : connue après une courte vérification ; hors service pour la session si elle échoue une fois.
  let embarquee = false;
  let enPanne = false;
  const piper = ouvrirVoix("piper");
  /** Sons déjà calculés ou en cours, par phrase et vitesse. @type {Map<string, Promise<{ son: Float32Array, frequence: number }>>} */
  const avance = new Map();
  /** @type {AudioContext | undefined} */
  let contexte;
  /** @type {AudioBufferSourceNode | undefined} */
  let source;
  const regle = reglages();
  /** @type {"arret" | "lecture" | "pause"} */
  let etat = "arret";
  /** File d'attente : identifiants des paragraphes restants, ou un seul texte libre pour une sélection. @type {{ id: string | null, texte?: string }[]} */
  let file = [];
  /** @type {string[]} */
  let morceaux = [];
  let indice = 0;
  /** Change à chaque arrêt : les fins de phrase d'une lecture abandonnée sont ignorées. */
  let tour = 0;

  const declencheur = h("button", { class: "discret pour-voix", title: "Écouter (Alt+L)", "aria-pressed": "false", hidden: true, onclick: () => basculer() }, "Écouter");
  const lecture = h("button", { type: "button", class: "icone" });
  const arret = h("button", { type: "button", class: "icone discret", "aria-label": "Arrêter la lecture", onclick: () => arreter() }, "■");
  const choixVoix = h("select", { "aria-label": "Voix", onchange: () => regler() });
  const choixVitesse = h("select", { "aria-label": "Vitesse", onchange: () => regler() },
    Object.entries(VITESSES).map(([v, nom]) => h("option", { value: v, selected: v === regle.vitesse }, nom)));
  const sansVoix = h("p", { class: "aide", hidden: true });
  const audio = h("button", { type: "button", class: "discret", hidden: !livre, onclick: () => { pause(); ouvrirAudio({ titre: titre(), passages: passages(), ...livre?.() }); } }, "Fichier audio…");
  // Premier usage de la voix naturelle : le téléchargement est lourd, l'auteur le décide.
  const invite = h("div", { class: "invite-voix", hidden: true },
    h("p", null, h("strong", null, "Voix naturelle BookAlvo."), " Environ 90 Mo à télécharger une seule fois ; ensuite, la voix est calculée sur cet appareil et aucun texte n'est envoyé. ",
      h("a", { href: LICENCES, target: "_blank", rel: "noreferrer" }, "Licences des voix")),
    h("p", { class: "boutons" },
      h("button", { type: "button", onclick: () => accepter() }, "Télécharger la voix"),
      synthese && h("button", { type: "button", class: "discret", onclick: () => refuser() }, "Utiliser la voix de l'appareil")));
  const barre = h("div", { class: "barre-voix", role: "group", "aria-label": "Lecture à voix haute", hidden: true },
    lecture, arret, choixVoix, choixVitesse, audio,
    h("button", { type: "button", class: "icone discret", "aria-label": "Fermer la lecture à voix haute", onclick: () => fermer() }, "✕"), sansVoix, invite);
  void voixEmbarquees().then((presentes) => {
    embarquee = presentes;
    audio.hidden = !presentes && !livre;
    declencheur.hidden = !synthese && !presentes;
    if (!barre.hidden) listerVoix();
  });
  declencheur.hidden = !synthese;
  lecture.onclick = () => (etat === "lecture" ? pause() : etat === "pause" ? dire() : commencer());

  /** La voix en ligne de Google pour la langue du livre (« Google français »), fournie par Chrome sur ordinateur. */
  function voixGoogle() {
    const base = langue.slice(0, 2).toLowerCase();
    return (synthese?.getVoices() ?? []).find((v) => v.lang.toLowerCase().startsWith(base) && /^Google\b/i.test(v.name) && !v.localService);
  }
  /** La voix Google seule quand elle existe ; sinon les voix de la langue du livre, celles de l'appareil d'abord. */
  function voix() {
    const google = voixGoogle();
    if (google) return [google];
    const base = langue.slice(0, 2).toLowerCase();
    return (synthese?.getVoices() ?? []).filter((v) => v.lang.toLowerCase().startsWith(base)).sort((a, b) => Number(b.localService) - Number(a.localService) || a.name.localeCompare(b.name));
  }
  /** La voix naturelle embarquée sert quand Google manque, sauf si l'auteur a choisi une voix de son appareil. */
  // Un choix gardé ne vaut que s'il désigne une voix encore présente sur cet appareil.
  const avecPiper = () => embarquee && !enPanne && !voixGoogle() && (regle.voix === "piper" || !voix().some((v) => v.voiceURI === regle.voix));
  function listerVoix() {
    const liste = voix();
    const google = Boolean(voixGoogle());
    const naturelle = embarquee && !enPanne && !google;
    choixVoix.replaceChildren(
      ...(naturelle ? [h("option", { value: "piper", selected: avecPiper() }, "Voix naturelle BookAlvo")] : []),
      ...liste.map((v) => h("option", { value: v.voiceURI, selected: !avecPiper() && v.voiceURI === regle.voix }, v.localService ? v.name : `${v.name} (en ligne)`)));
    choixVoix.hidden = liste.length + (naturelle ? 1 : 0) < 2;
    sansVoix.textContent = google ? "Voix Google français, en ligne : le texte lu est envoyé à Google par votre navigateur."
      : avecPiper() ? "Voix naturelle BookAlvo : calculée sur cet appareil, aucun texte n'est envoyé."
      : enPanne ? "La voix naturelle n'a pas pu être préparée sur cet appareil : une voix de l'appareil la remplace."
      : liste.length > 0 ? "Voix de cet appareil."
      : "Aucune voix française sur cet appareil : la lecture utilisera la voix par défaut.";
    sansVoix.hidden = barre.hidden;
  }
  function accepter() {
    regle.telechargee = true;
    regle.voix = "piper";
    garder();
    invite.hidden = true;
    listerVoix();
    dire();
  }
  function refuser() {
    regle.voix = voix()[0]?.voiceURI ?? "";
    // Sans voix française sur l'appareil, la voix naturelle est la seule possible : l'invite reste.
    if (!regle.voix) return;
    garder();
    invite.hidden = true;
    listerVoix();
    dire();
  }
  function garder() {
    try {
      localStorage.setItem(CLE, JSON.stringify(regle));
    } catch { /* réglage non gardé */ }
  }
  synthese?.addEventListener?.("voiceschanged", listerVoix);

  function regler() {
    // Avec la voix Google, il n'y a pas de choix : celui fait ailleurs est gardé tel quel.
    if (!voixGoogle()) regle.voix = choixVoix.value;
    regle.vitesse = choixVitesse.value;
    garder();
    listerVoix();
    // Le réglage s'applique tout de suite : la phrase en cours est redite.
    if (etat === "lecture") { taire(); dire(); }
  }

  /** @param {"arret" | "lecture" | "pause"} nouveau */
  function afficher(nouveau) {
    etat = nouveau;
    lecture.textContent = etat === "lecture" ? "❚❚" : "▶";
    lecture.setAttribute("aria-label", etat === "lecture" ? "Mettre la lecture en pause" : etat === "pause" ? "Reprendre la lecture" : "Lire à voix haute");
    arret.hidden = etat === "arret";
    declencheur.setAttribute("aria-pressed", String(!barre.hidden));
  }

  /** Passe au paragraphe suivant de la file ; false quand il n'y en a plus. */
  function suivant() {
    for (;;) {
      const prochain = file.shift();
      if (!prochain) return false;
      const texte = prochain.texte ?? passages().find((p) => p.id === prochain.id)?.texte ?? "";
      morceaux = morceauxAVoix(texte);
      indice = 0;
      if (morceaux.length === 0) continue;
      surligner(prochain.id);
      return true;
    }
  }

  /** Passe à la phrase suivante après un court silence, doublé en fin de paragraphe. @param {number} ceTour */
  function enchainer(ceTour) {
    const finDeParagraphe = indice + 1 >= morceaux.length;
    indice++;
    setTimeout(() => { if (ceTour === tour) dire(); }, finDeParagraphe ? PAUSE * 2 : PAUSE);
  }

  /** Fait taire la voix en cours, quelle qu'elle soit ; ses fins de phrase sont ignorées. */
  function taire() {
    tour++;
    synthese?.cancel();
    try { source?.stop(); } catch { /* déjà arrêtée */ }
    source = undefined;
  }

  /** Le son d'une phrase par la voix naturelle, calculé une seule fois. @param {string} texte */
  function sonDe(texte) {
    const cle = `${regle.vitesse} ${texte}`;
    let promesse = avance.get(cle);
    if (!promesse) {
      promesse = piper.dire(texte, Number(regle.vitesse));
      avance.set(cle, promesse);
      promesse.catch(() => avance.delete(cle));
      // Quelques phrases d'avance suffisent : le reste est libéré.
      if (avance.size > 6) avance.delete(/** @type {string} */ (avance.keys().next().value));
    }
    return promesse;
  }
  /** La phrase qui suivra celle en cours, pour la calculer pendant l'écoute. */
  function phraseSuivante() {
    if (indice + 1 < morceaux.length) return morceaux[indice + 1];
    const prochain = file[0];
    if (!prochain) return undefined;
    return morceauxAVoix(prochain.texte ?? passages().find((p) => p.id === prochain.id)?.texte ?? "")[0];
  }

  async function direNaturel() {
    if (!regle.telechargee) {
      invite.hidden = false;
      sansVoix.hidden = true;
      return afficher("pause");
    }
    if (indice >= morceaux.length && !suivant()) return arreter();
    const ceTour = ++tour;
    afficher("lecture");
    try {
      contexte ??= new AudioContext();
      void contexte.resume();
      await piper.charger((part) => { if (ceTour === tour) sansVoix.textContent = `Téléchargement de la voix : ${Math.round(part * 100)} %`; });
      if (ceTour !== tour) return;
      sansVoix.textContent = "Voix naturelle BookAlvo : calculée sur cet appareil, aucun texte n'est envoyé.";
      const { son, frequence } = await sonDe(morceaux[indice] ?? "");
      if (ceTour !== tour) return;
      const tampon = contexte.createBuffer(1, Math.max(1, son.length), frequence);
      tampon.copyToChannel(/** @type {Float32Array<ArrayBuffer>} */ (son), 0);
      source = contexte.createBufferSource();
      source.buffer = tampon;
      source.connect(contexte.destination);
      source.onended = () => {
        if (ceTour === tour) enchainer(ceTour);
      };
      source.start();
      const apres = phraseSuivante();
      if (apres) void sonDe(apres).catch(() => {});
    } catch {
      if (ceTour !== tour) return;
      // Appareil trop ancien, mémoire insuffisante, fichier absent : la voix de l'appareil prend le relais.
      enPanne = true;
      piper.arreter();
      listerVoix();
      if (synthese) dire();
      else arreter();
    }
  }

  function dire() {
    if (avecPiper()) return void direNaturel();
    if (!synthese) return;
    if (indice >= morceaux.length && !suivant()) return arreter();
    const phrase = new SpeechSynthesisUtterance(morceaux[indice] ?? "");
    const choisie = voixGoogle() ?? voix().find((v) => v.voiceURI === regle.voix) ?? voix()[0];
    try { source?.stop(); } catch { /* déjà arrêtée */ }
    if (choisie) phrase.voice = choisie;
    phrase.lang = choisie?.lang ?? langue;
    phrase.rate = Number(regle.vitesse);
    const ceTour = ++tour;
    phrase.onend = () => {
      if (ceTour === tour) enchainer(ceTour);
    };
    phrase.onerror = (e) => {
      // « interrupted » et « canceled » suivent notre propre arrêt.
      if (ceTour === tour && e.error !== "interrupted" && e.error !== "canceled") arreter();
    };
    afficher("lecture");
    synthese.speak(phrase);
  }

  function commencer() {
    const { passageId, selection } = depart();
    const tous = passages();
    if (selection.trim()) file = [{ id: passageId, texte: selection }];
    else {
      const debut = Math.max(0, tous.findIndex((p) => p.id === passageId));
      file = tous.slice(debut).map((p) => ({ id: p.id }));
    }
    morceaux = [];
    indice = 0;
    dire();
  }

  // La pause interrompt la voix et redit la phrase à la reprise : la pause native est ignorée sur plusieurs navigateurs mobiles.
  function pause() {
    if (etat !== "lecture") return;
    taire();
    afficher("pause");
  }

  function arreter() {
    taire();
    invite.hidden = true;
    file = [];
    morceaux = [];
    indice = 0;
    surligner(null);
    afficher("arret");
  }

  function fermer() {
    arreter();
    barre.hidden = true;
    afficher("arret");
    if (declencheur.isConnected) declencheur.focus({ preventScroll: true });
  }

  /** Ouvre la barre et lance la lecture ; pendant la lecture, met en pause ou reprend. */
  function basculer() {
    if (!synthese && !embarquee) return;
    if (barre.hidden) {
      barre.hidden = false;
      listerVoix();
      return commencer();
    }
    if (etat === "lecture") pause();
    else if (etat === "pause") dire();
    else commencer();
  }

  // Un autre onglet ou un rechargement ne doit pas laisser la voix parler seule.
  const quitter = () => arreter();
  addEventListener("pagehide", quitter);
  afficher("arret");

  return {
    declencheur,
    barre,
    basculer,
    get disponible() { return Boolean(synthese) || embarquee; },
    get ouverte() { return !barre.hidden; },
    fermer() {
      removeEventListener("pagehide", quitter);
      synthese?.removeEventListener?.("voiceschanged", listerVoix);
      arreter();
      piper.arreter();
      void contexte?.close();
      barre.hidden = true;
    },
    fermerBarre: fermer,
  };
}
