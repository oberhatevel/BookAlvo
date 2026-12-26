#!/usr/bin/env bash
# Récupère les voix embarquées dans le dossier indiqué (par défaut api/public/voix) : environ 200 Mo, non suivis par Git.
# Elles sont servies à l'adresse /voix/ et calculées dans le navigateur : aucun texte ne quitte l'appareil.
set -euo pipefail
cd "$(dirname "$0")/.."
sortie=$(realpath -m "${1:-api/public/voix}")
travail=$(mktemp -d); trap 'rm -rf "$travail"' EXIT
mkdir -p "$sortie"
(cd "$travail" && npm pack --silent @diffusionstudio/piper-wasm@1.0.0 onnxruntime-web@1.18.0 kokoro-js@1.2.1 >/dev/null && for f in *.tgz; do mkdir "x-$f" && tar xzf "$f" -C "x-$f"; done)
cp "$travail"/x-diffusionstudio-piper-wasm-*/package/build/piper_phonemize.{js,wasm,data} "$sortie/"
cp "$travail"/x-onnxruntime-web-*/package/dist/{ort.wasm.min.js,ort-wasm-simd.wasm,ort-wasm.wasm} "$sortie/"
cp "$travail"/x-kokoro-js-*/package/voices/ff_siwis.bin "$sortie/kokoro-ff_siwis.bin"
curl -fsSL --retry 3 https://github.com/rhasspy/piper/releases/download/v0.0.2/voice-fr-siwis-medium.tar.gz | tar xz -C "$travail"
cp "$travail/fr-siwis-medium.onnx" "$sortie/piper-fr-siwis-medium.onnx"
cp "$travail/fr-siwis-medium.onnx.json" "$sortie/piper-fr-siwis-medium.json"
curl -fsSL --retry 3 -o "$sortie/kokoro-v1.0.int8.onnx" https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.int8.onnx
curl -fsSL --retry 3 https://raw.githubusercontent.com/thewh1teagle/kokoro-onnx/main/src/kokoro_onnx/config.json \
  | python3 -c "import json,sys; json.dump(json.load(sys.stdin)['vocab'], open(sys.argv[1],'w'), ensure_ascii=False)" "$sortie/kokoro-vocab.json"
cp outils/voix-licences.txt "$sortie/LICENCES.txt"
echo "Voix en place : $(du -sm "$sortie" | cut -f1) Mo dans $sortie"
