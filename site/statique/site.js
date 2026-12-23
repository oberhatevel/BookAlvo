// Page d'accueil : le visiteur choisit son projet, la page présente les preuves qui le concernent.
// Sans JavaScript, tout reste lisible : les deux parcours sont affichés.

const CLE = "bookalvo.parcours";
const NOMS = { pro: "un livre professionnel", fiction: "un roman" };

/** @returns {keyof typeof NOMS | null} */
function retenu() {
  try {
    const valeur = localStorage.getItem(CLE);
    return valeur === "pro" || valeur === "fiction" ? valeur : null;
  } catch {
    return null;
  }
}

/** @param {keyof typeof NOMS | null} choix */
function appliquer(choix) {
  if (choix) document.documentElement.dataset["parcours"] = choix;
  else delete document.documentElement.dataset["parcours"];
  for (const bouton of document.querySelectorAll("[data-choisir]")) {
    if (!(bouton instanceof HTMLElement)) continue;
    const sien = bouton.dataset["choisir"] === choix;
    // Les onglets de la démonstration montrent toujours une vue : le livre professionnel par défaut.
    bouton.setAttribute("aria-pressed", String(sien || (bouton.classList.contains("onglet") && !choix && bouton.dataset["choisir"] === "pro")));
    if (!bouton.classList.contains("onglet")) bouton.textContent = sien ? "Page adaptée à ce projet" : "Adapter la page à ce projet";
  }
  const annonce = document.getElementById("choix-courant");
  if (annonce) {
    annonce.replaceChildren();
    if (choix) {
      const tout = document.createElement("button");
      tout.type = "button";
      tout.className = "lien";
      tout.textContent = "Tout afficher";
      tout.addEventListener("click", () => choisir(null));
      annonce.append(`La page présente BookAlvo pour ${NOMS[choix]}. `, tout);
    }
  }
}

/** @param {keyof typeof NOMS | null} choix */
function choisir(choix) {
  try {
    if (choix) localStorage.setItem(CLE, choix);
    else localStorage.removeItem(CLE);
  } catch {
    // Stockage refusé par le navigateur : le choix vaut pour cette page seulement.
  }
  appliquer(choix);
}

document.addEventListener("click", (evenement) => {
  const cible = evenement.target instanceof Element ? evenement.target.closest("[data-choisir], [data-retenir]") : null;
  if (!(cible instanceof HTMLElement)) return;
  const choix = cible.dataset["choisir"] ?? cible.dataset["retenir"];
  // Un lien vers l'application retient le choix : il y préremplit le type du livre.
  if (choix === "pro" || choix === "fiction") choisir(choix);
});

// Les onglets fonctionnent : une seule démonstration est affichée à la fois.
document.documentElement.classList.add("js");
appliquer(retenu());
