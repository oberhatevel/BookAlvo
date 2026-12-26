import { MODELES, construirePlan, nombre, planEnTexte } from "./calculs.js?v=6545e3d240";
import { annoncer, bloc, choix, copier, creer, lireNombre, saisie, telecharger } from "./dom.js?v=6545e3d240";

const modele = choix("modele");
const mots = saisie("mots");
const repetitions = saisie("repetitions");
for (const [cle, m] of Object.entries(MODELES)) modele.append(creer("option", { value: cle }, m.nom));

const courant = () => MODELES[modele.value] ?? Object.values(MODELES)[0];

function plan() {
  const m = courant();
  if (!m) return [];
  return construirePlan(m, { mots: lireNombre(mots.value) || m.mots, repetitions: lireNombre(repetitions.value) || 4 });
}

function afficher() {
  const m = courant();
  if (!m) return;
  bloc("pour").textContent = m.pour;
  bloc("champ-repetitions").hidden = !m.parties.some((p) => p.repetable);
  const chapitres = plan();
  bloc("resume").textContent = `${chapitres.length} chapitres · environ ${nombre(chapitres.reduce((s, c) => s + c.mots, 0))} mots`;
  bloc("plan").replaceChildren(
    ...chapitres.map((c) =>
      creer("li", {}, creer("h3", {}, c.titre), creer("p", {}, c.role), creer("p", { class: "ba-meta" }, `Environ ${nombre(c.mots)} mots`)),
    ),
  );
}

modele.addEventListener("change", () => {
  const m = courant();
  if (m) mots.value = String(m.mots);
  afficher();
});
bloc("formulaire").addEventListener("input", afficher);
bloc("copier").addEventListener("click", async () => {
  const reussi = await copier(planEnTexte(saisie("titre").value, plan()));
  annoncer(bloc("annonce"), reussi ? "Plan copié." : "Copie impossible : sélectionnez le plan à la main.");
});
bloc("telecharger").addEventListener("click", () => telecharger("plan-de-livre.txt", planEnTexte(saisie("titre").value, plan())));

const premier = courant();
if (premier) mots.value = String(premier.mots);
afficher();
