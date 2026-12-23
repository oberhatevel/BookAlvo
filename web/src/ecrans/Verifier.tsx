import { useState } from "react";
import type { Enonce } from "../../../src/index.ts";
import { pluriel, signaler, type Ton } from "../composants.tsx";
import { etatEnonce, useLivre } from "../livre/contexte.ts";
import { Affirmation } from "./Affirmation.tsx";

const ORDRE: Ton[] = ["mauvais", "doute", "info", "neutre", "bon"];

export function Verifier() {
  const livre = useLivre();
  const [filtre, setFiltre] = useState("attention");
  const actifs = livre.moteur.enonces(livre.id).filter((e) => !livre.moteur.passage(e.passageId).archive);
  const aTraiter = new Set(livre.moteur.aTraiter(livre.id).map((e) => e.id));
  const libelle = (e: Enonce) => etatEnonce(livre, e).libelle;
  const rang = (e: Enonce) => ORDRE.indexOf(etatEnonce(livre, e).ton);
  const comptes = new Map<string, number>();
  for (const e of [...actifs].sort((a, b) => rang(a) - rang(b))) comptes.set(libelle(e), (comptes.get(libelle(e)) ?? 0) + 1);
  const affiches = actifs.filter((e) => (filtre === "tout" ? true : filtre === "attention" ? aTraiter.has(e.id) : libelle(e) === filtre));

  return (
    <main className="page">
      <div className="entete">
        <h1>Contrôle</h1>
        {actifs.length > 0 && <button onClick={() => void livre.toutControler().catch(signaler)}>Tout revérifier</button>}
      </div>
      {!actifs.length ? (
        <div className="vide"><p>Aucune affirmation à vérifier. Dans un chapitre, sélectionnez une phrase puis choisissez « Vérifier la sélection ».</p></div>
      ) : (
        <>
          <div className="filtres" role="group" aria-label="Filtrer par état">
            {[["attention", "À traiter", aTraiter.size] as const, ["tout", "Tout", actifs.length] as const, ...[...comptes].map(([l, n]) => [l, l, n] as const)].map(([v, l, n]) => (
              <button key={v} className="discret" aria-pressed={filtre === v} onClick={() => setFiltre(v)}>{l} ({n})</button>
            ))}
          </div>
          <p role="status">{affiches.length ? pluriel(affiches.length, "affirmation affichée", "affirmations affichées") : filtre === "attention" ? "Rien n'attend votre attention." : "Aucune affirmation dans cet état."}</p>
          {livre.chapitres.map((c) => {
            const siennes = affiches.filter((e) => livre.moteur.passage(e.passageId).chapitreId === c.id).sort((a, b) => rang(a) - rang(b));
            return siennes.length > 0 && (
              <section key={c.id}>
                <h2>{c.titre}</h2>
                <ul className="affirmations">{siennes.map((e) => <Affirmation key={e.id} e={e} lien />)}</ul>
              </section>
            );
          })}
        </>
      )}
    </main>
  );
}
