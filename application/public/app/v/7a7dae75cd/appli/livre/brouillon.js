// Brouillon gardé sur l'appareil : ce que le serveur n'a pas encore reçu survit à la fermeture de la page.
// IndexedDB pour la capacité, localStorage en doublon parce qu'il s'écrit d'un coup quand la page se ferme.
/** @import { Brouillon } from "../types.d.ts" */

const BASE = "bookalvo";
const MAGASIN = "brouillons";
const CLE = "bookalvo.brouillon.";
/** Au-delà, localStorage refuserait ou ralentirait la fermeture. */
const DOUBLON_MAX = 1_000_000;

/** @type {Promise<IDBDatabase | undefined> | undefined} */
let ouverture;
/** Les écritures se suivent : un effacement ne peut pas être doublé par une écriture plus ancienne. @type {Promise<unknown>} */
let file = Promise.resolve();

function base() {
  return (ouverture ??= new Promise((resoudre) => {
    try {
      const demande = indexedDB.open(BASE, 1);
      demande.onupgradeneeded = () => demande.result.createObjectStore(MAGASIN);
      demande.onsuccess = () => resoudre(demande.result);
      demande.onerror = demande.onblocked = () => resoudre(undefined);
    } catch {
      resoudre(undefined);
    }
  }));
}

/** @template T @param {IDBTransactionMode} mode @param {(m: IDBObjectStore) => IDBRequest<T>} action @returns {Promise<T | undefined>} */
async function magasin(mode, action) {
  const db = await base();
  if (!db) return undefined;
  return new Promise((resoudre) => {
    try {
      const transaction = db.transaction(MAGASIN, mode);
      const demande = action(transaction.objectStore(MAGASIN));
      transaction.oncomplete = () => resoudre(demande.result);
      transaction.onerror = transaction.onabort = () => resoudre(undefined);
    } catch {
      resoudre(undefined);
    }
  });
}

/** @param {string} id @param {string | undefined} json */
function doublon(id, json) {
  try {
    if (json && json.length <= DOUBLON_MAX) localStorage.setItem(CLE + id, json);
    else localStorage.removeItem(CLE + id);
  } catch {
    // Stockage plein ou interdit : IndexedDB reste.
  }
}

/** @param {Brouillon} brouillon @returns {Promise<unknown>} */
export function garder(brouillon) {
  const json = JSON.stringify(brouillon);
  doublon(brouillon.projetId, json);
  return (file = file.then(() => magasin("readwrite", (m) => m.put(JSON.parse(json), brouillon.projetId))));
}

/** @param {string} id @returns {Promise<unknown>} */
export function oublier(id) {
  doublon(id, undefined);
  return (file = file.then(() => magasin("readwrite", (m) => m.delete(id))));
}

/** Le plus récent des deux exemplaires. @param {string} id @returns {Promise<Brouillon | undefined>} */
export async function lire(id) {
  await file;
  /** @type {(Brouillon | undefined)[]} */
  const trouves = [await magasin("readonly", (m) => /** @type {IDBRequest<Brouillon | undefined>} */ (m.get(id)))];
  try {
    const json = localStorage.getItem(CLE + id);
    if (json) trouves.push(JSON.parse(json));
  } catch {
    // Exemplaire illisible : l'autre suffit.
  }
  return trouves.filter((b) => b?.projetId === id && b.objets && b.supprimes).sort((a, b) => (b?.date ?? 0) - (a?.date ?? 0))[0];
}

/**
 * Réserve le brouillon d'un livre à cet onglet, jusqu'à l'appel de la fonction rendue ou la fermeture de la page.
 * Sans réponse si un autre onglet ouvert le tient déjà : son brouillon est en cours d'envoi, il ne faut pas le reprendre.
 * @param {string} id @returns {Promise<(() => void) | undefined>}
 */
export function reserver(id) {
  if (!navigator.locks) return Promise.resolve(() => {});
  return new Promise((resoudre) => {
    void navigator.locks.request(CLE + id, { ifAvailable: true }, (verrou) => {
      if (!verrou) return resoudre(undefined);
      return new Promise((liberer) => resoudre(() => liberer(undefined)));
    }).catch(() => resoudre(() => {}));
  });
}
