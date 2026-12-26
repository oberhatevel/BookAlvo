// Lecture à voix haute du chapitre, par la voix du navigateur : gratuite, sans envoi par BookAlvo.
// La voix en ligne « Google français » est la seule proposée quand le navigateur l'offre ; ailleurs, une voix de l'appareil la remplace.
// Un paragraphe est dit phrase par phrase : la pause et le changement de vitesse reprennent à la phrase en cours.
import { h } from "../noyau/dom.js";

const CLE = "bookalvo.voix";
const VITESSES = /** @type {const} */ ({ "0.8": "Lente", "1": "Normale", "1.2": "Rapide", "1.5": "Très rapide" });

/** Les phrases d'un paragraphe, regroupées en morceaux d'environ 220 caractères au plus : certains navigateurs coupent les longues tirades. @param {string} texte */
export function morceauxAVoix(texte) {
  const phrases = texte.replace(/\s+/g, " ").trim().match(/[^.!?…]+[.!?…]*["»”)]*\s*/g) ?? [];
  /** @type {string[]} */
  const morceaux = [];
  for (const phrase of phrases) {
    const dernier = morceaux[morceaux.length - 1];
    if (dernier !== undefined && dernier.length + phrase.length <= 220) morceaux[morceaux.length - 1] = dernier + phrase;
    else morceaux.push(phrase);
  }
  return morceaux.map((m) => m.trim()).filter(Boolean);
}

function reglages() {
  try {
    const r = JSON.parse(localStorage.getItem(CLE) ?? "{}");
    return { voix: typeof r.voix === "string" ? r.voix : "", vitesse: r.vitesse in VITESSES ? String(r.vitesse) : "1" };
  } catch {
    return { voix: "", vitesse: "1" };
  }
}

/**
 * @param {{
 *   passages: () => { id: string, texte: string }[],
 *   depart: () => { passageId: string | null, selection: string },
 *   surligner: (passageId: string | null) => void,
 *   langue?: string,
 * }} options
 *   `passages` : les paragraphes du chapitre, dans l'ordre, relus à chaque paragraphe (le texte peut changer pendant l'écoute).
 *   `depart` : le paragraphe du curseur et le texte sélectionné au moment du clic.
 */
export function lecteurVoix({ passages, depart, surligner, langue = "fr" }) {
  const synthese = "speechSynthesis" in window && "SpeechSynthesisUtterance" in window ? window.speechSynthesis : null;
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

  const declencheur = h("button", { class: "discret pour-voix", title: "Écouter (Alt+L)", "aria-pressed": "false", hidden: !synthese, onclick: () => basculer() }, "Écouter");
  const lecture = h("button", { type: "button", class: "icone" });
  const arret = h("button", { type: "button", class: "icone discret", "aria-label": "Arrêter la lecture", onclick: () => arreter() }, "■");
  const choixVoix = h("select", { "aria-label": "Voix", onchange: () => regler() });
  const choixVitesse = h("select", { "aria-label": "Vitesse", onchange: () => regler() },
    Object.entries(VITESSES).map(([v, nom]) => h("option", { value: v, selected: v === regle.vitesse }, nom)));
  const sansVoix = h("p", { class: "aide", hidden: true });
  const barre = h("div", { class: "barre-voix", role: "group", "aria-label": "Lecture à voix haute", hidden: true },
    lecture, arret, choixVoix, choixVitesse,
    h("button", { type: "button", class: "icone discret", "aria-label": "Fermer la lecture à voix haute", onclick: () => fermer() }, "✕"), sansVoix);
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
  function listerVoix() {
    const liste = voix();
    const google = Boolean(voixGoogle());
    choixVoix.replaceChildren(...liste.map((v) => h("option", { value: v.voiceURI, selected: v.voiceURI === regle.voix }, v.localService ? v.name : `${v.name} (en ligne)`)));
    choixVoix.hidden = liste.length < 2;
    sansVoix.textContent = google ? "Voix Google français, en ligne : le texte lu est envoyé à Google par votre navigateur."
      : liste.length > 0 ? "La voix Google français n'existe que dans Chrome sur ordinateur : une voix de cet appareil la remplace."
      : "Aucune voix française sur cet appareil : la lecture utilisera la voix par défaut.";
    sansVoix.hidden = barre.hidden;
  }
  synthese?.addEventListener?.("voiceschanged", listerVoix);

  function regler() {
    regle.voix = choixVoix.value;
    regle.vitesse = choixVitesse.value;
    try {
      localStorage.setItem(CLE, JSON.stringify(regle));
    } catch { /* réglage non gardé */ }
    // Le réglage s'applique tout de suite : la phrase en cours est redite.
    if (etat === "lecture") { tour++; synthese?.cancel(); dire(); }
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

  function dire() {
    if (!synthese) return;
    if (indice >= morceaux.length && !suivant()) return arreter();
    const phrase = new SpeechSynthesisUtterance(morceaux[indice] ?? "");
    const choisie = voixGoogle() ?? voix().find((v) => v.voiceURI === regle.voix) ?? voix()[0];
    if (choisie) phrase.voice = choisie;
    phrase.lang = choisie?.lang ?? langue;
    phrase.rate = Number(regle.vitesse);
    const ceTour = ++tour;
    phrase.onend = () => {
      if (ceTour !== tour) return;
      indice++;
      dire();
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
    tour++;
    synthese?.cancel();
    afficher("pause");
  }

  function arreter() {
    tour++;
    synthese?.cancel();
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
    if (!synthese) return;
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
    disponible: Boolean(synthese),
    get ouverte() { return !barre.hidden; },
    fermer() {
      removeEventListener("pagehide", quitter);
      synthese?.removeEventListener?.("voiceschanged", listerVoix);
      arreter();
      barre.hidden = true;
    },
    fermerBarre: fermer,
  };
}
