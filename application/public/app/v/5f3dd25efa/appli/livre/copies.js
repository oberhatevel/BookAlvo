// Copies gardées sur l'appareil pour travailler sans réseau : le dernier état connu du serveur pour chaque livre,
// la liste des livres et le profil. Base à part de celle des brouillons, pour ne jamais gêner leur écriture.

const BASE = "bookalvo-copies";
const MAGASIN = "copies";

/** @type {Promise<IDBDatabase | undefined> | undefined} */
let ouverture;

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

export const cleLivre = (/** @type {string} */ id) => `livre:${id}`;

/** Le texte JSON est gardé tel quel : il fige la valeur au moment de l'appel. @param {string} cle @param {string} json */
export function garderCopie(cle, json) {
  return magasin("readwrite", (m) => m.put({ json, date: Date.now() }, cle));
}

/** @template T @param {string} cle @returns {Promise<{ valeur: T, date: number } | undefined>} */
export async function lireCopie(cle) {
  const trouve = await magasin("readonly", (m) => /** @type {IDBRequest<{ json: string, date: number } | undefined>} */ (m.get(cle)));
  try {
    return trouve ? { valeur: JSON.parse(trouve.json), date: trouve.date } : undefined;
  } catch {
    return undefined;
  }
}

/** @param {string} cle */
export function oublierCopie(cle) {
  return magasin("readwrite", (m) => m.delete(cle));
}

/** Les identifiants des livres gardés sur cet appareil. @returns {Promise<Set<string>>} */
export async function livresGardes() {
  const cles = (await magasin("readonly", (m) => m.getAllKeys())) ?? [];
  return new Set(cles.map(String).filter((c) => c.startsWith("livre:")).map((c) => c.slice(6)));
}

/** À la déconnexion : plus rien de ce compte ne reste lisible ici. */
export function oublierCopies() {
  return magasin("readwrite", (m) => m.clear());
}
