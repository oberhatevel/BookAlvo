// Roue Alvo : réécrire une sélection selon deux axes continus.
// Horizontal : plus simple (gauche) à plus soutenu (droite). Vertical : plus d'action (bas) à plus d'émotion (haut).
/** @import { CibleRoue, ReglageRoue } from "../types.d.ts" */
/** @import { Livre } from "../livre/livre.js?v=a6d7f16f1c" */
import { h, ouvrirDialogue, remplir } from "../noyau/dom.js?v=a6d7f16f1c";
import { lancerIa } from "./assistance.js?v=a6d7f16f1c";

const CLE = "bookalvo.roue";
/** @type {ReglageRoue} */
const DEFAUT = { x: 0, y: 0, idee: "", avant: true, apres: true };
const borne = (/** @type {number} */ v) => Math.max(-1, Math.min(1, Math.round(v * 100) / 100));

/** Le pictogramme : un rond noir, un point vert en haut à droite. */
export const pictoAlvo = () => h("span", { class: "picto-alvo", "aria-hidden": "true" });

/** @param {number} v @param {string} plus @param {string} moins */
const dire = (v, plus, moins) => {
  const ampleur = Math.abs(v);
  if (ampleur < 0.05) return "inchangé";
  return `${ampleur < 0.35 ? "un peu " : ampleur < 0.7 ? "" : "beaucoup "}${v > 0 ? plus : moins}`;
};
/** @param {Pick<ReglageRoue, "x" | "y">} r */
export const decrireReglage = ({ x, y }) => `Style : ${styleDe({ x, y })}. Registre : ${dire(x, "plus soutenu", "plus simple")}. Couleur : ${dire(y, "plus d'émotion", "plus d'action")}.`;

/** Les huit directions de la roue, en partant de la droite et en tournant vers le haut. Les diagonales mêlent deux axes. */
export const STYLES_ROUE = /** @type {const} */ (["Soutenu", "Lyrique", "Émouvant", "Intime", "Simple", "Percutant", "Vif", "Épique"]);
/** Le style que désigne un réglage : « Neutre » au centre. @param {Pick<ReglageRoue, "x" | "y">} r */
export const styleDe = ({ x, y }) => (Math.hypot(x, y) < 0.15 ? "Neutre" : STYLES_ROUE[((Math.round(Math.atan2(y, x) / (Math.PI / 4)) % 8) + 8) % 8] ?? "Neutre");

function dernierReglage() {
  try {
    const r = JSON.parse(localStorage.getItem(CLE) ?? "{}");
    return { ...DEFAUT, x: borne(Number(r.x) || 0), y: borne(Number(r.y) || 0), avant: r.avant !== false, apres: r.apres !== false };
  } catch {
    return DEFAUT;
  }
}

/**
 * @param {Livre} livre @param {CibleRoue} cible la sélection, dans un seul paragraphe
 * @param {ReglageRoue} [depart] sinon le dernier réglage utilisé, sans son idée
 * @param {() => void} [alaFermeture]
 */
export function ouvrirRoue(livre, cible, depart, alaFermeture) {
  const r = { ...(depart ?? dernierReglage()) };
  let lance = false;

  const point = h("span", { class: "roue-point" });
  const disque = h("div", { class: "roue-disque" }, h("span", { class: "roue-centre" }, "Neutre"), point);
  const lecture = h("p", { class: "roue-lecture", role: "status" });
  /** @param {"x" | "y"} axe @param {string} nom @param {string} moins @param {string} plus */
  const curseur = (axe, nom, moins, plus) => {
    const champ = h("input", {
      type: "range", min: "-100", max: "100", step: "1", id: `roue-${axe}`, "aria-describedby": `roue-${axe}-bornes`,
      oninput: () => {
        r[axe] = borne(Number(champ.value) / 100);
        // Le point reste dans le disque : l'autre axe cède.
        const autre = axe === "x" ? "y" : "x";
        const reste = Math.sqrt(Math.max(0, 1 - r[axe] ** 2));
        if (Math.abs(r[autre]) > reste) r[autre] = borne(Math.sign(r[autre]) * reste);
        rendre();
      },
    });
    return { champ, bloc: h("div", { class: "champ roue-curseur" }, h("label", { for: `roue-${axe}` }, nom), champ, h("small", { id: `roue-${axe}-bornes` }, h("span", null, moins), h("span", null, plus))) };
  };
  const registre = curseur("x", "Registre", "Plus simple", "Plus soutenu");
  const couleur = curseur("y", "Couleur", "Plus d'action", "Plus d'émotion");
  const idee = h("input", { type: "text", id: "roue-idee", maxlength: 300, value: r.idee, oninput: () => { r.idee = idee.value; rendre(); } });
  /** @param {"avant" | "apres"} cle @param {string} libelle */
  const bascule = (cle, libelle) => {
    const case_ = h("input", { type: "checkbox", role: "switch", checked: r[cle], onchange: () => { r[cle] = case_.checked; } });
    return h("label", { class: "bascule-roue" }, case_, h("span", null, libelle));
  };
  const proposer = h("button", {
    onclick: () => {
      lance = true;
      try {
        localStorage.setItem(CLE, JSON.stringify({ x: r.x, y: r.y, avant: r.avant, apres: r.apres }));
      } catch { /* stockage indisponible : le réglage ne sera pas retenu */ }
      fermer();
      livre.vider();
      lancerIa(livre, { type: "roue", etapes: [{ passageIds: [cible.passageId], debut: cible.debut, fin: cible.fin, x: r.x, y: r.y, idee: r.idee.trim(), avant: r.avant, apres: r.apres }] }, alaFermeture);
    },
  }, "Voir le coût et proposer");

  function rendre() {
    point.style.left = `${50 + r.x * 50}%`;
    point.style.top = `${50 - r.y * 50}%`;
    registre.champ.value = String(Math.round(r.x * 100));
    couleur.champ.value = String(Math.round(r.y * 100));
    const immobile = Math.hypot(r.x, r.y) < 0.05;
    lecture.textContent = immobile && !r.idee.trim() ? "Déplacez le point, ou indiquez une idée à ajouter." : decrireReglage(r);
    proposer.disabled = immobile && !r.idee.trim();
  }

  /** @param {PointerEvent} e */
  const viser = (e) => {
    const cadre = disque.getBoundingClientRect();
    let x = ((e.clientX - cadre.left) / cadre.width) * 2 - 1;
    let y = 1 - ((e.clientY - cadre.top) / cadre.height) * 2;
    const rayon = Math.hypot(x, y);
    if (rayon > 1) [x, y] = [x / rayon, y / rayon];
    [r.x, r.y] = [borne(x), borne(y)];
    rendre();
  };
  disque.addEventListener("pointerdown", (e) => {
    disque.setPointerCapture(e.pointerId);
    viser(e);
  });
  disque.addEventListener("pointermove", (e) => {
    if (disque.hasPointerCapture(e.pointerId)) viser(e);
  });

  const fermer = ouvrirDialogue({ titre: "Roue Alvo", large: true, alaFermeture: () => { if (!lance) alaFermeture?.(); } }, () => {
    const corps = h("div", { class: "roue-alvo" });
    remplir(corps,
      h("div", null, h("small", null, "Texte original"), h("p", { class: "citation" }, cible.texte)),
      h("div", { class: "roue-reglage" },
        h("div", { class: "roue-cadre", "aria-hidden": "true" },
          h("span", { class: "roue-axe haut" }, "Plus d'émotion"), h("span", { class: "roue-axe bas" }, "Plus d'action"),
          h("span", { class: "roue-axe gauche" }, "Plus simple"), h("span", { class: "roue-axe droite" }, "Plus soutenu"),
          h("span", { class: "roue-coin haut droite" }, "Lyrique"), h("span", { class: "roue-coin haut gauche" }, "Intime"),
          h("span", { class: "roue-coin bas gauche" }, "Percutant"), h("span", { class: "roue-coin bas droite" }, "Épique"),
          disque),
        h("div", null,
          lecture, registre.bloc, couleur.bloc,
          h("p", { class: "actions" }, h("button", { class: "lien", onclick: () => { r.x = r.y = 0; rendre(); } }, "Remettre au centre")),
        ),
      ),
      h("div", { class: "champ" }, h("label", { for: "roue-idee" }, "Mot ou idée à ajouter (facultatif)"), idee,
        h("small", null, "Par exemple : « la gare », ou « elle hésite un instant ».")),
      h("fieldset", { class: "roue-portee" },
        h("legend", null, "Portée : ce que l'IA lit autour de la sélection"),
        bascule("avant", "Tenir compte de ce qui précède"),
        bascule("apres", "Tenir compte de ce qui suit"),
        h("small", null, "Seule la sélection est réécrite. Le texte autour sert au raccord.")),
      h("div", { class: "actions" }, proposer, h("button", { class: "discret", onclick: () => fermer() }, "Annuler")),
    );
    return corps;
  });
  rendre();
  return fermer;
}
