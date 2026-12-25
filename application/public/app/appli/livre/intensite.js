// Intensité d'un paragraphe, estimée dans le navigateur : action, émotion, rythme, style soutenu, complexité, description, de 0 à 10.
// C'est une estimation par indices (vocabulaire, ponctuation, longueur des phrases), pas une lecture du sens :
// l'analyse par l'IA, à la demande, la remplace paragraphe par paragraphe tant que le texte n'a pas changé.

/** @typedef {{ action: number, emotion: number, rythme: number, soutenu: number, complexite: number, description: number }} Mesure */

export const MESURES = /** @type {const} */ ({ action: "Action", emotion: "Émotion", rythme: "Rythme", soutenu: "Style soutenu", complexite: "Complexité", description: "Description" });

// Débuts de mots, sans accents. « cour » couvre courir, courut, courait, course.
const ACTION = "cour saut bond frapp cogn cri hurl ouvr ferm claqu tomb chut pouss tir attrap saisi lanc jet fui fuit fuy surg arrach heurt bouscul gliss grimp roul plong fonc ruer rua precipit degain brandi gifl mord griff tranch coup explos eclat bris cass tu poursui rattrap esquiv ripost attaqu combat lutt batt echapp enfui demarr freina accel tourn retourn lev dress recul avanc entr sorti arriv parti partit depart rejoign brusqu soudain aussitot vite hate depech".split(" ");
const EMOTION = "peur effro terr angoiss anxi inqui pani crain trembl frisson joie joy heureu bonheur ravi soulag espoir esper desesp trist chagrin pleur larm sanglot souffr douleur doulour mal coler rage furi fureur hain detest jalou honte honteu coupab regret remord amour aim ador tendr caress embrass coeur ame seul solitu abandon manqu nostalg emu emo emotion boulevers touch sourir sourit rire riait rit eclat gorge nou serr etouff soupir desir envie orgueil fier fierte humili melancol degout ecoeur surpris stupe sider choc pitie compass merci pardon helas".split(" ");
const DESCRIPTION = "couleur rouge bleu vert jaune noir blanc gris brun dore argent pale sombre clair lumie lueur ombre obscur brill luis terne odeur parfum senteur gout saveur bruit silence murmur rumeur son froid chaud tiede humide sec rugueu lisse doux mur fenetre porte plafond plancher sol toit facade rue ruelle place quai pont ciel nuage soleil lune etoil pluie vent brume brouillard neige arbre feuill herbe fleur jardin foret colline montagne mer riviere fleuve vague sable pierre bois metal verre tissu velours cuir meubl table chaise fauteuil lit lampe rideau tapis miroir tableau visage yeux regard cheveu barbe main doigt epaule silhouette vetement robe manteau chapeau long large etroit haut bas vaste petit grand immense minuscul ancien vieux vieil neuf epais mince rond carre".split(" ");
const LIAISONS = new Set("que qui dont lequel laquelle lesquels lesquelles auquel duquel ou quoique puisque lorsque tandis alors cependant neanmoins toutefois pourtant ainsi donc car or afin parce bien si comme quand depuis pendant malgre selon".split(" "));
const LITTERAIRES = new Set("neanmoins toutefois certes nonobstant quoique desormais jadis naguere guere point nul nulle maints maintes dont auquel duquel lequel laquelle lesquels lesquelles ainsi aussi cependant derechef desormais force fort afin lorsque tandis ou bien sinon voire outre parmi envers aupres auparavant dorenavant quiconque autrui".split(" ").filter((m) => m.length > 3));
const FAMILIERS = new Set("truc trucs machin ouais mec mecs meuf gars boulot bouquin bagnole fric pote potes super genre bref ok okay sympa marrant rigolo flic gamin gamins bouffe bouffer engueule engueuler ras foutre fout foutu putain merde zut bah ben hein quoi cool vachement carrement".split(" "));
const ETATS = new Set("etait etaient semblait semblaient paraissait paraissaient avait avaient ressemblait ressemblaient".split(" "));

/** @param {string} t */
const sansAccents = (t) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/œ/g, "oe");
/** @param {string[]} mots @param {string[]} debuts */
const compter = (mots, debuts) => mots.reduce((n, m) => n + (m.length > 2 && debuts.some((d) => m.startsWith(d) && (d.length > 3 || m.length <= d.length + 5)) ? 1 : 0), 0);
/** Ramène une densité entre 0 et 10, avec un plafond doux. @param {number} x @param {number} moitie valeur qui donne 5 */
const noter = (x, moitie) => Math.round(100 * (1 - Math.pow(0.5, Math.max(0, x) / moitie))) / 10;

/** @param {string} texte @returns {Mesure} */
export function estimer(texte) {
  const net = sansAccents(texte);
  const mots = net.match(/[a-z]+/g) ?? [];
  const n = mots.length;
  if (n < 3) return { action: 0, emotion: 0, rythme: 0, soutenu: 0, complexite: 0, description: 0 };
  const phrases = Math.max(1, (texte.match(/[.!?…]+(?=\s|$|[»"])/g) ?? []).length);
  const parPhrase = n / phrases;
  const part = (/** @type {number} */ k) => k / n;
  const dialogue = /^\s*[—–-]\s|[«“"]/.test(texte) ? 1 : 0;
  const vifs = (texte.match(/[!?]/g) ?? []).length / phrases;
  const longs = mots.filter((m) => m.length >= 9).length;
  const virgules = (texte.match(/[,;:]/g) ?? []).length / phrases;
  const imparfaits = mots.filter((m) => m.length > 5 && /(ait|aient)$/.test(m)).length + mots.filter((m) => ETATS.has(m)).length;
  const passesSimples = mots.filter((m) => m.length > 4 && /(a|erent|irent|urent|it|ut)$/.test(m) && !/(ait|ment|tion|ant|ent)$/.test(m.replace(/(erent|irent|urent)$/, ""))).length;

  // Mots porteurs de sens : sans les mots-outils, qui se répètent dans tout texte.
  const pleins = mots.filter((m) => m.length > 3 && !LIAISONS.has(m));
  // Passé simple en -âmes, -îtes, -èrent et subjonctif imparfait : marques d'un registre littéraire.
  const litteraires = (net.match(/\b[a-z]+(?:asse|assent|usse|ussent|isse|issent|ames|ates|imes|ites|umes|utes)\b/g) ?? []).length + (texte.match(/\b\p{L}+[âîû]t\b/gu) ?? []).length;
  // Des phrases courtes portent l'action ; de longues phrases à l'imparfait portent la description.
  const brievete = Math.max(0, (18 - parPhrase) / 18);
  return {
    action: noter(part(compter(mots, ACTION)) + part(passesSimples) * 0.35 + brievete * 0.035 + vifs * 0.01, 0.07),
    // Rythme : 10 pour des phrases très courtes et peu ponctuées, 0 pour de longues périodes. Le dialogue l'accélère.
    rythme: Math.round(10 * Math.max(0, Math.min(10, (34 - parPhrase) / 2.8 - virgules * 0.6 + dialogue * 0.8 + Math.min(1, vifs)))) / 10,
    // Style soutenu : richesse du vocabulaire (mots différents, mots rares par leur longueur), tournures et temps littéraires,
    // moins les marques du registre familier. La richesse est rapportée à la longueur : un texte long répète forcément plus.
    soutenu: noter(Math.max(0, new Set(pleins).size / Math.sqrt(2 * Math.max(pleins.length, 1)) - 1.6) * 0.09 + part(longs) * 0.45
      + part(mots.filter((m) => LITTERAIRES.has(m)).length + litteraires) * 2.2 - part(mots.filter((m) => FAMILIERS.has(m)).length) * 3, 0.16),
    emotion: noter(part(compter(mots, EMOTION)) + vifs * 0.03 + dialogue * 0.01, 0.055),
    complexite: noter((parPhrase - 6) / 60 + part(longs) * 0.5 + part(mots.filter((m) => LIAISONS.has(m)).length) * 0.5 + virgules * 0.02, 0.2),
    description: noter(part(compter(mots, DESCRIPTION)) + part(imparfaits) * 0.35 - dialogue * 0.02, 0.075),
  };
}

/** Empreinte courte d'un texte : une mesure de l'IA ne vaut que pour le texte qu'elle a lu. @param {string} texte */
export function empreinte(texte) {
  let h = 0x811c9dc5;
  for (let i = 0; i < texte.length; i++) h = Math.imul(h ^ texte.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, "0") + texte.length.toString(16);
}

/** @param {Mesure[]} mesures @param {number[]} poids @returns {Mesure} */
export function moyenne(mesures, poids) {
  const total = poids.reduce((a, b) => a + b, 0) || 1;
  /** @param {keyof Mesure} c */
  const m = (c) => Math.round(10 * mesures.reduce((s, x, i) => s + x[c] * (poids[i] ?? 0), 0) / total) / 10;
  return { action: m("action"), emotion: m("emotion"), rythme: m("rythme"), soutenu: m("soutenu"), complexite: m("complexite"), description: m("description") };
}

/**
 * @typedef {{ id: string, mots: number, mesure: Mesure }} Point
 * @typedef {{ titre: string, texte: string, passageId?: string }} Conseil
 */

/**
 * Conseils de lecture tirés des mesures : des pistes, pas des règles. Les plus utiles d'abord, cinq au plus.
 * @param {Point[]} points les paragraphes du chapitre, dans l'ordre
 * @param {boolean} fiction
 * @returns {Conseil[]}
 */
export function conseils(points, fiction) {
  /** @type {(Conseil & { poids: number })[]} */
  const trouves = [];
  const n = points.length;
  if (n === 0) return [];
  const mots = points.reduce((a, p) => a + p.mots, 0);
  /** @param {keyof Mesure} c */
  const moy = (c) => points.reduce((a, p) => a + p.mesure[c] * p.mots, 0) / (mots || 1);
  /** @param {keyof Mesure} c */
  const ecart = (c) => Math.sqrt(points.reduce((a, p) => a + (p.mesure[c] - moy(c)) ** 2, 0) / n);
  /**
   * La plus longue suite de paragraphes qui vérifient une condition.
   * @param {(m: Mesure) => boolean} condition
   */
  const suite = (condition) => {
    let meilleure = { debut: 0, longueur: 0, mots: 0 };
    let courante = { debut: 0, longueur: 0, mots: 0 };
    points.forEach((p, i) => {
      courante = condition(p.mesure) ? { debut: courante.longueur ? courante.debut : i, longueur: courante.longueur + 1, mots: courante.mots + p.mots } : { debut: 0, longueur: 0, mots: 0 };
      if (courante.mots > meilleure.mots) meilleure = courante;
    });
    return { ...meilleure, id: points[meilleure.debut]?.id };
  };
  /** @param {number} poids @param {string} titre @param {string} texte @param {string} [passageId] */
  const dire = (poids, titre, texte, passageId) => trouves.push({ poids, titre, texte, ...(passageId ? { passageId } : {}) });
  /** @param {{ longueur: number }} s */
  const combien = (s) => `${s.longueur} paragraphes de suite`;

  const dense = suite((m) => m.complexite >= 7);
  if (dense.longueur >= 2 && dense.mots >= 120) {
    dire(8 + dense.mots / 100, "Un passage dense", `${combien(dense)} demandent un effort soutenu. Coupez une ou deux longues phrases, ou glissez une phrase courte pour laisser le lecteur reprendre son souffle.`, dense.id);
  }
  const lent = suite((m) => m.description >= 6.5 && m.action <= 3);
  if (lent.longueur >= 2 && lent.mots >= 150) {
    dire(7 + lent.mots / 100, "Une description qui dure", `${combien(lent)} décrivent sans que rien ne se passe. ${fiction ? "Un geste, une réplique ou une pensée du personnage au milieu relancerait la lecture." : "Un exemple, un chiffre ou une question au milieu relancerait la lecture."}`, lent.id);
  }
  if (fiction) {
    const tendu = suite((m) => m.action >= 7 && m.emotion <= 2.5);
    if (tendu.longueur >= 3) {
      dire(6 + tendu.longueur, "De l'action sans réaction", `${combien(tendu)} enchaînent les événements sans laisser voir ce que ressent le personnage. Une réaction brève donnerait du poids à ce qui arrive.`, tendu.id);
    }
    const debut = points[0];
    if (n >= 4 && debut && debut.mesure.description >= 6.5 && debut.mesure.action <= 2.5 && debut.mots >= 60) {
      dire(5, "Une entrée en matière lente", "Le chapitre s'ouvre sur une description. Commencer dans la scène, puis décrire par touches, accroche mieux le lecteur.", debut.id);
    }
    const fin = points.slice(-2);
    const finale = fin.reduce((a, p) => a + Math.max(p.mesure.action, p.mesure.emotion), 0) / fin.length;
    if (n >= 5 && finale <= 2.5 && Math.max(moy("action"), moy("emotion")) >= 3.5) {
      dire(5.5, "Une fin de chapitre qui retombe", "Les derniers paragraphes sont moins intenses que le reste. Une question ouverte, une image forte ou un événement en suspens donne envie de tourner la page.", fin[0]?.id);
    }
    if (n >= 5 && moy("emotion") < 1.5) {
      dire(4, "Peu d'émotion visible", "Le chapitre montre peu ce que ressentent les personnages. Si c'est voulu, ignorez ce conseil ; sinon, une sensation ou une pensée par scène suffit souvent.");
    }
  } else if (moy("complexite") >= 6.5) {
    dire(6, "Un chapitre exigeant", "La complexité moyenne est élevée. Des phrases plus courtes, un terme défini à sa première apparition et un exemple par idée facilitent la lecture.");
  }
  if (n >= 6 && ecart("rythme") < 0.9) {
    const r = moy("rythme");
    dire(5, "Un rythme uniforme", r >= 6.5 ? "Le rythme reste rapide d'un bout à l'autre. Un paragraphe plus posé ferait ressortir les moments forts." : r <= 3.5 ? "Le rythme reste lent d'un bout à l'autre. Quelques phrases brèves aux moments clés réveilleraient la lecture." : "Le rythme varie peu. Alterner phrases longues et phrases brèves crée du relief.");
  }
  const long = points.reduce((a, p) => (p.mots > (a?.mots ?? 0) ? p : a), /** @type {Point | undefined} */ (undefined));
  if (long && long.mots >= 220) dire(3 + long.mots / 200, "Un très long paragraphe", `Ce paragraphe fait ${long.mots} mots. Le couper à un changement d'idée, de lieu ou de voix allège la page.`, long.id);

  return trouves.sort((a, b) => b.poids - a.poids).slice(0, 5).map(({ poids: _poids, ...c }) => c);
}

/**
 * Place d'un texte sur la roue Alvo : la médiane de ses paragraphes, pondérée par leur longueur.
 * Horizontalement, du plus simple (-1) au plus soutenu (1) ; verticalement, de l'action (-1) à l'émotion (1).
 * @param {Point[]} points
 * @returns {{ x: number, y: number } | null}
 */
export function pointMedian(points) {
  if (points.length === 0) return null;
  const total = points.reduce((a, p) => a + p.mots, 0) || 1;
  /** @param {(m: Mesure) => number} valeur */
  const mediane = (valeur) => {
    const tries = points.map((p) => ({ v: valeur(p.mesure), mots: p.mots })).sort((a, b) => a.v - b.v);
    let cumul = 0;
    for (const t of tries) {
      cumul += t.mots;
      if (cumul >= total / 2) return t.v;
    }
    return tries[tries.length - 1]?.v ?? 0;
  };
  let x = (mediane((m) => m.soutenu) - 5) / 5;
  let y = mediane((m) => m.emotion - m.action) / 10;
  const rayon = Math.hypot(x, y);
  if (rayon > 1) [x, y] = [x / rayon, y / rayon];
  return { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 };
}

/**
 * Régularité du style : écart type des paragraphes autour de leur moyenne sur la roue Alvo, pondéré par leur longueur.
 * L'écart est exprimé en rayon de la roue : 0 quand tous les paragraphes sont au même endroit.
 * @param {Point[]} points
 * @returns {{ x: number, y: number, ecart: number, registre: number, couleur: number, niveau: "regulier" | "nuance" | "varie" | "contraste" } | null}
 */
export function regularite(points) {
  if (points.length < 2) return null;
  const total = points.reduce((a, p) => a + p.mots, 0) || 1;
  /** Moyenne et écart type pondérés. @param {(m: Mesure) => number} valeur @returns {[number, number]} */
  const repartition = (valeur) => {
    const moyenne = points.reduce((a, p) => a + valeur(p.mesure) * p.mots, 0) / total;
    return [moyenne, Math.sqrt(points.reduce((a, p) => a + (valeur(p.mesure) - moyenne) ** 2 * p.mots, 0) / total)];
  };
  const [x, registre] = repartition((m) => (m.soutenu - 5) / 5);
  const [y, couleur] = repartition((m) => (m.emotion - m.action) / 10);
  const ecart = Math.hypot(registre, couleur);
  const arrondi = (/** @type {number} */ v) => Math.round(v * 100) / 100;
  return { x: arrondi(x), y: arrondi(y), ecart: arrondi(ecart), registre: arrondi(registre), couleur: arrondi(couleur), niveau: ecart < 0.12 ? "regulier" : ecart < 0.25 ? "nuance" : ecart < 0.45 ? "varie" : "contraste" };
}

/**
 * Part du texte dont le style paraît naturel, d'après les notes de l'IA : moyenne pondérée par la longueur, en pourcentage.
 * Seuls les paragraphes notés comptent. Une impression de lecture, jamais une preuve de l'origine du texte.
 * @param {{ mots: number, naturel?: number | undefined }[]} points
 * @returns {{ part: number, notes: number } | null}
 */
export function naturel(points) {
  const notes = points.filter((p) => typeof p.naturel === "number");
  const mots = notes.reduce((a, p) => a + p.mots, 0);
  if (notes.length === 0 || mots === 0) return null;
  return { part: Math.round(notes.reduce((a, p) => a + (p.naturel ?? 0) * p.mots, 0) / mots * 10), notes: notes.length };
}

/**
 * La jauge « naturel » dite à l'IA qui rédige la suite : la part mesurée, et ce qu'il faut en faire.
 * @param {{ part: number } | null} jauge
 * @returns {string | null}
 */
export function consigneNaturel(jauge) {
  if (!jauge) return null;
  const mesure = `Naturel du style : ${jauge.part} % du texte déjà écrit paraît d'une voix d'écrivain, ${100 - jauge.part} % paraît artificiel.`;
  return jauge.part >= 75 ? `${mesure} Garde cette voix : détails concrets et singuliers, rythme irrégulier, aucune tournure passe-partout.`
    : `${mesure} Écris cette section d'une voix plus naturelle : détails concrets et inattendus, phrases de longueurs inégales, pas d'énumération par trois, pas de transition convenue ni de phrase de conclusion moralisante.`;
}

/** Le récit seul : sans les répliques introduites par un tiret ni les paroles entre guillemets. @param {string} texte */
export const horsParoles = (texte) => texte.split("\n").filter((ligne) => !/^\s*[—–-]\s/.test(ligne)).join("\n")
  .replace(/«[^»]*(»|$)/g, " ").replace(/“[^”]*(”|$)/g, " ").replace(/"[^"]*("|$)/g, " ");

const CLICHES = [
  "il est important de", "il convient de", "il est essentiel de", "il est crucial de", "force est de constater", "en somme", "en definitive", "en conclusion", "en fin de compte",
  "dans un monde ou", "au coeur de", "au fil du temps", "a bien des egards", "plus que jamais", "un melange de", "une symphonie de", "un ballet de", "une danse de", "une tapisserie",
  "temoigne de", "temoignait de", "ne se contente pas de", "bien plus qu", "non seulement", "a la fois", "tout en", "ainsi que", "en effet", "par ailleurs", "de plus", "en outre",
  "c'est ainsi que", "il ne s'agit pas seulement", "rappelle que", "nous rappelle", "au-dela de", "un veritable", "une veritable", "empreint de", "empreinte de", "palpable",
  "indicible", "ineffable", "le poids de", "une lueur d'espoir", "retenait son souffle", "le coeur battant", "un frisson parcourut", "sans le savoir", "quelque chose avait change",
];

/**
 * Estimation sans IA du naturel d'un paragraphe, de 0 (paraît artificiel) à 10 (paraît naturel), ou null s'il est trop court.
 * Des indices de surface seulement : régularité des phrases, tournures passe-partout, énumérations par trois, débuts répétés, détails concrets.
 * Elle ne lit pas le sens : c'est un signal d'alerte, moins fiable que la note de l'IA.
 * @param {string} complet
 * @returns {number | null}
 */
export function estimerNaturel(complet) {
  // Les paroles des personnages ne sont pas jugées : une voix volontairement mécanique (un robot, une administration) est un choix d'auteur.
  const paroles = (complet.match(/[«—–“]/g) ?? []).length;
  const texte = horsParoles(complet);
  const mots = texte.trim().split(/\s+/).filter(Boolean);
  if (mots.length < 25) return null;
  const net = texte.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’]/g, "'");
  const phrases = texte.split(/(?<=[.!?…])\s+/).map((p) => p.trim()).filter((p) => p.split(/\s+/).length >= 2);
  const pour100 = (/** @type {number} */ n) => (n * 100) / mots.length;
  let note = 6;
  if (phrases.length >= 3) {
    // Des phrases de longueurs inégales : coefficient de variation, de 0,2 (très régulier) à 0,7 (très varié).
    const longueurs = phrases.map((p) => p.split(/\s+/).length);
    const moyenne = longueurs.reduce((a, b) => a + b, 0) / longueurs.length;
    const variation = Math.sqrt(longueurs.reduce((a, l) => a + (l - moyenne) ** 2, 0) / longueurs.length) / moyenne;
    note += 2.5 * (Math.min(1, Math.max(0, (variation - 0.2) / 0.5)) * 2 - 1);
    // Des débuts de phrase qui se répètent.
    const debuts = phrases.map((p) => (p.toLowerCase().match(/^[\p{L}']+/u) ?? [""])[0]);
    const repetes = debuts.filter((d, i) => d && debuts.indexOf(d) !== i).length / phrases.length;
    if (phrases.length >= 4) note -= 1.5 * Math.min(1, Math.max(0, repetes - 0.25) / 0.4);
  }
  note -= 2.5 * Math.min(1, pour100(CLICHES.reduce((a, c) => a + net.split(c).length - 1, 0)) / 3);
  // « X, Y et Z » : l'énumération par trois.
  const triades = (net.match(/[a-z'-]+(?: [a-z'-]+){0,3}, [a-z'-]+(?: [a-z'-]+){0,3},? et [a-z'-]+/g) ?? []).length;
  note -= 1.5 * Math.min(1, triades / Math.max(2, phrases.length / 2));
  // Détails concrets : chiffres, noms propres en cours de phrase, paroles rapportées.
  const concrets = (texte.match(/\d+/g) ?? []).length + (texte.match(/(?<=[\p{Ll},;:] )\p{Lu}[\p{Ll}-]+/gu) ?? []).length + paroles;
  note += 1.5 * Math.min(1, pour100(concrets) / 4);
  return Math.round(Math.min(10, Math.max(0, note)) * 2) / 2;
}
