import { trouverCitation } from "../moteur/citation.js?v=6545e3d240";
import { contexte, extraireCitations } from "./calculs.js?v=6545e3d240";
import { bloc, creer, statut, zone } from "./dom.js?v=6545e3d240";

const source = zone("source");
const citations = zone("citations");

function verifier() {
  const liste = bloc("resultats");
  const aVerifier = source.value.trim() ? extraireCitations(citations.value) : [];
  let trouvees = 0;
  liste.replaceChildren(
    ...aVerifier.map((citation) => {
      const positions = trouverCitation(source.value, citation);
      const [premiere] = positions;
      if (!premiere) {
        return creer("li", {}, statut("error", "✕ Introuvable"), creer("p", { class: "citation" }, `« ${citation} »`),
          creer("p", { class: "ba-meta" }, "Ces mots ne figurent pas tels quels dans la source. Comparez les chiffres, les majuscules et les mots de liaison."));
      }
      trouvees++;
      const c = contexte(source.value, premiere);
      return creer("li", {},
        positions.length > 1 ? statut("warn", `⚠ Trouvée ${positions.length} fois`) : statut("ok", "✓ Trouvée mot pour mot"),
        creer("p", { class: "citation" }, c.avant, creer("mark", {}, c.citation), c.apres),
        ...(positions.length > 1 ? [creer("p", { class: "ba-meta" }, "Premier emplacement affiché. Précisez la page ou le passage dans votre note.")] : []),
      );
    }),
  );
  bloc("attente").hidden = aVerifier.length > 0;
  bloc("bilan").textContent = aVerifier.length
    ? `${trouvees} citation${trouvees > 1 ? "s" : ""} sur ${aVerifier.length} retrouvée${trouvees > 1 ? "s" : ""} dans la source.`
    : "";
}

source.addEventListener("input", verifier);
citations.addEventListener("input", verifier);
bloc("exemple").addEventListener("click", () => {
  source.value =
    "Selon l'enquête menée en 2024 auprès de 1 200 adultes, 62 % des répondants déclarent lire au moins un livre par mois. " +
    "La part des lecteurs réguliers recule légèrement chez les moins de 25 ans, où elle atteint 48 %.";
  citations.value =
    "L'étude montre que « 62 % des répondants déclarent lire au moins un livre par mois ». " +
    "Elle ajoute que « 52 % des moins de 25 ans » lisent régulièrement.";
  verifier();
});
verifier();
