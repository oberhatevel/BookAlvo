// Voix embarquées : Piper pour la lecture en direct, Kokoro pour le fichier audio. Le calcul se fait dans un fil séparé.

/** Dossier des voix sur le site, à côté de l'application. */
const BASE = new URL("../voix/", document.baseURI).href;

/** @type {Promise<boolean> | undefined} */
let presentes;
/** Les voix sont-elles installées sur ce site et calculables par ce navigateur ? */
export function voixEmbarquees() {
  presentes ??= typeof Worker === "undefined" || typeof WebAssembly === "undefined" ? Promise.resolve(false)
    : fetch(`${BASE}LICENCES.txt`, { method: "HEAD" }).then((r) => r.ok, () => false);
  return presentes;
}
export const LICENCES = `${BASE}LICENCES.txt`;

/**
 * Un fil de calcul. `arreter` l'interrompt net, même au milieu d'une phrase.
 * @param {"piper" | "kokoro"} moteur
 */
export function ouvrirVoix(moteur) {
  /** @type {Worker | undefined} */
  let ouvrier;
  let numero = 0;
  /** @type {Map<number, { ok: (v: any) => void, non: (e: Error) => void, progres?: ((part: number) => void) | undefined }>} */
  const attentes = new Map();
  function fil() {
    if (ouvrier) return ouvrier;
    ouvrier = new Worker(new URL("./ouvrier.js", import.meta.url));
    ouvrier.postMessage({ base: BASE });
    ouvrier.onmessage = ({ data }) => {
      const attente = attentes.get(data.id);
      if (!attente) return;
      if ("progres" in data) return attente.progres?.(data.progres);
      attentes.delete(data.id);
      if (data.erreur) attente.non(new Error(data.erreur));
      else attente.ok(data);
    };
    ouvrier.onerror = (e) => {
      for (const a of attentes.values()) a.non(new Error(e.message || "Le calcul de la voix a échoué."));
      attentes.clear();
    };
    return ouvrier;
  }
  /** @param {Record<string, unknown>} message @param {(part: number) => void} [progres] */
  const demander = (message, progres) => new Promise((ok, non) => {
    const id = ++numero;
    attentes.set(id, { ok, non, progres });
    fil().postMessage({ ...message, moteur, id });
  });
  return {
    /** Télécharge et prépare la voix. @param {(part: number) => void} [progres] part téléchargée, de 0 à 1 */
    charger: (progres) => demander({ action: "charger" }, progres).then(() => undefined),
    /** @param {string} texte @param {number} [vitesse] @returns {Promise<{ son: Float32Array, frequence: number }>} */
    dire: (texte, vitesse = 1) => /** @type {Promise<{ son: Float32Array, frequence: number }>} */ (demander({ action: "dire", texte, vitesse })),
    arreter() {
      ouvrier?.terminate();
      ouvrier = undefined;
      for (const a of attentes.values()) a.non(new Error("arrêt"));
      attentes.clear();
    },
  };
}

/** Fichier WAV mono 16 bits à partir de morceaux de son. @param {Float32Array[]} morceaux @param {number} frequence */
export function enWav(morceaux, frequence) {
  const longueur = morceaux.reduce((a, m) => a + m.length, 0);
  const vue = new DataView(new ArrayBuffer(44 + longueur * 2));
  const ecrire = (/** @type {number} */ o, /** @type {string} */ t) => [...t].forEach((c, i) => vue.setUint8(o + i, c.charCodeAt(0)));
  ecrire(0, "RIFF"); vue.setUint32(4, 36 + longueur * 2, true); ecrire(8, "WAVEfmt "); vue.setUint32(16, 16, true); vue.setUint16(20, 1, true); vue.setUint16(22, 1, true);
  vue.setUint32(24, frequence, true); vue.setUint32(28, frequence * 2, true); vue.setUint16(32, 2, true); vue.setUint16(34, 16, true); ecrire(36, "data"); vue.setUint32(40, longueur * 2, true);
  let position = 44;
  for (const m of morceaux) for (let i = 0; i < m.length; i++, position += 2) vue.setInt16(position, Math.max(-1, Math.min(1, m[i] ?? 0)) * 32767, true);
  return new Blob([vue], { type: "audio/wav" });
}
