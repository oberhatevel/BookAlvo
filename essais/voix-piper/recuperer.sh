#!/usr/bin/env bash
# Récupère dans ./voix le moteur et la voix du prototype (environ 100 Mo, non suivis par Git).
# - phonétisation : @diffusionstudio/piper-wasm 1.0.0 (contient espeak-ng, sous licence GPL-3.0)
# - calcul : onnxruntime-web 1.18.0 (MIT)
# - voix : fr-siwis-medium, publiée avec Piper v0.0.2 (enregistrements SIWIS, licence CC BY 4.0)
set -euo pipefail
cd "$(dirname "$0")"
travail=$(mktemp -d); trap 'rm -rf "$travail"' EXIT
mkdir -p voix
(cd "$travail" && npm pack --silent @diffusionstudio/piper-wasm@1.0.0 onnxruntime-web@1.18.0 >/dev/null && for f in *.tgz; do mkdir "x-$f" && tar xzf "$f" -C "x-$f"; done)
cp "$travail"/x-diffusionstudio-piper-wasm-*/package/build/piper_phonemize.{js,wasm,data} voix/
cp "$travail"/x-onnxruntime-web-*/package/dist/{ort.wasm.min.js,ort-wasm-simd.wasm,ort-wasm.wasm} voix/
curl -fsSL https://github.com/rhasspy/piper/releases/download/v0.0.2/voice-fr-siwis-medium.tar.gz | tar xz -C "$travail"
cp "$travail/fr-siwis-medium.onnx" voix/fr-siwis-medium.onnx
cp "$travail/fr-siwis-medium.onnx.json" voix/fr-siwis-medium.json
du -sh voix
