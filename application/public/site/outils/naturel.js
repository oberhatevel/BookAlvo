import { estimerNaturel, naturel } from "../moteur/intensite.js?v=6545e3d240";
import { paragraphes } from "./calculs.js?v=6545e3d240";
import { bloc, creer, element, zone } from "./dom.js?v=6545e3d240";

const texte = zone("texte");

function estimer() {
  const points = paragraphes(texte.value).map((p, i) => ({ numero: i + 1, texte: p, mots: p.split(/\s+/).length, naturel: estimerNaturel(p) ?? undefined }));
  const jauge = naturel(points);
  bloc("vide").hidden = jauge !== null;
  bloc("resultats").hidden = jauge === null;
  if (!jauge) return;
  bloc("part").textContent = `${jauge.part} % de style naturel`;
  element("jauge", HTMLMeterElement).value = jauge.part;
  const ignores = points.length - jauge.notes;
  bloc("lecture").textContent = (jauge.part >= 75 ? "Le texte paraît d'une voix personnelle." : jauge.part >= 50 ? "Le texte paraît plutôt naturel, avec des passages plus convenus." : "Plusieurs indices donnent au texte un air convenu.")
    + ` Estimation sur ${jauge.notes} paragraphe${jauge.notes > 1 ? "s" : ""}`
    + (ignores > 0 ? ` ; ${ignores} autre${ignores > 1 ? "s" : ""}, trop court${ignores > 1 ? "s" : ""} ou en dialogue, ${ignores > 1 ? "ne sont pas jugés" : "n'est pas jugé"}.` : ".");
  const faibles = points.filter((p) => typeof p.naturel === "number" && p.naturel <= 3);
  bloc("titre-passages").hidden = faibles.length === 0;
  bloc("passages").replaceChildren(...faibles.map((p) => creer("li", {},
    creer("strong", {}, `Paragraphe ${p.numero}`), creer("span", { class: "citation" }, p.texte.length > 160 ? `${p.texte.slice(0, 160).trimEnd()}…` : p.texte))));
}

texte.addEventListener("input", estimer);
element("effacer", HTMLButtonElement).addEventListener("click", () => { texte.value = ""; estimer(); texte.focus(); });
estimer();
