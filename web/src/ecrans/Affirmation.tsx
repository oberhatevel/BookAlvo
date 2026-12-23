import { useState } from "react";
import type { Enonce } from "../../../src/index.js";
import { Link } from "react-router";
import { Champ, Formulaire, signaler, Statut, tenter } from "../composants.tsx";
import { LancerIa } from "./Assistance.tsx";
import { decrireFait, etatEnonce, useLivre } from "../livre/contexte.ts";

/** Une affirmation, son verdict et ce que l'auteur peut en faire. */
export function Affirmation({ e, lien }: { e: Enonce; lien?: boolean }) {
  const livre = useLivre();
  const [ecart, setEcart] = useState(false);
  const [ia, setIa] = useState(false);
  const { moteur } = livre;
  const v = moteur.verdict(e.id);
  const { ton, libelle } = etatEnonce(livre, e);
  const aJour = v && !v.aReexaminer && !e.obsolete;
  const decider = (d: Parameters<typeof moteur.decider>[1]) => { moteur.decider(e.id, d); livre.change(); setEcart(false); };

  return (
    <li className={ton}>
      <Statut ton={ton}>{libelle}</Statut>
      <p className="citation">{e.texte}</p>
      {e.faits.map((f) => <small key={decrireFait(f)}>{decrireFait(f)}</small>)}
      {aJour && v.liens.map((l) => {
        const r = moteur.reference(l.referenceId);
        const source = livre.sources.find((s) => s.id === r.sourceId);
        return (
          <div key={l.id} className="preuve">
            <p>{l.explication.replace(/« /g, "«\u00a0").replace(/ »/g, "\u00a0»")}</p>
            <small>{source ? `${source.nom}${r.localisation?.page !== undefined ? `, page ${r.localisation.page}` : ""} : « ${r.contenu} »` : r.contenu}</small>
          </div>
        );
      })}
      {aJour && v.valeur === "sans_reference" && (
        <p>{livre.fiction ? "Aucun élément confirmé de la bible ne porte sur ce sujet et cette caractéristique." : "Aucune preuve confirmée ne porte sur ce sujet et cette caractéristique."}</p>
      )}
      {aJour && v.decision?.motif && <p>Motif : {v.decision.motif}</p>}
      {e.obsolete && <p>Cette phrase a changé. Supprimez cette affirmation, puis sélectionnez la nouvelle phrase pour la vérifier.</p>}
      {ecart ? (
        <Formulaire libelle="Accepter cet écart" annuler={() => setEcart(false)} envoyer={({ motif }) => decider({ type: "ecart_accepte", motif: motif! })}>
          <Champ libelle="Pourquoi cet écart est-il voulu ?" nom="motif" requis max={2000} aide="Ex. : le narrateur se trompe." />
        </Formulaire>
      ) : (
        <div className="actions">
          {lien && <Link className="lien" to={`/livre/${livre.id}/ecrire/${moteur.passage(e.passageId).chapitreId}#${e.passageId}`}>Voir le passage</Link>}
          {aJour && !v.decision && livre.fiction && v.valeur === "contradictoire" && <Link className="lien" to={`/livre/${livre.id}/references`}>Mettre à jour la fiche</Link>}
          {aJour && !v.decision && v.valeur !== "compatible" && e.controlable && <button className="lien" onClick={() => setIa(true)}>Demander l'avis de l'IA</button>}
          {!e.obsolete && !aJour && <button className="lien" onClick={() => void livre.controler([e]).catch(signaler)}>Vérifier</button>}
          {aJour && !v.decision && v.valeur === "incertain" && <button className="lien" onClick={() => tenter(() => decider({ type: "valide" }))}>Valider</button>}
          {aJour && !v.decision && ["contradictoire", "sans_reference", "incertain"].includes(v.valeur) && <button className="lien" onClick={() => setEcart(true)}>Accepter cet écart</button>}
          <button className="lien danger" onClick={() => tenter(() => { moteur.supprimerEnonce(e.id); livre.change(); })}>Supprimer l'affirmation</button>
        </div>
      )}
      {ia && <LancerIa type="verification" etapes={[{ enonceId: e.id }]} fermer={() => setIa(false)} />}
    </li>
  );
}
