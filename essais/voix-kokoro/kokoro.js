// Voix Kokoro dans le navigateur : phonétisation (espeak-ng, WebAssembly) puis synthèse (modèle ONNX). Rien ne quitte l'appareil.
/* global ort, createPiperPhonemize */
const BASE = new URL("./voix/", import.meta.url).href;
const FREQUENCE = 24000;

/** @param {string} adresse */
const script = (adresse) => new Promise((ok, non) => {
  const s = document.createElement("script");
  s.src = adresse;
  s.onload = () => ok(undefined);
  s.onerror = () => non(new Error(`Chargement impossible : ${adresse}`));
  document.head.append(s);
});

const prets = new Map();
/** Charge le moteur, le modèle et la voix, une seule fois par modèle. @param {string} modele @param {(part: number) => void} [progres] */
export function charger(modele = "kokoro-v1.0.int8.onnx", progres) {
  if (!prets.has(modele)) prets.set(modele, (async () => {
    await Promise.all([script(`${BASE}ort.wasm.min.js`), script(`${BASE}piper_phonemize.js`)]);
    ort.env.wasm.wasmPaths = BASE;
    ort.env.wasm.numThreads = 1;
    const vocabulaire = await (await fetch(`${BASE}vocab.json`)).json();
    const styles = new Float32Array(await (await fetch(`${BASE}ff_siwis.bin`)).arrayBuffer());
    const reponse = await fetch(BASE + modele);
    const total = Number(reponse.headers.get("Content-Length")) || 0;
    const lecteur = reponse.body.getReader();
    const blocs = [];
    for (let recu = 0; ;) {
      const { done, value } = await lecteur.read();
      if (done) break;
      blocs.push(value);
      recu += value.length;
      if (total) progres?.(recu / total);
    }
    const session = await ort.InferenceSession.create(await new Blob(blocs).arrayBuffer(), { executionProviders: ["wasm"] });
    return { vocabulaire, styles, session };
  })());
  return prets.get(modele);
}

/** Phonèmes d'un texte français, en alphabet phonétique. @param {string} texte @returns {Promise<string[]>} */
export function phonemes(texte) {
  return new Promise((ok, non) => {
    createPiperPhonemize({
      print: (ligne) => ok(JSON.parse(ligne).phonemes),
      printErr: (ligne) => non(new Error(ligne)),
      locateFile: (nom) => BASE + nom,
    }).then((module) => module.callMain(["-l", "fr", "--input", JSON.stringify([{ text: texte.trim() }]), "--espeak_data", "/espeak-ng-data"]), non);
  });
}

/**
 * Dit un texte d'une phrase ou deux (510 phonèmes au plus).
 * @param {string} texte @param {{ vitesse?: number, modele?: string }} [options]
 */
export async function synthetiser(texte, { vitesse = 1, modele } = {}) {
  const { vocabulaire, styles, session } = await charger(modele);
  // La phonétisation colle les phrases entre elles : une espace est remise après chaque ponctuation forte.
  const tous = (await phonemes(texte)).join("").replace(/([.!?…])(?=\S)/g, "$1 ").normalize("NFD");
  const ignores = [...new Set([...tous].filter((c) => !(c in vocabulaire)))];
  const ids = [...tous].filter((c) => c in vocabulaire).map((c) => vocabulaire[c]).slice(0, 510);
  // Le style de la voix dépend de la longueur de la phrase : une ligne de 256 valeurs par nombre de phonèmes.
  const ligne = Math.min(Math.max(ids.length, 0), 509) * 256;
  const noms = session.inputNames;
  const entrees = {
    [noms.includes("input_ids") ? "input_ids" : "tokens"]: new ort.Tensor("int64", BigInt64Array.from([0, ...ids, 0].map(BigInt)), [1, ids.length + 2]),
    style: new ort.Tensor("float32", styles.slice(ligne, ligne + 256), [1, 256]),
    speed: new ort.Tensor("float32", [vitesse], [1]),
  };
  const sorties = await session.run(entrees);
  const son = /** @type {Float32Array} */ (Object.values(sorties)[0].data);
  return { son, frequence: FREQUENCE, ignores, phonemes: tous };
}
/** Fichier WAV mono 16 bits. @param {Float32Array} son @param {number} frequence */
export function wav(son, frequence) {
  const vue = new DataView(new ArrayBuffer(44 + son.length * 2));
  const ecrire = (/** @type {number} */ o, /** @type {string} */ t) => [...t].forEach((c, i) => vue.setUint8(o + i, c.charCodeAt(0)));
  ecrire(0, "RIFF"); vue.setUint32(4, 36 + son.length * 2, true); ecrire(8, "WAVEfmt "); vue.setUint32(16, 16, true); vue.setUint16(20, 1, true); vue.setUint16(22, 1, true);
  vue.setUint32(24, frequence, true); vue.setUint32(28, frequence * 2, true); vue.setUint16(32, 2, true); vue.setUint16(34, 16, true); ecrire(36, "data"); vue.setUint32(40, son.length * 2, true);
  son.forEach((v, i) => vue.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true));
  return new Blob([vue], { type: "audio/wav" });
}
