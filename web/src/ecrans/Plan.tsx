import { useState } from "react";
import { Link } from "react-router";
import type { Brief } from "../api.ts";
import { Champ, Dialogue, dire, Fichier, Formulaire, pluriel, signaler } from "../composants.tsx";
import { useLivre } from "../livre/contexte.ts";
import { lireManuscrit } from "../livre/importer.ts";
import type { Chapitre } from "../livre/Livre.ts";
import { LancerIa } from "./Assistance.tsx";

export const ETATS: Record<Chapitre["etat"], string> = {
  a_rediger: "À rédiger", brouillon: "Brouillon", en_revision: "En révision", valide: "Validé",
};

export function Plan() {
  const livre = useLivre();
  const [edite, setEdite] = useState<Chapitre | "nouveau">();
  const [ia, setIa] = useState(false);
  const total = livre.chapitres.reduce((n, c) => n + livre.mots(c.id), 0);

  const importer = async (f: File) => {
    const chapitres = await lireManuscrit(f);
    for (const c of chapitres) {
      const cree = livre.ajouterChapitre(c.titre);
      if (c.blocs.length) livre.ajouterBlocs(cree.id, c.blocs);
    }
    dire(`${pluriel(chapitres.length, "chapitre importé", "chapitres importés")}.`);
  };

  return (
    <main className="page deux-colonnes">
      <section>
        <div className="entete">
          <h1>Plan</h1>
          <p className="compte">{pluriel(total, "mot")}</p>
        </div>
        {!livre.chapitres.length && (
          <div className="vide"><p>Commencez par un premier chapitre, importez un manuscrit, ou complétez l'intention puis demandez une proposition de plan.</p></div>
        )}
        <ol className="chapitres">
          {livre.chapitres.map((c, i) => (
            <li key={c.id}>
              <div>
                <Link to={`/livre/${livre.id}/ecrire/${c.id}`}>{c.titre}</Link>
                {c.objectif && <p>{c.objectif}</p>}
                <small>{ETATS[c.etat]}, {pluriel(livre.mots(c.id), "mot")}</small>
              </div>
              <div className="actions">
                <button className="lien" disabled={i === 0} aria-label={`Monter ${c.titre}`} onClick={() => livre.deplacerChapitre(c.id, -1)}>Monter</button>
                <button className="lien" disabled={i === livre.chapitres.length - 1} aria-label={`Descendre ${c.titre}`} onClick={() => livre.deplacerChapitre(c.id, 1)}>Descendre</button>
                <button className="lien" aria-label={`Modifier ${c.titre}`} onClick={() => setEdite(c)}>Modifier</button>
              </div>
            </li>
          ))}
        </ol>
        <div className="actions">
          <button className="discret" onClick={() => setEdite("nouveau")}>Ajouter un chapitre</button>
          <Fichier libelle="Importer un manuscrit" accepte=".docx,.txt,.md" choisir={importer} />
          <button className="discret" onClick={() => setIa(true)}>Proposer un plan avec l'IA</button>
        </div>
        <Validation />
      </section>
      <Intention />
      {edite && (
        <Dialogue titre={edite === "nouveau" ? "Nouveau chapitre" : "Modifier le chapitre"} fermer={() => setEdite(undefined)}>
          <Formulaire libelle="Enregistrer" annuler={() => setEdite(undefined)} envoyer={({ titre, objectif, etat }) => {
            if (edite === "nouveau") livre.ajouterChapitre(titre!.trim(), objectif?.trim() || null);
            else livre.modifierChapitre(edite.id, { titre: titre!.trim(), objectif: objectif?.trim() || null, etat: etat as Chapitre["etat"] });
            setEdite(undefined);
          }}>
            <Champ libelle="Titre" nom="titre" requis max={255} valeur={edite === "nouveau" ? "" : edite.titre} />
            <Champ libelle="Ce que le chapitre doit accomplir" nom="objectif" lignes={4} max={10000} valeur={edite === "nouveau" ? "" : (edite.objectif ?? "")} />
            {edite !== "nouveau" && (
              <div className="champ">
                <label htmlFor="etat-chapitre">Avancement</label>
                <select id="etat-chapitre" name="etat" defaultValue={edite.etat}>{Object.entries(ETATS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
              </div>
            )}
          </Formulaire>
          {edite !== "nouveau" && (livre.chapitreVide(edite.id)
            ? <button className="lien danger" onClick={() => { livre.supprimerChapitre(edite.id); setEdite(undefined); }}>Supprimer ce chapitre</button>
            : <p className="note">Un chapitre qui contient ou a contenu du texte ne peut pas être supprimé, pour préserver son historique.</p>)}
        </Dialogue>
      )}
      {ia && <LancerIa type="plan" fermer={() => setIa(false)} />}
    </main>
  );
}

function Validation() {
  const livre = useLivre();
  const valide = !!livre.projet.planValideLe;
  if (!livre.chapitres.length) return null;
  const basculer = async () => {
    await livre.enregistrer();
    await livre.modifierProjet({ planValide: !valide });
  };
  return (
    <div className="validation">
      <p>{valide ? "Plan validé : l'IA peut rédiger des chapitres. Vous pouvez encore le modifier." : "Validez le plan pour permettre à l'IA de rédiger des chapitres."}</p>
      <button className={valide ? "discret" : ""} onClick={() => void basculer().catch(signaler)}>{valide ? "Rouvrir le plan" : "Valider le plan"}</button>
    </div>
  );
}

function Intention() {
  const livre = useLivre();
  const b: Brief = livre.projet.brief ?? {};
  return (
    <aside className="intention">
      <h2>Intention</h2>
      <Formulaire secondaire libelle="Enregistrer l'intention" envoyer={async ({ titre, ...brief }) => {
        await livre.modifierProjet({ titre, brief });
        dire("Intention enregistrée.");
      }}>
        <Champ libelle="Titre" nom="titre" requis max={255} valeur={livre.projet.titre} />
        <Champ libelle={livre.fiction ? "Synopsis" : "Sujet"} nom="sujet" lignes={livre.fiction ? 6 : 3} max={10000} valeur={b.sujet} />
        <Champ libelle="Lecteurs visés" nom="public" max={1000} valeur={b.public} />
        {!livre.fiction && <Champ libelle="Ce que le lecteur doit en retirer" nom="objectif" lignes={2} max={2000} valeur={b.objectif} />}
        <Champ libelle={livre.fiction ? "Point de vue, temps et style" : "Ton"} nom="ton" lignes={2} max={2000} valeur={b.ton} />
      </Formulaire>
    </aside>
  );
}
