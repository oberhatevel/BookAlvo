import { MESURES, conseils, estimer, moyenne, pointMedian, regularite } from "../moteur/intensite.js?v=6545e3d240";
import { paragraphes, styleDe } from "./calculs.js?v=6545e3d240";
import { bloc, creer, element, zone } from "./dom.js?v=6545e3d240";

const EXEMPLE = `La porte claqua. Léa bondit hors du lit, attrapa sa veste et courut vers l'escalier. En bas, quelqu'un criait son nom.

Elle s'arrêta sur le palier, le cœur serré. Depuis combien de temps n'avait-elle pas entendu cette voix ? La peur et la joie se mêlaient, et elle ne savait plus laquelle l'emportait.

Le hall baignait dans une lumière grise. Sur les murs, le papier peint jauni gardait la trace pâle des cadres disparus, et une odeur de cire froide flottait encore entre les meubles couverts de draps.

Elle descendit lentement, parce que rien, désormais, ne pressait plus, et que la certitude de le revoir lui paraissait soudain moins redoutable que l'attente qui l'avait précédée.`;

const REMARQUES = {
  regulier: "Style très régulier : vos paragraphes restent groupés autour du même point.",
  nuance: "Style régulier, avec des nuances d'un paragraphe à l'autre.",
  varie: "Style varié : le texte passe par des tons nettement différents.",
  contraste: "Style très contrasté : vérifiez que ces écarts de ton sont voulus.",
};
const texte = zone("texte");
const cles = /** @type {(keyof typeof MESURES)[]} */ (Object.keys(MESURES));
const fr = (/** @type {number} */ v) => v.toLocaleString("fr-FR", { maximumFractionDigits: 1 });

function analyser() {
  const points = paragraphes(texte.value).map((p, i) => ({ id: String(i + 1), mots: p.split(/\s+/).length, mesure: estimer(p) }))
    .filter((p) => p.mots >= 3);
  bloc("vide").hidden = points.length > 0;
  bloc("resultats").hidden = points.length === 0;
  if (points.length === 0) return;

  const m = moyenne(points.map((p) => p.mesure), points.map((p) => p.mots));
  bloc("jauges").replaceChildren(...cles.map((c) => {
    const jauge = creer("meter", { min: "0", max: "10", value: String(m[c]), id: `jauge-${c}` });
    return creer("div", {}, creer("dt", {}, MESURES[c]), creer("dd", {}, jauge, creer("span", {}, `${fr(m[c])} / 10`)));
  }));

  const median = pointMedian(points) ?? { x: 0, y: 0 };
  const r = regularite(points);
  const style = styleDe(median);
  const point = bloc("point");
  point.style.left = `${50 + median.x * 50}%`;
  point.style.top = `${50 - median.y * 50}%`;
  const halo = bloc("halo");
  halo.hidden = !r;
  if (r) {
    const taille = Math.min(100, Math.max(14, r.ecart * 100));
    halo.style.left = `${50 + r.x * 50}%`;
    halo.style.top = `${50 - r.y * 50}%`;
    halo.style.width = halo.style.height = `${taille}%`;
  }
  bloc("roue").setAttribute("aria-label", `Point médian du texte : style ${style.toLowerCase()}`);
  bloc("style").replaceChildren(creer("strong", {}, `Style médian : ${style}.`),
    style === "Neutre" ? " Le texte ne penche nettement d'aucun côté." : " C'est là que se situe la moitié de votre texte.");
  bloc("regularite").textContent = r ? REMARQUES[r.niveau] : "Avec un seul paragraphe, la régularité du style ne peut pas être estimée.";

  const pistes = conseils(points, true);
  bloc("titre-conseils").hidden = pistes.length === 0;
  bloc("conseils").replaceChildren(...pistes.map((c) => creer("li", {}, creer("strong", {}, c.titre), creer("span", {},
    c.passageId ? `${c.texte} (paragraphe ${c.passageId})` : c.texte))));
}

texte.addEventListener("input", analyser);
element("exemple", HTMLButtonElement).addEventListener("click", () => { texte.value = EXEMPLE; analyser(); });
element("effacer", HTMLButtonElement).addEventListener("click", () => { texte.value = ""; analyser(); texte.focus(); });
analyser();
