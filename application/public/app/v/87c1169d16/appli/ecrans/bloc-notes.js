// Bloc-notes : passages et idées mis de côté, hors du livre. Une note peut être liée à une section, à un paragraphe
// ou à une sélection, et citer un élément de la bible par « @nom ». Les notes sans lien restent des notes libres.
/** @import { LienDeNote, NoteMiseDeCote, Personnage } from "../types.d.ts" */
/** @import { Livre } from "../livre/livre.js" */
import { date, dire, h, ouvrirDialogue, ouvrirMenu, remplir, signaler, zone } from "../noyau/dom.js";
import { lien as lienInterne } from "../noyau/routeur.js";
import { ENNEAGRAMME } from "../livre/enneagramme.js";
import { pastilleSection, sectionsDuChapitre } from "./plan-detaille.js";

/** @param {string} t */
const simple = (t) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const MENTION = /(^|[\s(«"'’])@([\p{L}\p{N}][\p{L}\p{N}_-]{0,40})/gu;
/** @param {string} t @param {number} n */
const debut = (t, n) => (t.length > n ? `${t.slice(0, n).trimEnd()}…` : t);

/**
 * Ce qu'un « @nom » peut désigner : les personnages, puis les éléments confirmés ou proposés de la bible.
 * @param {Livre} livre
 * @returns {{ cles: string[], mot: string, nom: string, genre: string, personnage?: Personnage, contenu?: string }[]}
 */
export function elementsCitables(livre) {
  const personnages = (livre.projet.personnages ?? []).map((p) => {
    const nom = [p.prenom, p.nom].filter(Boolean).join(" ");
    return { cles: [p.prenom, p.nom, nom].filter(Boolean).map((x) => simple(/** @type {string} */ (x))), mot: (p.prenom || p.nom || "").trim().replace(/\s+/g, "-"), nom, genre: "Personnage", personnage: p };
  });
  const references = livre.moteur.references(livre.id).filter((r) => r.statut !== "retiree").map((r) => {
    const mots = r.contenu.split(/[\s,.;:!?()«»"]+/).filter(Boolean);
    // Le premier mot, ou les deux premiers : « @gare » ou « @gare-de-lyon » pour « Gare de Lyon, 1987 ».
    return { cles: [mots[0], mots.slice(0, 2).join(" "), mots.slice(0, 3).join(" ")].filter(Boolean).map((x) => simple(/** @type {string} */ (x))), mot: mots[0] ?? "", nom: debut(r.contenu, 60), genre: livre.fiction ? "Bible" : "Référence", contenu: r.contenu };
  });
  return [...personnages, ...references].filter((e) => e.cles.length && e.nom);
}

/** Les mentions d'un texte, résolues ou non. @param {string} texte @param {ReturnType<typeof elementsCitables>} elements */
export function mentions(texte, elements) {
  /** @type {Map<string, { mot: string, element: (typeof elements)[number] | undefined }>} */
  const vues = new Map();
  for (const m of texte.matchAll(MENTION)) {
    const mot = m[2] ?? "";
    const cle = simple(mot);
    if (cle && !vues.has(cle)) vues.set(cle, { mot, element: elements.find((e) => e.cles.includes(cle)) });
  }
  return [...vues.values()];
}

/** Ouvre la fiche résumée d'un personnage. @param {Livre} livre @param {Personnage} p */
export function montrerPersonnage(livre, p) {
  const nom = [p.prenom, p.nom].filter(Boolean).join(" ");
  montrerElement({ cles: [], mot: nom, nom, genre: "Personnage", personnage: p }, livre);
}

/** @param {ReturnType<typeof elementsCitables>[number]} e @param {Livre} livre */
function montrerElement(e, livre) {
  const p = e.personnage;
  const type = p?.enneagramme ? ENNEAGRAMME[p.enneagramme] : undefined;
  /** @param {string} nom @param {string | null | undefined} v */
  const ligne = (nom, v) => v?.trim() && h("div", null, h("dt", null, nom), h("dd", null, v));
  ouvrirDialogue({ titre: e.nom }, (fermer) => [
    h("p", { class: "note" }, e.genre),
    p ? h("dl", { class: "fiche-citee" }, ligne("Âge", p.age), ligne("Lieu d'habitation", p.lieu), ligne("Description physique", p.physique), ligne("Qualités", p.qualites),
      ligne("Défauts", p.defauts), ligne("Ce qu'il ou elle aime faire", p.loisirs), ligne("À savoir", p.description), type && ligne("Ennéagramme", `${p.enneagramme}. ${type.nom}`)) : h("p", null, e.contenu),
    h("p", { class: "actions" }, lienInterne(`/livre/${livre.id}/references`, { class: "bouton discret", onclick: () => fermer() }, livre.fiction ? "Ouvrir la bible" : "Ouvrir les sources"),
      h("button", { class: "discret", onclick: () => fermer() }, "Fermer")),
  ]);
}

/**
 * @param {{ livre: Livre, chapitreId: string, curseur: () => string | null, selection: () => { passageId: string | null, texte: string },
 *   montrer: (passageId: string) => void, inserer: (texte: string) => void }} o
 * @returns {{ element: HTMLElement, actualiser: (contenu: boolean) => void }}
 */
export function panneauBlocNotes({ livre, chapitreId, curseur, selection, montrer, inserer }) {
  // Les changements s'appliquent l'un après l'autre, chacun sur le dernier état enregistré :
  // un titre saisi juste avant de lier la note n'est pas écrasé.
  let file = Promise.resolve();
  /** @param {(notes: NoteMiseDeCote[]) => NoteMiseDeCote[]} changer */
  const enregistrer = (changer) => (file = file.then(() => livre.modifierProjet({ blocNotes: changer(livre.projet.blocNotes) })).catch(signaler));
  const element = h("div", { style: "display: contents" });

  const redessiner = zone(element, () => {
    const notes = livre.projet.blocNotes;
    const sections = sectionsDuChapitre(livre, chapitreId);
    const passages = new Map(livre.moteur.passagesDuChapitre(livre.id, chapitreId).map((p) => [p.id, p]));
    // Section de chaque paragraphe : la sienne, ou celle du paragraphe rattaché qui le précède.
    /** @type {Map<string, (typeof sections)[number]>} */
    const sectionDe = new Map();
    /** @type {(typeof sections)[number] | undefined} */
    let courante;
    const directe = new Map(sections.flatMap((s) => s.passageIds.map((id) => /** @type {[string, typeof s]} */ ([id, s]))));
    for (const id of passages.keys()) {
      courante = directe.get(id) ?? courante;
      if (courante) sectionDe.set(id, courante);
    }
    const elements = elementsCitables(livre);
    /** @param {string} id @param {Partial<NoteMiseDeCote>} champs */
    const modifier = (id, champs) => void enregistrer((liste) => liste.map((n) => (n.id === id ? { ...n, ...champs } : n)));

    /** Où ranger la note : une section de ce chapitre, un autre chapitre, ou les notes libres. @param {NoteMiseDeCote} n */
    const groupe = (n) => {
      const l = n.lien;
      if (!l) return "libres";
      if (l.chapitreId !== chapitreId) return livre.chapitres.some((c) => c.id === l.chapitreId) ? "ailleurs" : "libres";
      const s = (l.passageId && sectionDe.get(l.passageId)) || sections.find((x) => x.section.id === l.sectionId);
      return s ? s.section.id : "chapitre";
    };

    /** @param {NoteMiseDeCote} n */
    const carte = (n) => {
      const l = n.lien;
      const passage = l?.passageId ? passages.get(l.passageId) : undefined;
      const section = sections.find((x) => x.section.id === l?.sectionId);
      const ailleurs = l && l.chapitreId !== chapitreId ? livre.chapitres.find((c) => c.id === l.chapitreId) : undefined;
      const perdu = !!l && !ailleurs && l.chapitreId === chapitreId && ((!!l.passageId && !passage) || (!l.passageId && !!l.sectionId && !section));
      const deplace = !!passage && !!l?.extrait && !passage.texte.includes(l.extrait);
      const titre = h("input", { type: "text", value: n.titre ?? "", maxlength: 200, placeholder: "Titre", "aria-label": "Titre de la note", onchange: () => modifier(n.id, { titre: titre.value }) });
      const propositions = h("p", { class: "propositions", hidden: true });
      const texte = h("textarea", {
        rows: Math.min(8, Math.max(2, Math.ceil((n.texte ?? "").length / 60))), maxlength: 20000, "aria-label": `Texte de la note ${n.titre ?? ""}`,
        placeholder: "Votre note. Tapez @ pour citer un élément de la bible.",
        onchange: () => modifier(n.id, { texte: texte.value }),
        oninput: () => proposer(),
        onblur: () => setTimeout(() => (propositions.hidden = true), 200),
      }, n.texte ?? "");
      // Après « @ar », propose « @Arthur » : un clic complète le mot.
      function proposer() {
        const avant = texte.value.slice(0, texte.selectionStart ?? 0);
        const saisi = /(?:^|[\s(«"'’])@([\p{L}\p{N}_-]{0,40})$/u.exec(avant)?.[1];
        const trouves = saisi === undefined ? [] : elements.filter((e) => e.cles.some((c) => c.startsWith(simple(saisi)))).slice(0, 6);
        propositions.hidden = trouves.length === 0;
        remplir(propositions, trouves.map((e) => h("button", {
          type: "button", class: "puce-mention", onmousedown: (/** @type {Event} */ ev) => ev.preventDefault(),
          onclick: () => {
            const mot = `@${e.mot} `;
            const position = avant.length - (saisi?.length ?? 0) - 1;
            texte.value = texte.value.slice(0, position) + mot + texte.value.slice(avant.length);
            texte.setSelectionRange(position + mot.length, position + mot.length);
            propositions.hidden = true;
            modifier(n.id, { texte: texte.value });
          },
        }, `@${e.nom}`, h("small", null, e.genre))));
      }
      const citees = mentions(n.texte ?? "", elements);

      /** @param {MouseEvent} e */
      const lier = (e) => {
        const choisi = selection();
        const ici = curseur();
        const b = /** @type {HTMLElement} */ (e.currentTarget).getBoundingClientRect();
        /** @param {LienDeNote | null} nouveau @param {string} message */
        const poser = (nouveau, message) => { modifier(n.id, { lien: nouveau }); dire(message); };
        ouvrirMenu({ x: b.left, y: b.bottom + 4, clavier: e.detail === 0, libelle: "Lier la note" }, [
          ...sections.map((s) => ({
            libelle: [pastilleSection(s.couleur), `Section ${s.numero}. ${s.section.titre}`], coche: !l?.passageId && l?.sectionId === s.section.id,
            action: () => poser({ chapitreId, sectionId: s.section.id }, `Note liée à la section ${s.numero}.`),
          })),
          sections.length > 0 && "separateur",
          {
            libelle: "Le paragraphe du curseur", inactif: !ici, aide: ici ? undefined : "Placez d'abord le curseur dans un paragraphe.",
            action: () => ici && poser({ chapitreId, passageId: ici, ...(sectionDe.get(ici) ? { sectionId: sectionDe.get(ici)?.section.id } : {}) }, "Note liée au paragraphe."),
          },
          {
            libelle: "La sélection en cours", inactif: !choisi.passageId || !choisi.texte.trim(), aide: choisi.texte.trim() ? undefined : "Sélectionnez d'abord du texte dans un paragraphe.",
            action: () => choisi.passageId && poser({ chapitreId, passageId: choisi.passageId, extrait: choisi.texte.trim().slice(0, 300),
              ...(sectionDe.get(choisi.passageId) ? { sectionId: sectionDe.get(choisi.passageId)?.section.id } : {}) }, "Note liée à la sélection."),
          },
          "separateur",
          { libelle: "Aucun lien : note libre", coche: !l, action: () => poser(null, "Note libre.") },
        ]);
      };

      return h("li", null,
        titre, texte, propositions,
        citees.length > 0 && h("p", { class: "mentions" }, citees.map((c) => c.element
          ? h("button", { class: "puce-mention", onclick: () => c.element && montrerElement(c.element, livre) }, `@${c.element.nom}`, h("small", null, c.element.genre))
          : h("span", { class: "puce-mention inconnue", title: "Aucun élément de la bible ne porte ce nom." }, `@${c.mot}`, h("small", null, "introuvable")))),
        l && h("p", { class: `lien-note ${perdu ? "perdu" : ""}` },
          ailleurs ? lienInterne(`/livre/${livre.id}/ecrire/${ailleurs.id}${l.passageId ? `#${l.passageId}` : ""}`, null, `Chapitre « ${ailleurs.titre} »`)
            : perdu ? "Le passage lié n'existe plus."
              : passage ? h("button", { class: "lien", onclick: () => montrer(passage.id) }, l.extrait ? `Sélection : « ${debut(l.extrait, 70)} »` : `Paragraphe : « ${debut(passage.texte, 70)} »`)
                : section ? [pastilleSection(section.couleur), ` Section ${section.numero}. ${section.section.titre}`] : "Lien introuvable.",
          deplace && h("small", null, "Le texte sélectionné a changé depuis ; le lien mène au paragraphe.")),
        h("small", null, date(n.creeLe)),
        h("p", { class: "actions" },
          h("button", { class: "lien", onclick: lier }, l ? "Changer le lien…" : "Lier à…"),
          h("button", { class: "lien", disabled: !(n.texte ?? "").trim(), onmousedown: (/** @type {Event} */ e) => e.preventDefault(), onclick: () => { inserer(n.texte ?? ""); dire("Texte inséré à l'endroit du curseur."); } }, "Insérer au curseur"),
          h("button", { class: "lien", onclick: () => { if (!(n.texte ?? "").trim() || confirm("Supprimer cette note ?")) void enregistrer((liste) => liste.filter((x) => x.id !== n.id)); } }, "Supprimer"),
        ));
    };

    /** @param {string} cle @param {import("../noyau/dom.js").Enfant} titre @param {string} [classe] */
    const bloc = (cle, titre, classe = "") => {
      const liste = notes.filter((n) => groupe(n) === cle);
      return liste.length > 0 && h("section", { class: `groupe-notes ${classe}` }, h("h3", null, titre, h("small", null, String(liste.length))), h("ul", { class: "fiches bloc-notes" }, liste.map(carte)));
    };
    return [
      h("p", { class: "note" }, "Passages et idées mis de côté. Ils ne font pas partie du livre : ni exportés, ni envoyés à l'IA."),
      h("p", { class: "actions" }, h("button", { class: "discret", onclick: () => void enregistrer((liste) => [{ id: crypto.randomUUID(), titre: "", texte: "", creeLe: new Date().toISOString(), lien: null }, ...liste]) }, "Nouvelle note")),
      !notes.length && h("p", { class: "note" }, "Rien pour l'instant. Sélectionnez du texte, puis « Actions », ou un clic droit, et « Copier dans le bloc-notes »."),
      ...sections.map((s) => bloc(s.section.id, [pastilleSection(s.couleur), ` ${s.numero}. ${s.section.titre}`], `couleur-${s.couleur}`)),
      bloc("chapitre", "Ce chapitre, hors section"),
      bloc("libres", "Notes libres"),
      bloc("ailleurs", "Autres chapitres"),
    ];
  }, () => JSON.stringify([livre.projet.blocNotes, sectionsDuChapitre(livre, chapitreId).map((s) => [s.section.id, s.section.titre, s.passageIds]),
    (livre.projet.personnages ?? []).map((p) => [p.prenom, p.nom, p.majLe]), livre.moteur.references(livre.id).map((r) => [r.id, r.statut, r.contenu]), livre.chapitres.map((c) => [c.id, c.titre]),
    livre.moteur.passagesDuChapitre(livre.id, chapitreId).map((p) => p.id)]));
  return { element, actualiser: (contenu) => contenu && redessiner() };
}
