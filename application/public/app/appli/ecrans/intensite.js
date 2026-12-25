// Panneau « Intensité » : action, émotion, rythme, style soutenu, complexité et description, du début à la fin du chapitre ou par section.
// Estimation locale par défaut ; l'IA affine à la demande, et ses mesures valent tant que le paragraphe n'a pas changé.
/** @import { Livre } from "../livre/livre.js?v=7541e22f77" */
/** @import { Mesure } from "../livre/intensite.js?v=7541e22f77" */
import { MESURES, conseils, consigneNaturel, estimerNaturel, empreinte, estimer, moyenne, naturel, pointMedian, regularite } from "../livre/intensite.js?v=7541e22f77";
import { styleDe } from "./roue.js?v=7541e22f77";
import { h, pluriel, remplir, signaler } from "../noyau/dom.js?v=7541e22f77";
import { lancerIa } from "./assistance.js?v=7541e22f77";
import { pastilleSection, sectionsDuChapitre } from "./plan-detaille.js?v=7541e22f77";

const CLE = "bookalvo.intensite";
const SVG = "http://www.w3.org/2000/svg";
/** @param {string} nom @param {Record<string, string | number>} attributs @param {...SVGElement} enfants */
const s = (nom, attributs, ...enfants) => {
  const e = document.createElementNS(SVG, nom);
  for (const [k, v] of Object.entries(attributs)) e.setAttribute(k, String(v));
  e.append(...enfants);
  return e;
};
const lire = () => {
  try {
    return { actif: false, vue: "chapitre", .../** @type {{ actif?: boolean, vue?: string }} */ (JSON.parse(localStorage.getItem(CLE) ?? "{}")) };
  } catch {
    return { actif: false, vue: "chapitre" };
  }
};
/** @param {{ actif: boolean, vue: string }} r */
const garder = (r) => {
  try {
    localStorage.setItem(CLE, JSON.stringify(r));
  } catch { /* stockage refusé : le réglage vaut pour cette page */ }
};

/**
 * Courbe lissée passant par tous les points, sans dépasser leurs valeurs (interpolation cubique monotone).
 * @param {[number, number][]} p
 */
export function lisser(p) {
  const n = p.length;
  const f = (/** @type {number} */ v) => v.toFixed(1);
  const pente = p.slice(0, -1).map(([x, y], i) => ((p[i + 1]?.[1] ?? y) - y) / (((p[i + 1]?.[0] ?? x) - x) || 1));
  const m = p.map((_, i) => {
    const a = pente[i - 1];
    const b = pente[i];
    if (a === undefined) return b ?? 0;
    if (b === undefined) return a;
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  let d = `M${f(p[0]?.[0] ?? 0)},${f(p[0]?.[1] ?? 0)}`;
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = /** @type {[number, number]} */ (p[i]);
    const [x1, y1] = /** @type {[number, number]} */ (p[i + 1]);
    const t = (x1 - x0) / 3;
    d += ` C${f(x0 + t)},${f(y0 + (m[i] ?? 0) * t)} ${f(x1 - t)},${f(y1 - (m[i + 1] ?? 0) * t)} ${f(x1)},${f(y1)}`;
  }
  return d;
}

/**
 * Les paragraphes du chapitre avec leur mesure, leur section et leur origine.
 * @param {Livre} livre @param {string} chapitreId
 */
export function mesurer(livre, chapitreId) {
  const affinees = new Map((livre.projet.intensites[chapitreId]?.mesures ?? []).map((m) => [m.passageId, m]));
  const sections = sectionsDuChapitre(livre, chapitreId);
  const sectionDe = new Map(sections.flatMap((x) => x.passageIds.map((id) => /** @type {[string, typeof x]} */ ([id, x]))));
  /** @type {(typeof sections)[number] | undefined} */
  let courante;
  return livre.moteur.passagesDuChapitre(livre.id, chapitreId).filter((p) => p.texte.trim() && p.forme?.style !== "image").map((p) => {
    courante = sectionDe.get(p.id) ?? courante;
    const ia = affinees.get(p.id);
    const parIa = !!ia && ia.empreinte === empreinte(p.texte);
    /** @type {Mesure} */
    const estimee = estimer(p.texte);
    // Les analyses faites avant l'ajout du rythme ou du style soutenu n'en ont pas : ils restent estimés.
    const mesure = parIa && ia ? { action: ia.action, emotion: ia.emotion, rythme: ia.rythme ?? estimee.rythme, soutenu: ia.soutenu ?? estimee.soutenu, complexite: ia.complexite, description: ia.description } : estimee;
    return { id: p.id, mots: p.texte.trim().split(/\s+/).length, mesure, parIa, naturel: parIa ? ia?.naturel : undefined, naturelEstime: estimerNaturel(p.texte) ?? undefined, section: courante };
  });
}

/**
 * Les conseils de lecture du chapitre, en une ligne chacun, pour guider la rédaction des sections suivantes.
 * @param {Livre} livre @param {string} chapitreId
 */
export const conseilsPourRedaction = (livre, chapitreId) => {
  const points = mesurer(livre, chapitreId);
  // La jauge « naturel » passe en premier : le serveur accepte cinq lignes au plus.
  return [consigneNaturel(naturel(points)), ...conseils(points, livre.fiction).map((c) => `${c.titre} : ${c.texte}`)]
    .filter((c) => c !== null).slice(0, 5).map((c) => c.slice(0, 500));
};

/**
 * Range les mesures de l'IA dans le livre, liées au texte qu'elle a lu.
 * @param {Livre} livre @param {string} chapitreId @param {import("../types.d.ts").Resultats["intensite"]["paragraphes"]} lignes
 */
export function garderMesures(livre, chapitreId, lignes) {
  const textes = new Map(livre.moteur.passagesDuChapitre(livre.id, chapitreId).map((p) => [p.id, p.texte]));
  const mesures = lignes.filter((l) => textes.has(l.passageId)).map((l) => ({ ...l, empreinte: empreinte(textes.get(l.passageId) ?? "") }));
  return livre.modifierProjet({ intensites: { ...livre.projet.intensites, [chapitreId]: { analyseLe: new Date().toISOString(), mesures } } });
}

/**
 * @param {Livre} livre @param {string} chapitreId @param {(passageId: string) => void} montrer
 * @param {(passageId: string | null) => void} [surligner] surligne dans le texte le paragraphe que l'animation parcourt
 * @param {{ toujours?: boolean }} [options] toujours : sans interrupteur, pour la fenêtre flottante
 * @returns {{ element: HTMLElement, actualiser: () => void }}
 */
export function panneauIntensite(livre, chapitreId, montrer, surligner, options) {
  const reglage = lire();
  if (options?.toujours) reglage.actif = true;
  const element = h("div", { class: "intensite" });
  let cleVue = "";

  /** @param {ReturnType<typeof mesurer>} points */
  const courbes = (points) => {
    const L = 300;
    const H = 46;
    const pas = H + 30;
    const hauteur = Object.keys(MESURES).length * pas + 8;
    const total = points.reduce((a, p) => a + p.mots, 0) || 1;
    // L'abscisse suit la longueur du texte : un long paragraphe occupe plus de place.
    let x = 0;
    const places = points.map((p) => {
      const largeur = (L * p.mots) / total;
      const place = { x0: x, x1: x + largeur, milieu: x + largeur / 2 };
      x += largeur;
      return place;
    });
    const svg = s("svg", { viewBox: `-2 0 ${L + 4} ${hauteur}`, width: "100%", role: "img", "aria-label": "Intensité du début à la fin du chapitre" });
    points.forEach((p, i) => {
      const place = /** @type {(typeof places)[number]} */ (places[i]);
      if (p.section) svg.append(s("rect", { x: place.x0, y: 14, width: place.x1 - place.x0 + 0.2, height: hauteur - 16, class: `bande couleur-${p.section.couleur}` }));
    });
    Object.keys(MESURES).forEach((cle, rang) => {
      const c = /** @type {keyof Mesure} */ (cle);
      const y = 40 + rang * pas;
      const pts = points.map((p, i) => [/** @type {(typeof places)[number]} */ (places[i]).milieu, y + H - 4 - (p.mesure[c] / 10) * (H - 10)]);
      const premier = pts[0];
      const dernier = pts[pts.length - 1];
      if (!premier || !dernier) return;
      const trait = pts.length === 1 ? `M0,${premier[1]} L${L},${premier[1]}` : lisser(/** @type {[number, number][]} */ (pts));
      const aire = pts.length === 1 ? `${trait} L${L},${y + H - 2} L0,${y + H - 2} Z` : `${trait} L${dernier[0]?.toFixed(1)},${y + H - 2} L${premier[0]?.toFixed(1)},${y + H - 2} Z`;
      const nom = s("text", { x: 0, y: y - 6, class: "nom" });
      nom.textContent = MESURES[c];
      const valeur = s("text", { x: L, y: y - 6, class: "val", "text-anchor": "end" });
      valeur.textContent = `moyenne ${moyenne(points.map((p) => p.mesure), points.map((p) => p.mots))[c].toLocaleString("fr-FR")} / 10`;
      const sommet = points.reduce((m, p, i) => (p.mesure[c] > (points[m]?.mesure[c] ?? -1) ? i : m), 0);
      const pic = pts[sommet];
      svg.append(nom, valeur, s("path", { d: aire, class: "aire" }), s("path", { d: trait, class: "trait" }),
        ...(pic ? [s("circle", { cx: pic[0] ?? 0, cy: pic[1] ?? 0, r: 3.5, class: "pic" })] : []));
    });
    // Zones cliquables, une par paragraphe, au-dessus de tout.
    points.forEach((p, i) => {
      const place = /** @type {(typeof places)[number]} */ (places[i]);
      const zone = s("rect", { x: place.x0, y: 14, width: place.x1 - place.x0, height: hauteur - 16, class: "cible" });
      const titre = s("title", {});
      titre.textContent = `Paragraphe ${i + 1}${p.section ? `, ${p.section.section.titre}` : ""} : ${Object.entries(MESURES).map(([k, l]) => `${l.toLowerCase()} ${p.mesure[/** @type {keyof Mesure} */ (k)].toLocaleString("fr-FR")}`).join(", ")}${p.parIa ? " (IA)" : ""}`;
      zone.append(titre);
      zone.addEventListener("click", () => montrer(p.id));
      svg.append(zone);
    });
    return [h("h3", null, "Du début à la fin du chapitre"), svg,
      h("p", { class: "note" }, "Les bandes de couleur sont vos sections. Le point vert marque le sommet de chaque courbe. Un clic mène au paragraphe.")];
  };

  /** @param {Mesure} m */
  const barres = (m) => Object.entries(MESURES).map(([cle, nom]) => {
    const v = m[/** @type {keyof Mesure} */ (cle)];
    return h("div", { class: "barre-mesure" }, h("span", null, nom), h("i", null, h("b", { style: `width: ${v * 10}%` })), h("em", null, v.toLocaleString("fr-FR", { minimumFractionDigits: 1 })));
  });

  /** @param {ReturnType<typeof mesurer>} points */
  const parSection = (points) => {
    /** @type {Map<string, typeof points>} */
    const groupes = new Map();
    for (const p of points) {
      const cle = p.section?.section.id ?? "";
      groupes.set(cle, [...(groupes.get(cle) ?? []), p]);
    }
    return [h("h3", null, "Moyenne sur 10"), ...[...groupes].map(([, liste]) => {
      const section = liste[0]?.section;
      const premier = liste[0]?.id;
      return h("div", { class: `carte-mesure ${section ? `couleur-${section.couleur}` : ""}` },
        h("button", { class: "lien", onclick: () => premier && montrer(premier) }, section ? [pastilleSection(section.couleur), `${section.numero}. ${section.section.titre}`] : "Texte hors section"),
        barres(moyenne(liste.map((p) => p.mesure), liste.map((p) => p.mots))));
    }),
    groupes.size === 1 && groupes.has("") && h("p", { class: "note" }, "Ce chapitre n'a pas de section : créez un plan détaillé dans « Rédiger » pour comparer ses parties.")];
  };

  /** Le point médian du chapitre sur la roue Alvo. @param {ReturnType<typeof mesurer>} points */
  const position = (points) => {
    const m = pointMedian(points);
    if (!m) return null;
    const style = styleDe(m);
    const r = regularite(points);
    const taille = Math.min(100, Math.max(14, (r?.ecart ?? 0) * 100));
    const REMARQUES = {
      regulier: ["Style très régulier", "Vos paragraphes restent groupés autour du même point. Le ton est tenu ; sur un long chapitre, une rupture ponctuelle peut éviter la monotonie."],
      nuance: ["Style régulier, avec des nuances", "Le ton reste reconnaissable d'un paragraphe à l'autre, avec de légères variations."],
      varie: ["Style varié", "Le chapitre passe par des tons nettement différents. C'est un atout si ces changements suivent les scènes."],
      contraste: ["Style très contrasté", "Les paragraphes s'éloignent beaucoup les uns des autres. Vérifiez que ces écarts sont voulus et non des ruptures de ton."],
    };
    const remarque = r && REMARQUES[r.niveau];
    const axe = r && (r.registre > r.couleur * 1.3 ? " Les écarts portent surtout sur le registre, du simple au soutenu." : r.couleur > r.registre * 1.3 ? " Les écarts portent surtout sur l'équilibre entre émotion et action." : "");
    const point = h("span", { class: "point" });
    /** @param {{ x: number, y: number }} p */
    const placer = (p) => { point.style.left = `${50 + p.x * 50}%`; point.style.top = `${50 - p.y * 50}%`; };
    placer(m);
    // Lecture animée : le point passe d'un paragraphe au suivant, à une vitesse proportionnelle à leur longueur.
    const trajet = points.map((p) => {
      let [x, y] = [(p.mesure.soutenu - 5) / 5, (p.mesure.emotion - p.mesure.action) / 10];
      const rayon = Math.hypot(x, y);
      if (rayon > 1) [x, y] = [x / rayon, y / rayon];
      return { x, y, mots: p.mots, id: p.id };
    });
    let image = 0;
    const lecture = h("button", { type: "button", class: "lecture-roue" });
    const arret = h("button", { type: "button", class: "lecture-roue arret-roue discret", "aria-label": "Arrêter l'animation", hidden: true }, "■");
    // Temps de lecture déjà écoulé avant la dernière reprise : la pause garde le point et le surlignage où ils sont.
    let ecoule = 0;
    let depart = 0;
    let surligne = "";
    /** @param {"arret" | "lecture" | "pause"} mode */
    const etat = (mode) => {
      lecture.textContent = mode === "lecture" ? "❚❚" : "▶";
      lecture.setAttribute("aria-label", mode === "lecture" ? "Mettre l'animation en pause" : mode === "pause" ? "Reprendre l'animation" : "Animer la lecture du chapitre");
      arret.hidden = mode === "arret";
    };
    etat("arret");
    const arreter = () => { cancelAnimationFrame(image); image = 0; ecoule = 0; surligne = ""; surligner?.(null); etat("arret"); placer(m); };
    arret.onclick = arreter;
    lecture.onclick = () => {
      if (image) {
        cancelAnimationFrame(image);
        image = 0;
        ecoule += performance.now() - depart;
        return etat("pause");
      }
      const total = trajet.reduce((a, p) => a + p.mots, 0) || 1;
      const duree = Math.min(24000, Math.max(4000, trajet.length * 900));
      depart = performance.now();
      etat("lecture");
      /** @param {number} t */
      const avancer = (t) => {
        if (!point.isConnected) return void (image = 0, surligner?.(null));
        const lu = ((ecoule + t - depart) / duree) * total;
        if (lu >= total) return arreter();
        let cumul = 0;
        let i = 0;
        while (i < trajet.length - 1 && cumul + (trajet[i]?.mots ?? 0) <= lu) cumul += trajet[i++]?.mots ?? 0;
        const [a, b] = [trajet[i], trajet[Math.min(i + 1, trajet.length - 1)]];
        if (a && a.id !== surligne) surligner?.((surligne = a.id));
        if (a && b) {
          // Passage adouci d'un paragraphe au suivant.
          const k = Math.min(1, Math.max(0, (lu - cumul) / a.mots));
          const doux = k * k * (3 - 2 * k);
          placer({ x: a.x + (b.x - a.x) * doux, y: a.y + (b.y - a.y) * doux });
        }
        image = requestAnimationFrame(avancer);
      };
      image = requestAnimationFrame(avancer);
    };
    return h("section", { class: "position-roue" },
      h("div", { class: "titre-roue" }, h("h3", null, "Votre chapitre sur la roue Alvo"), trajet.length > 1 && h("span", { class: "commandes-roue" }, arret, lecture)),
      h("div", { class: "mini-roue", role: "img", "aria-label": `Point médian du chapitre : style ${style.toLowerCase()}` },
        h("span", { class: "axe haut" }, "Émotion"), h("span", { class: "axe bas" }, "Action"), h("span", { class: "axe gauche" }, "Simple"), h("span", { class: "axe droite" }, "Soutenu"),
        h("span", { class: "coin haut droite" }, "Lyrique"), h("span", { class: "coin haut gauche" }, "Intime"),
        h("span", { class: "coin bas gauche" }, "Percutant"), h("span", { class: "coin bas droite" }, "Épique"),
        h("div", { class: "disque" },
          // Le halo est centré sur la moyenne des paragraphes ; son diamètre vaut deux écarts types.
          h("span", { class: "halo", style: `left: ${50 + (r?.x ?? m.x) * 50}%; top: ${50 - (r?.y ?? m.y) * 50}%; width: ${taille}%; height: ${taille}%` }),
          point)),
      h("p", null, h("strong", null, `Style médian : ${style}.`), " ",
        style === "Neutre" ? "Le chapitre ne penche nettement d'aucun côté." : "C'est là que se situe la moitié de votre texte. La roue Alvo, sur une sélection, permet de déplacer un passage vers un autre style."),
      remarque && r && h("p", { class: "regularite" }, h("strong", null, `${remarque[0]}.`), ` ${remarque[1]}${r.niveau === "regulier" ? "" : axe} `,
        h("small", null, `Écart type : ${String(r.ecart).replace(".", ",")} rayon de roue. Le halo, centré sur la moyenne, le représente ; le point plein est la médiane.`)));
  };

  /** Jauge « naturel » : n'existe qu'après une évaluation par l'IA. @param {ReturnType<typeof mesurer>} points */
  const humain = (points) => {
    // La note de l'IA quand elle existe ; sinon l'estimation calculée sur l'appareil.
    const parIa = naturel(points);
    const n = parIa ?? naturel(points.map((p) => ({ mots: p.mots, naturel: p.naturelEstime })));
    const note = (/** @type {(typeof points)[number]} */ p) => (parIa ? p.naturel : p.naturelEstime);
    const faibles = points.filter((p) => { const v = note(p); return typeof v === "number" && v <= 3; });
    return h("section", { class: "jauge-naturel" },
      h("h3", null, "Naturel du style"),
      !n ? h("p", { class: "note" }, "Pas assez de texte pour une estimation : il faut au moins un paragraphe de 25 mots de récit, hors dialogues.") : [
        h("p", { class: "origine-jauge" }, parIa ? "Évalué par l'IA" : "Estimation sans IA"),
        h("div", { class: "jauge", role: "img", "aria-label": `Style naturel : ${n.part} %. Style artificiel : ${100 - n.part} %.` },
          h("span", { class: "part-naturel", style: `width: ${n.part}%` }), h("span", { class: "part-artificiel", style: `width: ${100 - n.part}%` })),
        h("p", { class: "legende-jauge" }, h("span", null, h("strong", null, `${n.part} %`), " écrivain, naturel"), h("span", null, h("strong", null, `${100 - n.part} %`), " artificiel, type IA")),
        n.notes < points.length && h("p", { class: "note" }, parIa ? `Calculé sur ${pluriel(n.notes, "paragraphe noté", "paragraphes notés")} par l'IA sur ${points.length}.`
          : `Calculé sur ${pluriel(n.notes, "paragraphe", "paragraphes")} sur ${points.length} : les plus courts et les dialogues ne sont pas estimés.`),
        faibles.length > 0 && h("p", null, `${pluriel(faibles.length, "paragraphe paraît", "paragraphes paraissent")} artificiel${faibles.length > 1 ? "s" : ""} : `,
          faibles.slice(0, 4).map((p, i) => [i > 0 && ", ", h("button", { class: "lien", onclick: () => montrer(p.id) }, `n° ${points.indexOf(p) + 1}`)]), faibles.length > 4 && "…"),
        h("p", { class: "note" }, parIa
          ? "Une impression de lecture donnée par l'IA, pas une détection : elle ne prouve pas qui a écrit le texte et peut se tromper dans les deux sens. Elle est transmise à l'IA quand elle rédige une section de ce chapitre."
          : "Un signal d'alerte calculé sur votre appareil, pas une détection : il repère la régularité des phrases, les tournures passe-partout et les énumérations par trois, sans lire le sens. Il se trompe souvent ; « Affiner avec l'IA » donne une évaluation plus fiable, seule transmise à la rédaction."),
      ]);
  };

  /** @param {ReturnType<typeof mesurer>} points */
  const pistes = (points) => {
    const liste = conseils(points, livre.fiction);
    return h("section", { class: "conseils-lecture" },
      h("h3", null, "Pour améliorer la lecture"),
      liste.length === 0 ? h("p", { class: "note" }, "Rien à signaler sur ce chapitre.")
        : h("ul", null, liste.map((c) => h("li", null, h("strong", null, c.titre), h("p", null, c.texte),
          c.passageId && h("button", { class: "lien", onclick: () => c.passageId && montrer(c.passageId) }, "Voir le passage")))),
      liste.length > 0 && h("p", { class: "note" }, "Des pistes tirées des mesures, pas des règles : vous restez juge de l'effet voulu. Elles sont transmises à l'IA quand elle rédige une section de ce chapitre, pour qu'elle en tienne compte."));
  };

  function dessiner() {
    const points = reglage.actif ? mesurer(livre, chapitreId) : [];
    const cle = JSON.stringify([reglage, points.map((p) => [p.id, p.mots, p.mesure, p.section?.section.id, p.section?.couleur])]);
    if (cle === cleVue) return;
    cleVue = cle;
    const interrupteur = h("input", {
      type: "checkbox", role: "switch", checked: reglage.actif,
      onchange: () => { reglage.actif = interrupteur.checked; garder(reglage); dessiner(); },
    });
    /** @param {string} vue @param {string} nom */
    const choix = (vue, nom) => h("button", { type: "button", "aria-pressed": String(reglage.vue === vue), onclick: () => { reglage.vue = vue; garder(options?.toujours ? { ...reglage, actif: lire().actif } : reglage); dessiner(); } }, nom);
    const parIa = points.filter((p) => p.parIa).length;
    remplir(element,
      !options?.toujours && h("label", { class: "bascule-roue" }, interrupteur, h("span", null, "Afficher l'intensité du texte")),
      !reglage.actif && h("p", { class: "note" }, "Six mesures, paragraphe par paragraphe : action, émotion, rythme, style soutenu, complexité et description. Rien ne change dans votre texte."),
      reglage.actif && points.length === 0 && h("p", { class: "note" }, "Ce chapitre n'a pas encore de texte."),
      reglage.actif && points.length > 0 && [
        h("div", { class: "segments", role: "group", "aria-label": "Vue" }, choix("chapitre", "Chapitre"), choix("sections", "Par section")),
        reglage.vue === "sections" ? parSection(points) : courbes(points),
        position(points),
        humain(points),
        pistes(points),
        h("div", { class: "origine-mesures" },
          h("p", { class: "note" }, parIa === 0 ? "Estimation calculée sur votre appareil, sans IA : elle repère le vocabulaire, la ponctuation et la longueur des phrases, pas le sens."
            : parIa === points.length ? "Mesures affinées par l'IA pour tout le chapitre."
              : `${pluriel(parIa, "paragraphe mesuré", "paragraphes mesurés")} par l'IA sur ${points.length} ; les autres, modifiés ou ajoutés depuis, sont estimés sans IA.`),
          h("button", { class: "discret", onclick: () => { livre.vider(); lancerIa(livre, { type: "intensite", etapes: [{ chapitreId }] }); } }, parIa ? "Affiner à nouveau avec l'IA" : "Affiner avec l'IA"),
          parIa > 0 && h("button", {
            class: "lien", onclick: () => {
              const { [chapitreId]: _retire, ...autres } = livre.projet.intensites;
              void livre.modifierProjet({ intensites: autres }).catch(signaler);
            },
          }, "Revenir à l'estimation sans IA")),
      ],
    );
  }
  dessiner();
  return { element, actualiser: dessiner };
}
