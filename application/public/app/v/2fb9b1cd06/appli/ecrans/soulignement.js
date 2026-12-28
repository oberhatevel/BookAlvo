// Fautes soulignées pendant l'écriture. Après une pause dans la frappe, seuls les paragraphes modifiés repartent
// chez LanguageTool. Rien n'est envoyé sans l'accord donné dans la fenêtre « Orthographe et grammaire ».
import { api } from "../api.js";
import { filtrer, lots, nomsPropres, repartir } from "../livre/correcteur.js";
import { ouvrirMenu, signaler } from "../noyau/dom.js";
import { continuVoulu, interroger } from "./correcteur.js";

/** @typedef {import("../livre/correcteur.js").Signalement} Signalement */

const PAUSE = 2500; // silence du clavier avant un envoi
const ECART = 4000; // entre deux envois : le service public compte les demandes par minute
const REPOS = 60000; // après un refus ou une panne

/**
 * @param {import("../livre/livre.js").Livre} livre
 * @param {ReturnType<typeof import("../editeur/editeur.js").creerEditeur>} editeur
 * @param {{ passages: () => { id: string, texte: string }[], textesDuLivre: () => string[] }} sources
 */
export function soulignement(livre, editeur, { passages, textesDuLivre }) {
  /** Dernier résultat connu par paragraphe, valable tant que son texte n'a pas changé. @type {Map<string, { texte: string, fautes: Signalement[] }>} */
  const connus = new Map();
  /** Signalements écartés par l'auteur pour cette séance. @type {Set<string>} */
  const ignores = new Set();
  /** @type {import("./correcteur.js").Service | undefined} */
  let service;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let attente;
  let enCours = false;
  let arrete = false;
  let pasAvant = 0;
  let affiche = false;
  /** @type {(() => void) | undefined} */
  let fermerMenu;
  const cle = (/** @type {Signalement} */ f) => `${f.regle}|${f.avant}`;

  function afficher() {
    if (arrete) return;
    if (!continuVoulu() || !service || service.mode === "absent") {
      if (affiche) editeur.fautes(null);
      affiche = false;
      return;
    }
    const valables = passages().flatMap((p) => (connus.get(p.id)?.texte === p.texte ? connus.get(p.id)?.fautes ?? [] : []));
    const noms = nomsPropres(textesDuLivre(), livre.projet.personnages.flatMap((p) => [p.prenom ?? "", p.nom ?? ""]));
    editeur.fautes(filtrer(valables, { dictionnaire: livre.projet.dictionnaire ?? [], noms }).gardes.filter((f) => !ignores.has(cle(f))));
    affiche = true;
  }

  async function verifier() {
    attente = undefined;
    // Une vérification en cours se relance d'elle-même si le texte a encore changé.
    if (arrete || enCours || !continuVoulu()) return afficher();
    enCours = true;
    let panne = false;
    try {
      service ??= await api("GET", "correcteur");
      if (!service || service.mode === "absent") return;
      const actuels = passages();
      for (const id of connus.keys()) if (!actuels.some((p) => p.id === id)) connus.delete(id);
      const [lot] = lots(actuels.filter((p) => connus.get(p.id)?.texte !== p.texte), service.caracteresMax);
      if (lot) {
        const attendre = pasAvant - Date.now();
        if (attendre > 0) await new Promise((r) => setTimeout(r, attendre));
        if (arrete) return;
        pasAvant = Date.now() + ECART;
        const fautes = repartir(lot, await interroger(service, lot.texte, "fr"));
        // Le résultat vaut pour le texte envoyé : un paragraphe retouché entre-temps repartira.
        for (const part of lot.parts) connus.set(part.id, { texte: actuels.find((p) => p.id === part.id)?.texte ?? "", fautes: fautes.filter((f) => f.passageId === part.id) });
      }
    } catch {
      // En arrière-plan, une panne ne dérange pas l'auteur : nouvel essai plus tard.
      pasAvant = Date.now() + REPOS;
      panne = true;
    } finally {
      enCours = false;
      afficher();
      // Il reste des paragraphes à vérifier : la suite du chapitre, ou ce qui a été tapé pendant l'envoi.
      if (!arrete && continuVoulu() && service?.mode !== "absent" && passages().some((p) => connus.get(p.id)?.texte !== p.texte)) planifier(panne ? REPOS : 0);
    }
  }

  /** @param {number} [delai] */
  function planifier(delai = PAUSE) {
    if (arrete) return;
    clearTimeout(attente);
    attente = setTimeout(() => void verifier(), delai);
  }

  // Un clic sur un mot souligné ouvre ses corrections, sans prendre la main au clavier.
  const auClic = (/** @type {MouseEvent} */ e) => {
    if (e.button !== 0 || !(e.target instanceof Element) || !e.target.closest(".faute")) return;
    const trouve = editeur.fauteA(e.clientX, e.clientY);
    if (!trouve) return;
    const { faute, remplacer } = trouve;
    fermerMenu?.();
    fermerMenu = ouvrirMenu({ x: e.clientX, y: e.clientY + 14, libelle: `Correction de « ${faute.avant} »` }, [
      { libelle: faute.message, action: () => {}, inactif: true },
      "separateur",
      ...faute.propositions.map((p) => ({ libelle: p, aide: `Remplacer « ${faute.avant} »`, action: () => remplacer(p) })),
      faute.propositions.length > 0 && "separateur",
      faute.orthographe && { libelle: "Ajouter au dictionnaire", aide: "Ce mot ne sera plus signalé dans ce livre", action: () => void livre.modifierProjet({ dictionnaire: [...new Set([...(livre.projet.dictionnaire ?? []), faute.avant])] }).then(afficher, signaler) },
      { libelle: "Ignorer", aide: "Jusqu'à la fermeture du livre", action: () => { ignores.add(cle(faute)); afficher(); } },
    ]);
  };
  editeur.montage.addEventListener("click", auClic);

  planifier(600);
  return {
    /** Le texte, le dictionnaire ou le réglage a pu changer. */
    planifier,
    arreter() {
      arrete = true;
      clearTimeout(attente);
      fermerMenu?.();
      editeur.montage.removeEventListener("click", auClic);
    },
  };
}
