// Prépare les bibliothèques de l'application : un fichier par bibliothèque, chargé tel quel par le navigateur.
// À relancer uniquement après un changement de version : npm run bibliotheques
import { build } from "esbuild";
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";

const sortie = "appli/bibliotheques";
const version = (/** @type {string} */ nom) => JSON.parse(readFileSync(`node_modules/${nom}/package.json`, "utf8")).version;
const commun = { bundle: true, format: /** @type {const} */ ("esm"), minify: true, platform: /** @type {const} */ ("browser"), target: "es2022", legalComments: /** @type {const} */ ("none") };

await build({
  ...commun,
  stdin: {
    resolveDir: ".",
    contents: `
      export { Editor, Extension, Mark, Node } from "@tiptap/core";
      export { default as Bold } from "@tiptap/extension-bold";
      export { default as Italic } from "@tiptap/extension-italic";
      export { default as Text } from "@tiptap/extension-text";
      export { Placeholder, UndoRedo } from "@tiptap/extensions";
      export { Plugin, PluginKey } from "@tiptap/pm/state";
      export { Decoration, DecorationSet } from "@tiptap/pm/view";`,
  },
  outfile: `${sortie}/tiptap.js`,
});
await build({ ...commun, entryPoints: ["node_modules/docx/dist/index.mjs"], outfile: `${sortie}/docx.js` });
await build({ ...commun, stdin: { resolveDir: ".", contents: `import m from "mammoth/mammoth.browser.js"; export default m;` }, outfile: `${sortie}/mammoth.js` });
await build({ ...commun, stdin: { resolveDir: ".", contents: `export { Mp3Encoder } from "@breezystack/lamejs";` }, outfile: `${sortie}/lamejs.js` });
copyFileSync("node_modules/pdfjs-dist/build/pdf.min.mjs", `${sortie}/pdf.js`);
copyFileSync("node_modules/pdfjs-dist/build/pdf.worker.min.mjs", `${sortie}/pdf.worker.js`);

writeFileSync(`${sortie}/VERSIONS.md`, `# Bibliothèques embarquées

Fichiers produits par \`npm run bibliotheques\` : ne pas les modifier à la main.

| Fichier | Bibliothèque | Version | Licence |
|---|---|---|---|
| tiptap.js | Tiptap (cœur, gras, italique, annulation) et ProseMirror | ${version("@tiptap/core")} | MIT |
| docx.js | docx | ${version("docx")} | MIT |
| mammoth.js | Mammoth | ${version("mammoth")} | BSD-2-Clause |
| pdf.js, pdf.worker.js | PDF.js | ${version("pdfjs-dist")} | Apache-2.0 |
| lamejs.js | lamejs, encodeur MP3 (code source : https://github.com/gideonstele/lamejs) | ${version("@breezystack/lamejs")} | LGPL-3.0 |
`);
