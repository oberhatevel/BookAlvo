import type { Fait } from "../../../src/index.js";
import { Champ } from "../composants.tsx";
import { useLivre } from "../livre/contexte.ts";

/** « 1 234,5 » devient un nombre ; tout autre texte reste du texte. */
function lireValeur(v: string): number | string {
  const compact = v.replace(/[\s\u00a0\u202f]/g, "");
  return /^[-−]?\d+(?:[.,]\d+)?$/.test(compact) ? Number(compact.replace("−", "-").replace(",", ".")) : v.trim();
}

function lireNombre(v: string | undefined): number | undefined {
  return v?.trim() ? Number(v) : undefined;
}

export function lireFait(d: Record<string, string>): Fait {
  const [de, a, moment] = [lireNombre(d["de"]), lireNombre(d["a"]), lireNombre(d["moment"])];
  const texte = (nom: "unite" | "population" | "periode") => (d[nom]?.trim() ? { [nom]: d[nom].trim() } : {});
  if (de !== undefined && a !== undefined && de > a) throw new Error("La fin de validité précède le début.");
  return {
    sujet: d["sujet"]!.trim(),
    attribut: d["attribut"]!.trim(),
    valeur: lireValeur(d["valeur"]!),
    ...texte("unite"), ...texte("population"), ...texte("periode"),
    ...(moment !== undefined && { moment }),
    ...((de !== undefined || a !== undefined) && { validite: { ...(de !== undefined && { de }), ...(a !== undefined && { a }) } }),
  };
}

export function ChampsFait({ fait, reference }: { fait?: Partial<Fait> | undefined; reference?: boolean }) {
  const livre = useLivre();
  const connus = livre.moteur.references(livre.id).filter((r) => r.statut !== "retiree").flatMap((r) => r.faits);
  const liste = (cle: "sujet" | "attribut" | "unite" | "population") => [...new Set(connus.map((f) => f[cle]).filter((v) => v !== undefined))];
  const doc = !livre.fiction;
  return (
    <div className="champs-fait">
      <Champ libelle="Sujet" nom="sujet" requis max={500} valeur={fait?.sujet} suggestions={liste("sujet")} aide={doc ? "Ex. : utilisation de l'IA" : "Ex. : Léa"} />
      <Champ libelle="Caractéristique" nom="attribut" requis max={500} valeur={fait?.attribut} suggestions={liste("attribut")} aide={doc ? "Ex. : taux" : "Ex. : âge, couleur des yeux"} />
      <Champ libelle="Valeur" nom="valeur" requis max={2000} valeur={typeof fait?.valeur === "number" ? String(fait.valeur).replace(".", ",") : fait?.valeur} aide={doc ? "Ex. : 62" : "Ex. : 32, ou « verts »"} />
      {doc ? (
        <>
          <Champ libelle="Unité" nom="unite" max={500} valeur={fait?.unite} suggestions={liste("unite")} aide="Ex. : %" />
          <Champ libelle="Population" nom="population" max={500} valeur={fait?.population} suggestions={liste("population")} aide="Ex. : 100 dirigeants" />
          <Champ libelle="Période" nom="periode" max={500} valeur={fait?.periode} aide="Ex. : 2025" />
        </>
      ) : (
        <Champ libelle="Année du récit" nom="moment" type="number" valeur={fait?.moment} aide={reference ? "Nécessaire pour calculer un âge." : "Vide : celle du paragraphe."} />
      )}
      {!doc && reference && (
        <>
          <Champ libelle="Vrai à partir de" nom="de" type="number" valeur={fait?.validite?.de} aide="Année, facultatif." />
          <Champ libelle="Vrai jusqu'à" nom="a" type="number" valeur={fait?.validite?.a} aide="Année, facultatif." />
        </>
      )}
    </div>
  );
}
