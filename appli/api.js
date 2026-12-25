// Appels à l'API : session par cookie et jeton CSRF.

export class ErreurApi extends Error {
  /** @param {number} statut @param {string} message @param {string} [code] */
  constructor(statut, message, code) {
    super(message);
    this.statut = statut;
    this.code = code;
  }

  /** La même requête peut réussir plus tard. */
  get passagere() {
    return this.statut === 0 || this.statut === 429 || this.statut >= 500;
  }
}

const jeton = () => decodeURIComponent(/(?:^|; )XSRF-TOKEN=([^;]*)/.exec(document.cookie)?.[1] ?? "");

/** @type {Record<number, string>} */
const PAR_STATUT = {
  401: "Votre session a expiré.",
  404: "Élément introuvable.",
  413: "Ce contenu est trop volumineux pour le serveur.",
  429: "Trop de demandes. Patientez une minute.",
};

/**
 * @template [T=any]
 * @param {"GET" | "POST" | "PATCH" | "DELETE"} methode
 * @param {string} chemin
 * @param {unknown} [corps]
 * @param {boolean} [secondEssai]
 * @returns {Promise<T>}
 */
export async function api(methode, chemin, corps, secondEssai = false) {
  if (methode !== "GET" && !jeton()) await fetch("/api/csrf");
  /** @type {Response} */
  let reponse;
  try {
    reponse = await fetch(`/api/${chemin}`, {
      method: methode,
      headers: {
        Accept: "application/json",
        "X-XSRF-TOKEN": jeton(),
        ...(corps !== undefined && !(corps instanceof FormData) && { "Content-Type": "application/json" }),
      },
      // Un fichier part tel quel ; le reste en JSON.
      ...(corps !== undefined && { body: corps instanceof FormData ? corps : JSON.stringify(corps) }),
    });
  } catch {
    throw new ErreurApi(0, "Connexion impossible. Vérifiez votre accès à Internet.");
  }
  if (reponse.status === 419 && !secondEssai) {
    await fetch("/api/csrf");
    return api(methode, chemin, corps, true);
  }
  const texte = await reponse.text();
  if (reponse.ok) return texte ? JSON.parse(texte) : /** @type {any} */ (undefined);

  /** @type {{ message?: string, code?: string, errors?: Record<string, string[]> }} */
  let detail = {};
  try {
    detail = JSON.parse(texte);
  } catch {
    // Réponse d'un serveur intermédiaire : le message par défaut suffit.
  }
  throw new ErreurApi(
    reponse.status,
    PAR_STATUT[reponse.status] ??
      (reponse.status >= 500 && !detail.code
        ? "Le serveur ne répond pas correctement."
        : (Object.values(detail.errors ?? {})[0]?.[0] ?? detail.message ?? "La demande a échoué.")),
    detail.code,
  );
}
