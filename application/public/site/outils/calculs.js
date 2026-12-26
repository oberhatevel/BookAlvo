// Calculs des outils gratuits. Aucune dépendance au navigateur : testés avec Node (tests/site.test.ts).

/** Formats de livre courants, en millimètres. Les marges sont des valeurs usuelles, modifiables par l'auteur. */
export const FORMATS = /** @type {const} */ ({
  poche: { nom: "Poche · 11 × 18 cm", largeur: 110, hauteur: 180, marge: 13 },
  "5x8": { nom: "12,7 × 20,3 cm (5 × 8 po)", largeur: 127, hauteur: 203.2, marge: 16 },
  a5: { nom: "A5 · 14,8 × 21 cm", largeur: 148, hauteur: 210, marge: 18 },
  "6x9": { nom: "15,2 × 22,9 cm (6 × 9 po)", largeur: 152.4, hauteur: 228.6, marge: 19 },
  a4: { nom: "A4 · 21 × 29,7 cm", largeur: 210, hauteur: 297, marge: 25 },
});

/** Épaisseur d'une page (une face), en millimètres. Valeurs publiées par Amazon KDP, ou calculées depuis le grammage. */
export const PAPIERS = /** @type {const} */ ({
  blanc: { nom: "Blanc 80 g (valeur KDP)", page: 0.0572 },
  creme: { nom: "Crème 80 g (valeur KDP)", page: 0.0635 },
  bouffant: { nom: "Bouffant 80 g, main de 1,8", page: 0.072 },
  couleur: { nom: "Couleur premium (valeur KDP)", page: 0.0596 },
});

const POINT = 25.4 / 72; // un point typographique, en millimètres
const CARACTERES_PAR_MOT = 6; // cinq lettres en moyenne en français, plus l'espace

/**
 * Estime le nombre de mots sur une page pleine, pour un caractère de labeur courant (Garamond, Minion…).
 * @param {{ largeur: number, hauteur: number, marge: number, corps: number, interligne: number }} page
 *   Dimensions en millimètres, corps en points, interligne en multiple du corps.
 * @returns {number}
 */
export function motsParPage({ largeur, hauteur, marge, corps, interligne }) {
  const bloc = { largeur: largeur - 2 * marge, hauteur: hauteur - 2 * marge };
  if (bloc.largeur <= 0 || bloc.hauteur <= 0 || corps <= 0 || interligne <= 0) return 0;
  // Largeur moyenne d'un caractère : environ 0,42 fois le corps.
  const parLigne = Math.floor(bloc.largeur / (0.42 * corps * POINT));
  const lignes = Math.floor(bloc.hauteur / (corps * interligne * POINT));
  return Math.floor((parLigne * lignes) / CARACTERES_PAR_MOT);
}

/**
 * @param {{ mots: number, motsParPage: number, remplissage?: number, liminaires?: number, epaisseurPage: number }} livre
 *   `remplissage` : part de la page réellement occupée (dialogues, fins de chapitre, intertitres).
 * @returns {{ pagesTexte: number, pages: number, dos: number }}
 *   `pages` est arrondi au nombre pair supérieur ; `dos` est en millimètres.
 */
export function estimerLivre({ mots, motsParPage: parPage, remplissage = 0.85, liminaires = 0, epaisseurPage }) {
  if (!(mots > 0) || !(parPage > 0) || !(remplissage > 0)) return { pagesTexte: 0, pages: 0, dos: 0 };
  const pagesTexte = Math.ceil(mots / (parPage * remplissage));
  const total = pagesTexte + Math.max(0, Math.round(liminaires));
  const pages = total + (total % 2);
  return { pagesTexte, pages, dos: Math.round(pages * epaisseurPage * 10) / 10 };
}

// --- Compteur de mots ----------------------------------------------------

const VIDES = new Set(
  ("alors au aucun aussi autre aux avant avec avoir bien car ce cela ces cet cette ceux chaque comme comment dans de des donc dont du elle elles en encore " +
    "entre est et etait ete etre eux fait faire fois il ils je la le les leur leurs lui ma mais me meme mes moi moins mon ne ni non nos notre nous on ont ou " +
    "par parce pas peu peut plus pour pourquoi quand que quel quelle quelles quels qui quoi sa sans se ses si son sont sous sur ta tandis te tes toi ton " +
    "tous tout toute toutes tres tu un une vos votre vous avait avaient sera serait ont etaient cest dun dune quil quelle lon jai nest").split(" "),
);

/** @param {string} mot */
const sansAccent = (mot) => mot.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * Compte les mots comme un traitement de texte : une suite de caractères entre deux espaces,
 * si elle contient au moins une lettre ou un chiffre. « L'auteur » compte donc pour un mot.
 * @param {string} texte
 */
export function compter(texte) {
  const mots = texte.split(/\s+/u).filter((m) => /[\p{L}\p{N}]/u.test(m));
  const signes = [...texte.replace(/[\r\n]+/g, "")].length;
  const sansEspaces = [...texte.replace(/\s/gu, "")].length;
  const phrases = (texte.match(/[^.!?…\s][^.!?…]*(?:[.!?…]+|$)/gu) ?? []).filter((p) => /[\p{L}\p{N}]/u.test(p)).length;
  const paragraphes = texte.split(/\n\s*\n|\r?\n/u).filter((p) => p.trim()).length;

  /** @type {Map<string, { mot: string, nombre: number }>} */
  const frequences = new Map();
  for (const brut of texte.toLowerCase().match(/[\p{L}\p{M}]+(?:-[\p{L}\p{M}]+)*/gu) ?? []) {
    // « l'auteur » : on ne garde que le mot plein.
    const cle = sansAccent(brut);
    if (cle.length < 4 || VIDES.has(cle)) continue;
    const entree = frequences.get(cle) ?? { mot: brut, nombre: 0 };
    entree.nombre++;
    frequences.set(cle, entree);
  }
  const repetitions = [...frequences.values()]
    .filter((f) => f.nombre > 1)
    .sort((a, b) => b.nombre - a.nombre || a.mot.localeCompare(b.mot, "fr"))
    .slice(0, 10);

  return {
    mots: mots.length,
    signes,
    sansEspaces,
    phrases,
    paragraphes,
    /** Le feuillet des éditeurs et des traducteurs : 1 500 signes, espaces comprises. */
    feuillets: Math.round((signes / 1500) * 10) / 10,
    /** En minutes : environ 230 mots par minute en lecture silencieuse, 150 à voix haute. */
    lecture: mots.length / 230,
    voixHaute: mots.length / 150,
    repetitions,
  };
}

/** @param {number} minutes */
export function duree(minutes) {
  if (minutes <= 0) return "0 min";
  if (minutes < 1) return "moins d'une minute";
  const total = Math.round(minutes);
  const heures = Math.floor(total / 60);
  const reste = total % 60;
  if (!heures) return `${total} min`;
  return reste ? `${heures} h ${String(reste).padStart(2, "0")}` : `${heures} h`;
}

// --- Plan de livre -------------------------------------------------------

/**
 * @typedef {object} ModelePlan
 * @property {string} nom
 * @property {string} pour À qui ce modèle convient.
 * @property {number} mots Longueur courante, proposée par défaut.
 * @property {{ titre: string, role: string, part: number, repetable?: boolean }[]} parties
 *   `part` : poids relatif dans le livre. `repetable` : chapitre à multiplier selon le nombre demandé.
 */

/** @type {Record<string, ModelePlan>} */
export const MODELES = {
  guide: {
    nom: "Guide pratique",
    pour: "Apprendre au lecteur à obtenir un résultat précis, étape par étape.",
    mots: 30000,
    parties: [
      { titre: "Introduction : la promesse", role: "Le problème du lecteur, le résultat promis et la façon d'utiliser le livre.", part: 6 },
      { titre: "Les bases à connaître", role: "Le vocabulaire et les principes indispensables, sans plus.", part: 10 },
      { titre: "Étape {n}", role: "Une action, son mode d'emploi, un exemple réel et les erreurs à éviter.", part: 12, repetable: true },
      { titre: "Les cas particuliers", role: "Les situations qui sortent du parcours type et comment les traiter.", part: 9 },
      { titre: "Conclusion : passer à l'action", role: "Le récapitulatif, un plan pour les trente premiers jours et les ressources utiles.", part: 5 },
    ],
  },
  expert: {
    nom: "Livre d'expert",
    pour: "Présenter votre méthode et asseoir votre crédibilité auprès de vos clients.",
    mots: 40000,
    parties: [
      { titre: "Introduction : pourquoi ce livre", role: "Votre légitimité, le lecteur visé et ce qu'il saura faire à la fin.", part: 6 },
      { titre: "Le constat", role: "Ce qui ne fonctionne plus, chiffres et sources à l'appui.", part: 10 },
      { titre: "La méthode en bref", role: "Vue d'ensemble de votre approche et de ses principes.", part: 8 },
      { titre: "Principe {n}", role: "Le principe, la preuve qu'il fonctionne, un cas client et sa mise en pratique.", part: 12, repetable: true },
      { titre: "Les objections courantes", role: "Les doutes légitimes du lecteur et vos réponses argumentées.", part: 8 },
      { titre: "Conclusion : et maintenant ?", role: "La synthèse et la prochaine étape concrète pour le lecteur.", part: 5 },
    ],
  },
  essai: {
    nom: "Essai",
    pour: "Défendre une thèse et convaincre par l'argumentation.",
    mots: 45000,
    parties: [
      { titre: "Introduction : la question", role: "La question posée, son enjeu et la thèse que vous allez défendre.", part: 7 },
      { titre: "L'état du débat", role: "Les positions existantes et ce qui leur manque.", part: 12 },
      { titre: "Argument {n}", role: "Une idée, ses preuves, ses limites et la transition vers la suivante.", part: 14, repetable: true },
      { titre: "Les contre-arguments", role: "Les meilleures objections à votre thèse, traitées honnêtement.", part: 10 },
      { titre: "Conclusion : ce que cela change", role: "La thèse reformulée et ses conséquences pratiques.", part: 6 },
    ],
  },
  temoignage: {
    nom: "Témoignage ou récit de vie",
    pour: "Raconter une expérience vécue et ce que vous en avez tiré.",
    mots: 50000,
    parties: [
      { titre: "Ouverture : le moment décisif", role: "Une scène forte qui donne envie de comprendre comment vous en êtes arrivé là.", part: 6 },
      { titre: "Avant", role: "Votre vie d'alors : ce que le lecteur doit savoir pour mesurer le changement.", part: 12 },
      { titre: "Épisode {n}", role: "Un moment du parcours : ce qui s'est passé, ce que vous avez ressenti et compris.", part: 14, repetable: true },
      { titre: "Le tournant", role: "L'instant où tout bascule et la décision que vous prenez.", part: 10 },
      { titre: "Aujourd'hui", role: "Ce qui a changé, ce que vous transmettez et ce qui reste ouvert.", part: 7 },
    ],
  },
  troisActes: {
    nom: "Roman en trois actes",
    pour: "Construire une intrigue classique : exposition, confrontation, résolution.",
    mots: 80000,
    parties: [
      { titre: "Acte I · Le monde ordinaire", role: "Le personnage, son quotidien et ce qui lui manque.", part: 10 },
      { titre: "Acte I · L'élément déclencheur", role: "L'événement qui rompt l'équilibre et pose la question du roman.", part: 7 },
      { titre: "Acte I · Le premier seuil", role: "Le personnage s'engage : il ne peut plus revenir en arrière.", part: 8 },
      { titre: "Acte II · Épreuve {n}", role: "Un obstacle plus difficile que le précédent, qui révèle le personnage.", part: 11, repetable: true },
      { titre: "Acte II · Le point médian", role: "Une révélation ou un revers qui change l'objectif ou les enjeux.", part: 8 },
      { titre: "Acte II · La crise", role: "Tout semble perdu ; le personnage doit changer pour continuer.", part: 9 },
      { titre: "Acte III · Le dénouement", role: "L'affrontement final, où le personnage répond à la question du roman.", part: 10 },
      { titre: "Acte III · Le nouvel équilibre", role: "Ce qui a changé pour le personnage et pour son monde.", part: 5 },
    ],
  },
  heros: {
    nom: "Voyage du héros",
    pour: "Structurer un récit d'aventure ou d'initiation en douze étapes.",
    mots: 90000,
    parties: [
      "Le monde ordinaire|Le héros chez lui, avant l'aventure.",
      "L'appel de l'aventure|Un problème ou un défi se présente.",
      "Le refus de l'appel|Le héros hésite : la peur, le doute, les attaches.",
      "La rencontre du mentor|Une aide, un conseil ou un objet le prépare au départ.",
      "Le passage du seuil|Il quitte son monde et entre dans l'inconnu.",
      "Épreuves, alliés et ennemis|Il apprend les règles du nouveau monde.",
      "L'approche du cœur du danger|Les préparatifs avant l'épreuve principale.",
      "L'épreuve suprême|Il affronte sa plus grande peur et frôle l'échec.",
      "La récompense|Il obtient ce qu'il était venu chercher.",
      "Le chemin du retour|Les conséquences le rattrapent ; il doit repartir.",
      "La résurrection|Une dernière épreuve prouve qu'il a changé.",
      "Le retour avec l'élixir|Il revient transformé, avec quelque chose à partager.",
    ].map((ligne) => {
      const [titre = "", role = ""] = ligne.split("|");
      return { titre, role, part: 8 };
    }),
  },
};

/**
 * @param {ModelePlan} modele
 * @param {{ mots: number, repetitions?: number }} options
 *   `repetitions` : nombre de chapitres pour la partie répétable du modèle.
 * @returns {{ titre: string, role: string, mots: number }[]}
 */
export function construirePlan(modele, { mots, repetitions = 4 }) {
  const fois = Math.min(20, Math.max(1, Math.round(repetitions)));
  const chapitres = modele.parties.flatMap((partie) =>
    partie.repetable
      ? Array.from({ length: fois }, (_, i) => ({ ...partie, titre: partie.titre.replace("{n}", String(i + 1)) }))
      : [partie],
  );
  const total = chapitres.reduce((somme, c) => somme + c.part, 0);
  // Arrondi à la centaine : un budget de mots est un repère, pas une mesure.
  return chapitres.map((c) => ({
    titre: c.titre,
    role: c.role,
    mots: Math.max(100, Math.round((Math.max(0, mots) * c.part) / total / 100) * 100),
  }));
}

/**
 * @param {string} titre
 * @param {{ titre: string, role: string, mots: number }[]} plan
 */
export function planEnTexte(titre, plan) {
  const total = plan.reduce((somme, c) => somme + c.mots, 0);
  return [
    titre.trim() || "Plan de livre",
    `${plan.length} chapitres · environ ${nombre(total)} mots`,
    "",
    ...plan.flatMap((c, i) => [`${i + 1}. ${c.titre} (environ ${nombre(c.mots)} mots)`, `   ${c.role}`, ""]),
  ]
    .join("\n")
    .trimEnd();
}

/** @param {number} n */
export const nombre = (n) => n.toLocaleString("fr-FR").replace(/\u202F|\u00A0/g, "\u202F");

// --- Notes et bibliographie ---------------------------------------------

/**
 * @typedef {object} Ouvrage
 * @property {"livre" | "chapitre" | "article" | "web"} type
 * @property {string} auteurs Un auteur par ligne, sous la forme « Nom, Prénom ».
 * @property {string} titre
 * @property {string} [annee]
 * @property {string} [editeur]
 * @property {string} [lieu]
 * @property {string} [edition] Numéro d'édition, s'il ne s'agit pas de la première.
 * @property {string} [conteneur] Titre de l'ouvrage collectif, de la revue ou du site.
 * @property {string} [directeurs] Chapitre : direction de l'ouvrage, un nom par ligne.
 * @property {string} [volume]
 * @property {string} [numero]
 * @property {string} [pages]
 * @property {string} [url]
 * @property {string} [consulte] Date de consultation, telle qu'elle doit s'afficher.
 * @property {string} [page] Note de bas de page : page citée.
 */

/** @typedef {{ nom: string, prenom: string }} Auteur */

/** @param {string | undefined} lignes @returns {Auteur[]} */
export function lireAuteurs(lignes) {
  return (lignes ?? "")
    .split(/\n|;/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const [nom = "", ...prenoms] = l.split(",");
      return { nom: nom.trim(), prenom: prenoms.join(",").trim() };
    });
}

/** @param {string} prenom */
const initiales = (prenom) =>
  prenom
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p.split("-").map((x) => `${x[0]?.toUpperCase() ?? ""}.`).join("-"))
    .join(" ");

/** @param {string[]} noms @param {string} dernier Mot placé avant le dernier nom. */
const enumerer = (noms, dernier) =>
  noms.length <= 1 ? noms.join("") : `${noms.slice(0, -1).join(", ")} ${dernier} ${noms.at(-1)}`;

/** @param {(string | false | undefined)[]} morceaux @param {string} [separateur] */
const joindre = (morceaux, separateur = " ") => morceaux.filter(Boolean).join(separateur);

/** Ajoute le point final s'il manque. @param {string} phrase */
const point = (phrase) => (/[.!?…]$/.test(phrase.replace(/\*+$/, "")) ? phrase : `${phrase}.`);

/** @param {string | undefined} pages */
const pagination = (pages) => (pages?.trim() ? `p.\u00A0${pages.trim().replace(/\s*-\s*/, "-")}` : "");

/** @param {string | undefined} edition */
const editionIso = (edition) => (edition?.trim() ? `${edition.trim().replace(/\D+$/, "")}e\u00A0éd.` : "");

/**
 * Met en forme une référence. Le titre à mettre en italique est entouré d'astérisques : *Titre*.
 * @param {Ouvrage} o
 * @param {"iso690" | "apa" | "note"} style
 * @returns {string}
 */
export function formater(o, style) {
  const auteurs = lireAuteurs(o.auteurs);
  const directeurs = lireAuteurs(o.directeurs);
  const titre = o.titre.trim();
  const conteneur = o.conteneur?.trim() ?? "";
  const annee = o.annee?.trim() ?? "";
  const lieuEditeur = joindre([o.lieu?.trim(), o.editeur?.trim()], style === "note" ? ", " : "\u00A0: ");
  const url = o.url?.trim() ?? "";

  if (style === "iso690") {
    const liste = auteurs.length > 3 ? [auteurs[0]].filter((a) => !!a) : auteurs;
    const noms = enumerer(liste.map((a) => joindre([a.nom.toUpperCase(), a.prenom], ", ")), "et") + (auteurs.length > 3 ? " et al." : "");
    const tete = noms ? `${point(noms)} ` : "";
    switch (o.type) {
      case "livre":
        return tete + joindre([point(`*${titre}*`), editionIso(o.edition), point(joindre([lieuEditeur, annee], ", "))]);
      case "chapitre": {
        const dirs = enumerer(directeurs.map((a) => joindre([a.nom.toUpperCase(), a.prenom], ", ")), "et");
        return tete + joindre([point(titre), `In\u00A0:`, dirs && `${dirs} (dir.).`, point(`*${conteneur}*`), point(joindre([lieuEditeur, annee, pagination(o.pages)], ", "))]);
      }
      case "article":
        return tete + joindre([point(titre), point(`*${conteneur}*`), point(joindre([annee, o.volume?.trim() && `vol.\u00A0${o.volume.trim()}`, o.numero?.trim() && `n°\u00A0${o.numero.trim()}`, pagination(o.pages)], ", "))]);
      case "web":
        return tete + joindre([`*${titre}* [en ligne].`, point(joindre([conteneur, annee], ", ")), o.consulte?.trim() && `[Consulté le ${o.consulte.trim()}].`, url && `Disponible à l'adresse\u00A0: ${url}`]);
    }
  }

  if (style === "apa") {
    const noms = enumerer(auteurs.map((a) => joindre([a.nom, initiales(a.prenom)], ", ")), "et");
    const date = `(${annee || "s.\u00A0d."}).`;
    const tete = noms ? `${noms.replace(/\.$/, "")}${/\.$/.test(noms) ? "." : ""} ${date} ` : "";
    const sansAuteur = !noms;
    switch (o.type) {
      case "livre": {
        const t = `*${titre}*${o.edition?.trim() ? ` (${editionIso(o.edition)})` : ""}.`;
        return sansAuteur ? joindre([t, date, point(o.editeur?.trim() ?? "")]) : tete + joindre([t, o.editeur?.trim() && point(o.editeur.trim())]);
      }
      case "chapitre": {
        const dirs = enumerer(directeurs.map((a) => joindre([initiales(a.prenom), a.nom])), "et");
        const dans = joindre([`Dans`, dirs && `${dirs} (dir.),`, `*${conteneur}*`, o.pages?.trim() && `(${pagination(o.pages)})`]);
        return (sansAuteur ? `${point(titre)} ${date} ` : `${tete}${point(titre)} `) + joindre([point(dans), o.editeur?.trim() && point(o.editeur.trim())]);
      }
      case "article": {
        const volume = o.volume?.trim() ? `*${o.volume.trim()}*${o.numero?.trim() ? `(${o.numero.trim()})` : ""}` : o.numero?.trim() ? `(${o.numero.trim()})` : "";
        const revue = point(joindre([`*${conteneur}*`, volume, o.pages?.trim().replace(/\s*-\s*/, "-")], ", "));
        return (sansAuteur ? `${point(titre)} ${date} ` : `${tete}${point(titre)} `) + joindre([revue, url]);
      }
      case "web":
        return (sansAuteur ? `*${titre}*. ${date} ` : `${tete}*${titre}*. `) + joindre([conteneur && point(conteneur), url]);
    }
  }

  // Note de bas de page, à la française : prénom avant le nom, éléments séparés par des virgules.
  const noms = enumerer(auteurs.map((a) => joindre([a.prenom, a.nom])), "et");
  const cite = o.page?.trim() ? `p.\u00A0${o.page.trim()}` : "";
  switch (o.type) {
    case "livre":
      return point(joindre([noms, `*${titre}*`, o.edition?.trim() && editionIso(o.edition).replace(/\.$/, "."), lieuEditeur, annee, cite], ", "));
    case "chapitre": {
      const dirs = enumerer(directeurs.map((a) => joindre([a.prenom, a.nom])), "et");
      return point(joindre([noms, `«\u00A0${titre}\u00A0»`, `dans ${joindre([dirs && `${dirs} (dir.)`, `*${conteneur}*`], ", ")}`, lieuEditeur, annee, cite || pagination(o.pages)], ", "));
    }
    case "article":
      return point(joindre([noms, `«\u00A0${titre}\u00A0»`, `*${conteneur}*`, o.volume?.trim() && `vol.\u00A0${o.volume.trim()}`, o.numero?.trim() && `n°\u00A0${o.numero.trim()}`, annee, cite || pagination(o.pages)], ", "));
    case "web":
      return point(joindre([noms, `«\u00A0${titre}\u00A0»`, conteneur && `*${conteneur}*`, annee, url, o.consulte?.trim() && `consulté le ${o.consulte.trim()}`], ", "));
  }
}

/** Clé de tri d'une bibliographie : nom du premier auteur, puis année, puis titre. @param {Ouvrage} o */
export const cleDeTri = (o) => {
  const premier = lireAuteurs(o.auteurs)[0];
  return sansAccent(`${premier ? `${premier.nom} ${premier.prenom}` : o.titre} ${o.annee ?? ""} ${o.titre}`);
};

/** Sépare le texte et les passages en italique d'une référence. @param {string} reference */
export function morceaux(reference) {
  return reference
    .split(/(\*[^*]+\*)/)
    .filter(Boolean)
    .map((m) => (m.startsWith("*") && m.endsWith("*") ? { texte: m.slice(1, -1), italique: true } : { texte: m, italique: false }));
}

// --- Vérificateur de citations ------------------------------------------

/**
 * Citations à vérifier : les passages entre guillemets s'il y en a, sinon une citation par ligne.
 * @param {string} texte
 * @returns {string[]}
 */
export function extraireCitations(texte) {
  const entreGuillemets = [...texte.matchAll(/«\s*([^«»]+?)\s*»|“([^“”]+)”|"([^"\n]+)"/gu)]
    .map((m) => (m[1] ?? m[2] ?? m[3] ?? "").trim())
    .filter((c) => /[\p{L}\p{N}]/u.test(c));
  const citations = entreGuillemets.length
    ? entreGuillemets
    : texte.split(/\n+/).map((l) => l.trim()).filter((l) => /[\p{L}\p{N}]/u.test(l));
  return [...new Set(citations)];
}

/**
 * Extrait de la source autour d'une citation trouvée, coupé sur des mots entiers.
 * @param {string} source
 * @param {{ debut: number, fin: number }} position
 * @param {number} [marge]
 */
export function contexte(source, position, marge = 80) {
  let debut = Math.max(0, position.debut - marge);
  let fin = Math.min(source.length, position.fin + marge);
  if (debut > 0) debut = Math.min(position.debut, debut + (source.slice(debut, position.debut).search(/\s/) + 1 || 0));
  if (fin < source.length) fin = Math.max(position.fin, source.slice(0, fin).search(/\s\S*$/) === -1 ? fin : source.slice(0, fin).search(/\s\S*$/));
  const propre = (/** @type {string} */ t) => t.replace(/\s+/g, " ");
  return {
    avant: (debut > 0 ? "… " : "") + propre(source.slice(debut, position.debut)),
    citation: propre(source.slice(position.debut, position.fin)),
    apres: propre(source.slice(position.fin, fin)) + (fin < source.length ? " …" : ""),
  };
}

// --- Couverture à plat ----------------------------------------------------

/**
 * Cotes d'une couverture à plat (quatrième, dos, première), en millimètres, fonds perdus compris.
 * @param {{ largeur: number, hauteur: number, pages: number, epaisseurPage: number, fondPerdu?: number }} livre
 * @returns {{ dos: number, largeur: number, hauteur: number, pixels: [number, number], titreAuDos: boolean } | null}
 *   `pixels` : taille de l'image à 300 points par pouce.
 */
export function couvertureAPlat({ largeur, hauteur, pages, epaisseurPage, fondPerdu = 3 }) {
  if (!(largeur > 0) || !(hauteur > 0) || !(pages > 0) || !(epaisseurPage > 0) || fondPerdu < 0) return null;
  const arrondi = (/** @type {number} */ v) => Math.round(v * 10) / 10;
  const dos = arrondi(pages * epaisseurPage);
  const total = { largeur: arrondi(2 * (largeur + fondPerdu) + dos), hauteur: arrondi(hauteur + 2 * fondPerdu) };
  const px = (/** @type {number} */ mm) => Math.round((mm / 25.4) * 300);
  // Sous 8 mm, un titre au dos devient illisible et déborde au moindre décalage de pliage.
  return { dos, ...total, pixels: [px(total.largeur), px(total.hauteur)], titreAuDos: dos >= 8 };
}

// --- ISBN -----------------------------------------------------------------

/**
 * Lit un ISBN saisi, à dix ou treize chiffres, et dit ce qui ne va pas.
 * @param {string} saisie
 * @returns {{ etat: "vide" | "valide" | "converti" | "invalide", isbn13?: string, message: string }}
 */
export function examinerIsbn(saisie) {
  const net = saisie.replace(/^\s*isbn(?:-1[03])?\s*:?/i, "").replace(/[\s\u00A0\u202F‐-―-]/g, "").toUpperCase();
  if (!net) return { etat: "vide", message: "Saisissez un ISBN à 13 chiffres, ou un ancien ISBN à 10 chiffres." };
  const cle13 = (/** @type {string} */ douze) => String((10 - ([...douze].reduce((a, c, i) => a + Number(c) * (i % 2 ? 3 : 1), 0) % 10)) % 10);
  if (/^\d{9}[\dX]$/.test(net)) {
    const somme = [...net].reduce((a, c, i) => a + (c === "X" ? 10 : Number(c)) * (10 - i), 0);
    if (somme % 11 !== 0) return { etat: "invalide", message: "Cet ISBN à 10 chiffres n'est pas cohérent : un chiffre est sans doute faux ou deux chiffres sont inversés." };
    const douze = `978${net.slice(0, 9)}`;
    return { etat: "converti", isbn13: douze + cle13(douze), message: "ISBN à 10 chiffres valide. Depuis 2007, c'est sa forme à 13 chiffres qui s'utilise." };
  }
  if (/[^\d]/.test(net)) return { etat: "invalide", message: "Un ISBN ne contient que des chiffres, séparés au besoin par des tirets." };
  if (net.length !== 13) return { etat: "invalide", message: `Un ISBN compte 13 chiffres : celui-ci en a ${net.length}.` };
  if (!/^97[89]/.test(net)) return { etat: "invalide", message: "Un ISBN commence par 978 ou 979." };
  const attendue = cle13(net.slice(0, 12));
  if (attendue !== net[12]) return { etat: "invalide", message: `Le dernier chiffre devrait être ${attendue} : un chiffre est sans doute faux ou deux chiffres sont inversés.` };
  return { etat: "valide", isbn13: net, message: "ISBN valide : ses treize chiffres sont cohérents." };
}

// --- Style ----------------------------------------------------------------

/** Les huit directions de la roue Alvo, en partant de la droite et en tournant vers le haut. */
const STYLES = ["Soutenu", "Lyrique", "Émouvant", "Intime", "Simple", "Percutant", "Vif", "Épique"];
/** Le style que désigne un point de la roue : « Neutre » au centre. @param {{ x: number, y: number }} point */
export const styleDe = ({ x, y }) => (Math.hypot(x, y) < 0.15 ? "Neutre" : STYLES[((Math.round(Math.atan2(y, x) / (Math.PI / 4)) % 8) + 8) % 8] ?? "Neutre");

/** Les paragraphes d'un texte collé : séparés par une ligne vide, ou à défaut par un retour à la ligne. @param {string} texte */
export function paragraphes(texte) {
  const blocs = texte.replace(/\r/g, "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  return blocs.length > 1 ? blocs : texte.replace(/\r/g, "").split("\n").map((p) => p.trim()).filter(Boolean);
}

// --- Fiche de personnage --------------------------------------------------

/**
 * La fiche en texte simple, rubriques vides omises.
 * @param {Record<string, string>} fiche valeurs saisies, par rubrique
 * @param {[string, string][]} rubriques couples (clé, libellé), dans l'ordre
 */
export function ficheEnTexte(fiche, rubriques) {
  const nom = [fiche.prenom, fiche.nom].map((v) => (v ?? "").trim()).filter(Boolean).join(" ") || "Personnage sans nom";
  const lignes = rubriques.filter(([cle]) => cle !== "prenom" && cle !== "nom" && (fiche[cle] ?? "").trim())
    .map(([cle, libelle]) => `${libelle} : ${(fiche[cle] ?? "").trim()}`);
  return [nom, "=".repeat(nom.length), ...lignes].join("\n") + "\n";
}
