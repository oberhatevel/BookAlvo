// @ts-nocheck
// Calcul des voix embarquées, hors du fil principal : l'éditeur reste fluide pendant qu'une phrase est préparée.
// Script classique (importScripts) : les moteurs sont des bibliothèques qui posent des variables globales.
/* global ort, createPiperPhonemize */
const V = "?v=1a"; // à changer si un fichier de /voix/ est remplacé
// Poids approximatifs, en Mo, pour l'avancement du premier téléchargement.
const FICHIERS = {
  commun: { "piper_phonemize.wasm": 0.6, "piper_phonemize.data": 18 },
  piper: { "piper-fr-siwis-medium.json": 0.01, "piper-fr-siwis-medium.onnx": 70 },
  kokoro: { "kokoro-vocab.json": 0.01, "kokoro-ff_siwis.bin": 0.5, "kokoro-v1.0.int8.onnx": 92 },
};
let base = "";
const octets = new Map();
const moteurs = new Map();

/** Un fichier de /voix/, gardé sur l'appareil après le premier téléchargement. */
async function lire(nom, recu) {
  if (octets.has(nom)) return octets.get(nom);
  const adresse = base + nom + V;
  let cache = null;
  try { cache = await caches.open("bookalvo-voix"); } catch { /* navigation privée : pas de cache */ }
  let reponse = await cache?.match(adresse);
  if (!reponse) {
    reponse = await fetch(adresse);
    if (!reponse.ok) throw new Error(`Fichier de voix introuvable : ${nom}`);
    const lecteur = reponse.body.getReader();
    const blocs = [];
    for (;;) {
      const { done, value } = await lecteur.read();
      if (done) break;
      blocs.push(value);
      recu?.(value.length);
    }
    const blob = new Blob(blocs);
    try { await cache?.put(adresse, new Response(blob)); } catch { /* quota dépassé : le fichier sera retéléchargé */ }
    reponse = new Response(blob);
  }
  const tampon = await reponse.arrayBuffer();
  octets.set(nom, tampon);
  return tampon;
}

function charger(moteur, id) {
  if (!moteurs.has(moteur)) moteurs.set(moteur, (async () => {
    const noms = { ...FICHIERS.commun, ...FICHIERS[moteur] };
    const total = Object.values(noms).reduce((a, b) => a + b, 0) * 1e6;
    let somme = 0;
    const recu = (n) => { somme += n; postMessage({ id, progres: Math.min(1, somme / total) }); };
    if (typeof ort === "undefined") {
      importScripts(`${base}ort.wasm.min.js${V}`, `${base}piper_phonemize.js${V}`);
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.wasmPaths = { "ort-wasm-simd.wasm": `${base}ort-wasm-simd.wasm${V}`, "ort-wasm.wasm": `${base}ort-wasm.wasm${V}` };
    }
    for (const nom of Object.keys(noms)) await lire(nom, recu);
    const json = (nom) => JSON.parse(new TextDecoder().decode(octets.get(nom)));
    if (moteur === "piper") {
      const session = await ort.InferenceSession.create(octets.get("piper-fr-siwis-medium.onnx"), { executionProviders: ["wasm"] });
      octets.delete("piper-fr-siwis-medium.onnx");
      return { session, config: json("piper-fr-siwis-medium.json") };
    }
    const session = await ort.InferenceSession.create(octets.get("kokoro-v1.0.int8.onnx"), { executionProviders: ["wasm"] });
    octets.delete("kokoro-v1.0.int8.onnx");
    return { session, vocabulaire: json("kokoro-vocab.json"), styles: new Float32Array(octets.get("kokoro-ff_siwis.bin")) };
  })().catch((e) => { moteurs.delete(moteur); throw e; }));
  return moteurs.get(moteur);
}

/** Phonèmes d'un texte français, un caractère par élément. */
function phonemes(texte) {
  return new Promise((ok, non) => {
    createPiperPhonemize({
      print: (ligne) => ok(JSON.parse(ligne).phonemes),
      printErr: (ligne) => non(new Error(ligne)),
      wasmBinary: octets.get("piper_phonemize.wasm"),
      // Les données d'espeak-ng sont fournies depuis la mémoire : elles ne sont pas retéléchargées à chaque phrase.
      getPreloadedPackage: () => octets.get("piper_phonemize.data").slice(0),
      locateFile: (nom) => base + nom + V,
    }).then((module) => module.callMain(["-l", "fr", "--input", JSON.stringify([{ text: texte.trim() }]), "--espeak_data", "/espeak-ng-data"]), non);
  });
}

async function dire({ moteur, texte, vitesse = 1 }, id) {
  const m = await charger(moteur, id);
  const liste = await phonemes(texte);
  if (moteur === "piper") {
    // Chaque voix Piper a sa table : les phonèmes sont numérotés avec celle du modèle, séparés par le symbole de remplissage.
    const table = m.config.phoneme_id_map;
    const ids = [...table["^"]];
    for (const p of liste) if (table[p]) ids.push(...table[p], ...table["_"]);
    ids.push(...table["$"]);
    const { output } = await m.session.run({
      input: new ort.Tensor("int64", BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
      input_lengths: new ort.Tensor("int64", BigInt64Array.from([BigInt(ids.length)])),
      scales: new ort.Tensor("float32", [m.config.inference.noise_scale, m.config.inference.length_scale / vitesse, m.config.inference.noise_w]),
    });
    return { son: output.data, frequence: m.config.audio.sample_rate };
  }
  // Kokoro : la phonétisation colle les phrases entre elles ; une espace est remise après chaque ponctuation forte.
  const suite = liste.join("").replace(/([.!?…])(?=\S)/g, "$1 ").normalize("NFD");
  const ids = [...suite].filter((c) => c in m.vocabulaire).map((c) => m.vocabulaire[c]).slice(0, 510);
  // Le style de la voix dépend de la longueur : une ligne de 256 valeurs par nombre de phonèmes.
  const ligne = Math.min(ids.length, 509) * 256;
  const sorties = await m.session.run({
    [m.session.inputNames.includes("input_ids") ? "input_ids" : "tokens"]: new ort.Tensor("int64", BigInt64Array.from([0, ...ids, 0].map(BigInt)), [1, ids.length + 2]),
    style: new ort.Tensor("float32", m.styles.slice(ligne, ligne + 256), [1, 256]),
    speed: new ort.Tensor("float32", [vitesse], [1]),
  });
  return { son: Object.values(sorties)[0].data, frequence: 24000 };
}

// Une demande à la fois : les moteurs ne sont pas faits pour calculer deux phrases en même temps.
let file = Promise.resolve();
onmessage = ({ data }) => {
  if (data.base) return void (base = data.base);
  file = file.then(async () => {
    try {
      if (data.action === "charger") {
        await charger(data.moteur, data.id);
        return postMessage({ id: data.id, pret: true });
      }
      const { son, frequence } = await dire(data, data.id);
      const copie = new Float32Array(son);
      postMessage({ id: data.id, son: copie, frequence }, [copie.buffer]);
    } catch (e) {
      postMessage({ id: data.id, erreur: String(e?.message ?? e) });
    }
  });
};
