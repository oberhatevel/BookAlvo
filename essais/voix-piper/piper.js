// Voix Piper dans le navigateur : phonétisation (espeak-ng, WebAssembly) puis synthèse (modèle ONNX). Rien ne quitte l'appareil.
/* global ort, createPiperPhonemize */
const BASE = new URL("./voix/", import.meta.url).href;
const MODELE = "fr-siwis-medium";

/** @param {string} adresse */
const script = (adresse) => new Promise((ok, non) => {
  const s = document.createElement("script");
  s.src = adresse;
  s.onload = () => ok(undefined);
  s.onerror = () => non(new Error(`Chargement impossible : ${adresse}`));
  document.head.append(s);
});

let pret;
/** Charge le moteur et la voix, une seule fois. @param {(part: number) => void} [progres] part du modèle reçue, de 0 à 1 */
export function charger(progres) {
  pret ??= (async () => {
    await Promise.all([script(`${BASE}ort.wasm.min.js`), script(`${BASE}piper_phonemize.js`)]);
    ort.env.wasm.wasmPaths = BASE;
    ort.env.wasm.numThreads = 1;
    const config = await (await fetch(`${BASE}${MODELE}.json`)).json();
    const reponse = await fetch(`${BASE}${MODELE}.onnx`);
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
    return { config, session };
  })();
  return pret;
}

/** @param {string} texte @param {string} voix */
async function phonemes(texte, voix) {
  return new Promise((ok, non) => {
    createPiperPhonemize({
      print: (ligne) => ok(JSON.parse(ligne).phonemes),
      printErr: (ligne) => non(new Error(ligne)),
      locateFile: (nom) => BASE + nom,
    }).then((module) => module.callMain(["-l", voix, "--input", JSON.stringify([{ text: texte.trim() }]), "--espeak_data", "/espeak-ng-data"]), non);
  });
}

/**
 * Dit un texte : renvoie le son (échantillons entre -1 et 1) et sa fréquence.
 * @param {string} texte @param {{ lenteur?: number }} [options] lenteur : 1 par défaut, plus grand = plus lent
 */
export async function synthetiser(texte, { lenteur = 1 } = {}) {
  const { config, session } = await charger();
  // Chaque voix a sa propre table : les phonèmes sont numérotés avec celle du modèle, séparés par le symbole de remplissage.
  const table = config.phoneme_id_map;
  const ids = [...table["^"]];
  for (const phoneme of await phonemes(texte, config.espeak.voice)) if (table[phoneme]) ids.push(...table[phoneme], ...table["_"]);
  ids.push(...table["$"]);
  const entrees = {
    input: new ort.Tensor("int64", BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
    input_lengths: new ort.Tensor("int64", BigInt64Array.from([BigInt(ids.length)])),
    scales: new ort.Tensor("float32", [config.inference.noise_scale, config.inference.length_scale * lenteur, config.inference.noise_w]),
  };
  const { output } = await session.run(entrees);
  return { son: /** @type {Float32Array} */ (output.data), frequence: config.audio.sample_rate };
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
