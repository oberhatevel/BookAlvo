// Fiches de personnages d'un roman : elles se complètent au fil de l'écriture et guident la rédaction par l'IA.
/** @import { Personnage } from "../types.d.ts" */
/** @import { Livre } from "../livre/livre.js?v=864b04e8f3" */
import { ENNEAGRAMME } from "../livre/enneagramme.js?v=864b04e8f3";
import { champ, dire, formulaire, h, ouvrirDialogue, remplir, signaler } from "../noyau/dom.js?v=864b04e8f3";

/** Rubriques d'une fiche, dans l'ordre d'affichage. */
const RUBRIQUES = /** @type {const} */ ({
  age: { libelle: "Âge", aide: "Précisez l'année du récit s'il change : « 32 ans en 2020 »." },
  lieu: { libelle: "Lieu d'habitation" },
  physique: { libelle: "Description physique", lignes: 2 },
  qualites: { libelle: "Qualités", lignes: 2 },
  defauts: { libelle: "Défauts", lignes: 2 },
  loisirs: { libelle: "Ce qu'il ou elle aime faire", lignes: 2 },
});
const TOTAL = Object.keys(RUBRIQUES).length + 3;

const nomComplet = (/** @type {Personnage} */ p) => [p.prenom, p.nom].filter(Boolean).join(" ") || "Personnage sans nom";
/** Nombre de rubriques renseignées : prénom, nom, les six rubriques et l'ennéagramme. @param {Personnage} p */
const remplies = (p) => [p.prenom, p.nom, p.enneagramme, .../** @type {(keyof typeof RUBRIQUES)[]} */ (Object.keys(RUBRIQUES)).map((c) => p[c])].filter((v) => v !== null && String(v).trim() !== "").length;

/** @param {Livre} livre @param {Personnage[]} liste */
const enregistrer = (livre, liste) => livre.modifierProjet({ personnages: liste });

/** @param {number | null} type */
function portrait(type) {
  const t = type ? ENNEAGRAMME[type] : undefined;
  if (!t) return h("p", { class: "note" }, "Facultatif. Le type choisi dit comment le personnage dérive sous stress, et ce qu'il révèle quand il va bien.");
  return h("dl", { class: "enneagramme" },
    h("div", null, h("dt", null, t.nom), h("dd", null, t.portrait)),
    h("div", null, h("dt", null, "Sous stress"), h("dd", null, t.stress)),
    h("div", null, h("dt", null, "Quand il ou elle va bien"), h("dd", null, t.bienEtre)));
}

/** @param {Livre} livre @param {Personnage} [edite] */
function editer(livre, edite) {
  const detail = h("div", { style: "display: contents" }, portrait(edite?.enneagramme ?? null));
  const type = h("select", { id: "enneagramme", name: "enneagramme", onchange: () => remplir(detail, portrait(Number(type.value) || null)) },
    h("option", { value: "" }, "Non défini"),
    Object.entries(ENNEAGRAMME).map(([n, t]) => h("option", { value: n, selected: String(edite?.enneagramme ?? "") === n }, `${n}. ${t.nom}`)));
  ouvrirDialogue({ titre: edite ? nomComplet(edite) : "Nouveau personnage", large: true }, (fermer) =>
    formulaire({
      libelle: "Enregistrer la fiche",
      annuler: fermer,
      envoyer: async (d) => {
        const lire = (/** @type {string} */ c) => (d[c] ?? "").trim() || null;
        if (!lire("prenom") && !lire("nom")) throw new Error("Indiquez au moins un prénom ou un nom.");
        /** @type {Personnage} */
        const fiche = {
          id: edite?.id ?? crypto.randomUUID(), prenom: lire("prenom"), nom: lire("nom"), age: lire("age"), lieu: lire("lieu"), physique: lire("physique"),
          qualites: lire("qualites"), defauts: lire("defauts"), loisirs: lire("loisirs"), notes: lire("notes"), enneagramme: Number(d["enneagramme"]) || null, majLe: new Date().toISOString(),
        };
        const autres = livre.projet.personnages.filter((p) => p.id !== fiche.id);
        await enregistrer(livre, edite ? livre.projet.personnages.map((p) => (p.id === fiche.id ? fiche : p)) : [...autres, fiche]);
        dire(remplies(fiche) < TOTAL ? `Fiche enregistrée : ${remplies(fiche)} rubriques sur ${TOTAL}. Vous la compléterez au fil de l'écriture.` : "Fiche enregistrée, complète.");
        fermer();
      },
    },
      h("p", { class: "note" }, "Aucune rubrique n'est obligatoire, sauf un prénom ou un nom. Remplissez ce que vous savez aujourd'hui."),
      h("div", { class: "deux-champs" },
        champ({ libelle: "Prénom", nom: "prenom", max: 200, valeur: edite?.prenom ?? "" }),
        champ({ libelle: "Nom", nom: "nom", max: 200, valeur: edite?.nom ?? "" })),
      /** @type {(keyof typeof RUBRIQUES)[]} */ (Object.keys(RUBRIQUES)).map((c) => {
        /** @type {{ libelle: string, aide?: string, lignes?: number }} */
        const r = RUBRIQUES[c];
        return champ({ libelle: r.libelle, nom: c, aide: r.aide, ...(r.lignes ? { lignes: r.lignes, max: 2000 } : { max: 200 }), valeur: edite?.[c] ?? "" });
      }),
      h("div", { class: "champ" }, h("label", { for: "enneagramme" }, "Personnalité (ennéagramme)"), type),
      detail,
      champ({ libelle: "Notes de travail", nom: "notes", lignes: 2, max: 2000, valeur: edite?.notes ?? "", aide: "Pour vous seul : ces notes ne sont pas transmises à l'IA." }),
    ));
}

/** La section affichée en tête de la bible. @param {Livre} livre */
export function sectionPersonnages(livre) {
  const liste = livre.projet.personnages;
  return h("section", { class: "personnages" },
    h("div", { class: "entete" },
      h("h2", null, "Personnages"),
      h("div", { class: "actions" }, h("button", { class: "discret", onclick: () => editer(livre) }, "Nouveau personnage"))),
    h("p", { class: "note" }, "Une fiche par personnage, à compléter au fil de l'écriture. L'IA les reçoit quand elle rédige, sauf vos notes de travail."),
    !liste.length && h("p", { class: "note" }, "Aucun personnage pour l'instant."),
    h("ul", { class: "fiches cartes-personnages" }, liste.map((p) => {
      const t = p.enneagramme ? ENNEAGRAMME[p.enneagramme] : undefined;
      const fait = remplies(p);
      return h("li", null,
        h("h3", null, nomComplet(p)),
        h("p", null, [p.age, p.lieu].filter(Boolean).join(" · ") || h("em", null, "Âge et lieu à préciser")),
        /** @type {(keyof typeof RUBRIQUES)[]} */ (["physique", "qualites", "defauts", "loisirs"]).map((c) => p[c] && h("p", null, h("strong", null, `${RUBRIQUES[c].libelle} : `), p[c])),
        t && h("details", null,
          h("summary", null, `Ennéagramme : ${p.enneagramme}. ${t.nom}`),
          h("p", null, h("strong", null, "Sous stress : "), t.stress),
          h("p", null, h("strong", null, "Quand il ou elle va bien : "), t.bienEtre)),
        h("p", { class: "avancement" },
          h("progress", { max: TOTAL, value: fait, "aria-label": `Fiche remplie : ${fait} rubriques sur ${TOTAL}` }),
          h("small", null, fait === TOTAL ? "Fiche complète" : `${fait} rubriques sur ${TOTAL}`)),
        h("div", { class: "actions" },
          h("button", { class: "lien", onclick: () => editer(livre, p) }, fait === TOTAL ? "Modifier" : "Compléter"),
          h("button", { class: "lien danger", onclick: () => { if (confirm(`Supprimer la fiche de ${nomComplet(p)} ?`)) void enregistrer(livre, liste.filter((x) => x.id !== p.id)).catch(signaler); } }, "Supprimer")),
      );
    })),
  );
}
