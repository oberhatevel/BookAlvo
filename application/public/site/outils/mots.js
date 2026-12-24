import { compter, duree, nombre } from "./calculs.js?v=583e07038d";
import { bloc, creer, zone } from "./dom.js?v=583e07038d";

const texte = zone("texte");

function actualiser() {
  const r = compter(texte.value);
  bloc("mots").textContent = nombre(r.mots);
  bloc("signes").textContent = nombre(r.signes);
  bloc("sans-espaces").textContent = nombre(r.sansEspaces);
  bloc("phrases").textContent = nombre(r.phrases);
  bloc("paragraphes").textContent = nombre(r.paragraphes);
  bloc("feuillets").textContent = r.feuillets.toLocaleString("fr-FR");
  bloc("lecture").textContent = duree(r.lecture);
  bloc("voix-haute").textContent = duree(r.voixHaute);
  const liste = bloc("repetitions");
  liste.replaceChildren(...r.repetitions.map((f) => creer("li", {}, `${f.mot} · ${f.nombre}`)));
  bloc("aucune-repetition").hidden = r.repetitions.length > 0;
}

texte.addEventListener("input", actualiser);
bloc("effacer").addEventListener("click", () => {
  texte.value = "";
  actualiser();
  texte.focus();
});
actualiser();
