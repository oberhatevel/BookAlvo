#!/usr/bin/env bash
# Récupère dans ./voix le moteur, le modèle et la voix du prototype (environ 125 Mo, non suivis par Git).
# - phonétisation : @diffusionstudio/piper-wasm 1.0.0 (contient espeak-ng, sous licence GPL-3.0)
# - calcul : onnxruntime-web 1.18.0 (MIT)
# - modèle : Kokoro v1.0, version allégée « int8 » (Apache 2.0), publié par le projet kokoro-onnx
# - voix française ff_siwis et vocabulaire : paquet kokoro-js 1.2.1 et kokoro-onnx (Apache 2.0)
set -euo pipefail
cd "$(dirname "$0")"
travail=$(mktemp -d); trap 'rm -rf "$travail"' EXIT
mkdir -p voix
(cd "$travail" && npm pack --silent @diffusionstudio/piper-wasm@1.0.0 onnxruntime-web@1.18.0 kokoro-js@1.2.1 >/dev/null && for f in *.tgz; do mkdir "x-$f" && tar xzf "$f" -C "x-$f"; done)
cp "$travail"/x-diffusionstudio-piper-wasm-*/package/build/piper_phonemize.{js,wasm,data} voix/
cp "$travail"/x-onnxruntime-web-*/package/dist/{ort.wasm.min.js,ort-wasm-simd.wasm,ort-wasm.wasm} voix/
cp "$travail"/x-kokoro-js-*/package/voices/ff_siwis.bin voix/
curl -fsSL -o voix/kokoro-v1.0.int8.onnx https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.int8.onnx
curl -fsSL https://raw.githubusercontent.com/thewh1teagle/kokoro-onnx/main/src/kokoro_onnx/config.json | python3 -c "import json,sys; json.dump(json.load(sys.stdin)['vocab'], open('voix/vocab.json','w'), ensure_ascii=False)"
du -sh voix
