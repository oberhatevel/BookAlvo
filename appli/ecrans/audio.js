// Fichier audio d'un chapitre, par la voix Kokoro calculée sur l'appareil : plus naturelle que la lecture en direct, mais lente.
import { h, ouvrirDialogue, remplir } from "../noyau/dom.js";
import { enWav, LICENCES, ouvrirVoix } from "../voix/moteur.js";
import { morceauxAVoix, PAUSE } from "./voix.js";

/** Durée lisible. @param {number} secondes */
const duree = (secondes) => (secondes < 90 ? `${Math.max(1, Math.round(secondes))} s` : `${Math.round(secondes / 60)} min`);

/** @param {{ titre: string, passages: { id: string, texte: string }[] }} options */
export function ouvrirAudio({ titre, passages }) {
  const voix = ouvrirVoix("kokoro");
  const phrases = passages.map((p) => morceauxAVoix(p.texte));
  const total = phrases.reduce((a, p) => a + p.length, 0);
  const mots = passages.reduce((a, p) => a + p.texte.split(/\s+/).filter(Boolean).length, 0);
  // Ordres de grandeur : 160 mots par minute d'écoute, et un calcul environ deux fois plus long que le son produit.
  const ecoute = (mots / 160) * 60;
  let enCours = false;
  /** @type {string | undefined} */
  let adresse;

  ouvrirDialogue({ titre: "Fichier audio du chapitre", alaFermeture: () => { voix.arreter(); if (adresse) URL.revokeObjectURL(adresse); } }, (fermer) => {
    const etat = h("p", { role: "status" });
    const barre = h("progress", { max: 1, value: 0, hidden: true, "aria-label": "Avancement du fichier audio" });
    const resultat = h("div", { class: "resultat-audio" });
    const lancer = h("button", { type: "button", disabled: total === 0, onclick: () => void generer() }, "Générer le fichier audio");
    const annuler = h("button", { type: "button", class: "discret", onclick: () => fermer() }, "Annuler");

    async function generer() {
      if (enCours) return;
      enCours = true;
      lancer.style.display = "none";
      barre.hidden = false;
      /** @type {Float32Array[]} */
      const sons = [];
      let frequence = 24000;
      let faites = 0;
      const debut = performance.now();
      try {
        etat.textContent = "Préparation de la voix…";
        await voix.charger((part) => { etat.textContent = `Téléchargement de la voix : ${Math.round(part * 100)} %`; });
        for (const [numero, paragraphe] of phrases.entries()) {
          for (const phrase of paragraphe) {
            const reste = faites > 0 ? ` · encore ${duree(((performance.now() - debut) / 1000 / faites) * (total - faites))} environ` : "";
            etat.textContent = `Paragraphe ${numero + 1} sur ${phrases.length}${reste}`;
            const r = await voix.dire(phrase);
            frequence = r.frequence;
            // Un court silence après chaque phrase.
            sons.push(r.son, new Float32Array(Math.round((frequence * PAUSE) / 1000)));
            barre.value = ++faites / total;
          }
          // Le double entre deux paragraphes.
          if (paragraphe.length > 0) sons.push(new Float32Array(Math.round((frequence * PAUSE) / 1000)));
        }
        const fichier = enWav(sons, frequence);
        adresse = URL.createObjectURL(fichier);
        const nom = `${titre.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || "chapitre"}.wav`;
        barre.hidden = true;
        etat.textContent = `Fichier prêt : ${duree(sons.reduce((a, s) => a + s.length, 0) / frequence)} d'écoute, ${(fichier.size / 1e6).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Mo.`;
        annuler.textContent = "Fermer";
        remplir(resultat, h("audio", { controls: true, src: adresse }),
          h("p", { class: "boutons" }, h("a", { class: "bouton", href: adresse, download: nom }, "Télécharger le fichier (WAV)")));
      } catch (e) {
        if (/** @type {Error} */ (e).message === "arrêt") return;
        barre.hidden = true;
        lancer.style.display = "";
        etat.textContent = "Le fichier audio n'a pas pu être produit sur cet appareil. La mémoire disponible est peut-être insuffisante.";
      } finally {
        enCours = false;
      }
    }

    return h("div", { class: "audio-chapitre" },
      total === 0 ? h("p", null, "Ce chapitre ne contient pas encore de texte.")
        : h("p", null, `« ${titre} » : environ ${duree(ecoute)} d'écoute. Le calcul se fait sur cet appareil, sans envoi du texte, et prend environ ${duree(ecoute * 2)} sur un ordinateur récent, davantage sur un téléphone.`),
      h("p", { class: "aide" }, "La voix (environ 110 Mo) est téléchargée au premier usage. Gardez cette fenêtre ouverte pendant le calcul. ",
        h("a", { href: LICENCES, target: "_blank", rel: "noreferrer" }, "Licences des voix")),
      etat, barre, resultat, h("p", { class: "boutons" }, lancer, annuler));
  });
}
