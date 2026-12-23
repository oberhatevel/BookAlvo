import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { trouverCitation, type Fait } from "../../../src/index.js";
import type { Generation } from "../api.ts";
import { dire, pluriel, signaler, Statut } from "../composants.tsx";
import { decrireFait, useLivre } from "../livre/contexte.ts";
import { Nature } from "./Assistance.tsx";

interface Resultats {
  plan: { chapitres: { titre: string; objectif: string }[] };
  faits: { enonces: { passageId: string; texte: string; controlable: boolean; faits: Fait[] }[] };
  citations: { sourceId: string; citations: { extrait: string; faits: Fait[] }[] };
  bible: { elements: { type: "fiche" | "evenement" | "regle"; contenu: string; preuve: string; passageId: string; faits: Fait[] }[] };
  resume: { resume: string };
  verification: { enonceId: string; avis: { referenceId: string; relation: "soutient" | "nuance" | "contredit"; extrait: string; explication: string }[] };
  coherence: { ecarts: { extraits: { passageId: string; extrait: string }[]; referenceIds: string[]; explication: string; certitude: "probable" | "possible" }[] };
  paragraphes: { paragraphes: { passageId: string; avant: string; texte: string; explication: string; chiffresAjoutes: string[] }[] };
  redaction: { paragraphes: { texte: string; referenceIds: string[]; chiffresAjoutes: string[] }[]; manques: string[] };
  revision: { synthese: string; remarques: { passageId: string; avant: string; extrait: string; categorie: string; conseil: string; proposition: string | null; chiffresAjoutes: string[] }[] };
}

/** Montre ce que l'IA propose. Rien n'entre dans le livre sans un geste de l'auteur. */
export function ResultatIa({ g, fermer }: { g: Generation; fermer: () => void }) {
  const lire = <T extends keyof Resultats>() => g.etapes.filter((e) => e.statut === "reussie" && e.resultat).map((e) => e.resultat as unknown as Resultats[T]);
  const reussies = g.etapes.filter((e) => e.statut === "reussie");
  const ecartes = reussies.reduce((n, e) => n + Number(e.resultat?.["ecartes"] ?? 0), 0);
  const contenu = (): ReactNode => {
    switch (g.type) {
      case "plan": return <Plan chapitres={lire<"plan">().flatMap((r) => r.chapitres)} fermer={fermer} />;
      case "faits": return <Faits enonces={lire<"faits">().flatMap((r) => r.enonces)} fermer={fermer} />;
      case "citations": return <Citations lots={lire<"citations">()} fermer={fermer} />;
      case "bible": return <Bible elements={lire<"bible">().flatMap((r) => r.elements)} fermer={fermer} />;
      case "resume": return <Resume g={g} texte={lire<"resume">()[0]?.resume ?? ""} fermer={fermer} />;
      case "verification": return <Avis resultat={lire<"verification">()[0]!} />;
      case "coherence": return <Ecarts ecarts={lire<"coherence">().flatMap((r) => r.ecarts)} fermer={fermer} />;
      case "correction": case "reformulation": return <Reecritures liste={lire<"paragraphes">().flatMap((r) => r.paragraphes)} fermer={fermer} />;
      case "extrait": case "chapitre": return <Redaction g={g} resultats={lire<"redaction">()} fermer={fermer} />;
      case "revision": return <Revision resultat={lire<"revision">()[0]!} fermer={fermer} />;
    }
  };
  if (!reussies.length) return <p>Cette demande n'a produit aucun résultat.</p>;
  return (
    <>
      <Nature g={g}>L'IA peut se tromper. Rien ne change dans votre livre sans votre accord.</Nature>
      {reussies.length < g.etapes.length && <p className="attention">{pluriel(reussies.length, "étape a abouti", "étapes ont abouti")} sur {g.etapes.length}. Le résultat est incomplet.</p>}
      {ecartes > 0 && <p className="note">{pluriel(ecartes, "élément écarté", "éléments écartés")} : citation introuvable ou référence inconnue.</p>}
      {contenu()}
    </>
  );
}

/** Liste à cocher. Rien n'est coché d'avance. */
function Choix<T>({ elements, rendu, libelle, vide, valider }: { elements: T[]; rendu: (e: T) => ReactNode; libelle: string; vide: string; valider: (choisis: T[]) => void | Promise<void> }) {
  const [choisis, setChoisis] = useState<ReadonlySet<number>>(new Set());
  if (!elements.length) return <p>{vide}</p>;
  const tous = choisis.size === elements.length;
  return (
    <>
      <button className="lien" onClick={() => setChoisis(new Set(tous ? [] : elements.keys()))}>{tous ? "Tout décocher" : "Tout cocher"}</button>
      <ul className="cases">
        {elements.map((e, i) => (
          <li key={i}><label><input type="checkbox" checked={choisis.has(i)} onChange={() => { const s = new Set(choisis); if (!s.delete(i)) s.add(i); setChoisis(s); }} /><span>{rendu(e)}</span></label></li>
        ))}
      </ul>
      <div className="actions"><button disabled={!choisis.size} onClick={() => void Promise.resolve(valider(elements.filter((_, i) => choisis.has(i)))).catch(signaler)}>{libelle}{choisis.size > 0 && ` (${choisis.size})`}</button></div>
    </>
  );
}

const Descriptions = ({ faits }: { faits: Fait[] }) => faits.map((f) => <small key={decrireFait(f)}>{decrireFait(f)}</small>);
const Chiffres = ({ valeurs }: { valeurs: string[] }) => valeurs.length > 0 && <p className="attention">Chiffres sans origine connue : {valeurs.join(", ")}. Vérifiez-les ou retirez-les.</p>;

function LienPassage({ id, fermer }: { id: string; fermer: () => void }) {
  const livre = useLivre();
  const p = livre.moteur.trouverPassage(id);
  return p && !p.archive ? <Link className="lien" to={`/livre/${livre.id}/ecrire/${p.chapitreId}#${id}`} onClick={fermer}>Voir le passage</Link> : null;
}

function Plan({ chapitres, fermer }: { chapitres: Resultats["plan"]["chapitres"]; fermer: () => void }) {
  const livre = useLivre();
  return <Choix elements={chapitres} vide="Aucun chapitre proposé." libelle="Ajouter les chapitres choisis"
    rendu={(c) => <><strong>{c.titre}</strong>{c.objectif}</>}
    valider={(l) => { for (const c of l) livre.ajouterChapitre(c.titre, c.objectif); dire(`${pluriel(l.length, "chapitre ajouté", "chapitres ajoutés")}.`); fermer(); }} />;
}

function Faits({ enonces, fermer }: { enonces: Resultats["faits"]["enonces"]; fermer: () => void }) {
  const livre = useLivre();
  const connus = new Set(livre.moteur.enonces(livre.id).filter((e) => !e.obsolete).map((e) => `${e.passageId}|${e.texte}`));
  const nouveaux = enonces.filter((e) => e.controlable && !connus.has(`${e.passageId}|${e.texte}`));
  return <Choix elements={nouveaux} vide="Aucune nouvelle affirmation vérifiable." libelle="Vérifier les affirmations choisies"
    rendu={(e) => <><strong className="citation">{e.texte}</strong><Descriptions faits={e.faits} /></>}
    valider={async (l) => {
      livre.vider();
      let ecartes = 0;
      const ajoutes = l.flatMap((e) => {
        // Le texte a pu changer depuis l'analyse, ou la phrase figurer deux fois.
        try { return [livre.moteur.ajouterEnonce(e.passageId, e.texte, { controlable: true, faits: e.faits })]; } catch { ecartes++; return []; }
      });
      await livre.controler(ajoutes);
      dire(`${pluriel(ajoutes.length, "affirmation ajoutée", "affirmations ajoutées")}.${ecartes ? ` ${pluriel(ecartes, "autre ne correspond", "autres ne correspondent")} plus au texte.` : ""}`);
      fermer();
    }} />;
}

function Citations({ lots, fermer }: { lots: Resultats["citations"][]; fermer: () => void }) {
  const livre = useLivre();
  const connues = new Set(livre.moteur.references(livre.id).filter((r) => r.statut !== "retiree").map((r) => `${r.sourceId}|${r.contenu}`));
  // Le moteur refait la recherche : le navigateur ne fait pas confiance au seul serveur.
  const elements = lots.flatMap((l) => l.citations.map((c) => ({ ...c, source: livre.sources.find((s) => s.id === l.sourceId) })))
    .filter((c) => c.source && c.source.statut !== "retiree" && !connues.has(`${c.source.id}|${c.extrait}`) && trouverCitation(c.source.texte, c.extrait).length > 0);
  return <Choix elements={elements} vide="Aucune nouvelle preuve trouvée." libelle="Enregistrer les preuves choisies"
    rendu={(c) => <><Statut ton="bon">Citation retrouvée</Statut><strong className="citation">« {c.extrait} »</strong><small>{c.source!.nom}</small><Descriptions faits={c.faits} /></>}
    valider={(l) => {
      for (const c of l) livre.moteur.ajouterReference(livre.id, { type: "extrait", contenu: c.extrait, sourceId: c.source!.id, faits: c.faits, statut: "confirmee" });
      livre.change();
      dire(`${pluriel(l.length, "preuve enregistrée", "preuves enregistrées")}.`);
      fermer();
    }} />;
}

function Bible({ elements, fermer }: { elements: Resultats["bible"]["elements"]; fermer: () => void }) {
  const livre = useLivre();
  const connus = new Set(livre.moteur.references(livre.id).filter((r) => r.statut !== "retiree").map((r) => r.contenu));
  return <Choix elements={elements.filter((e) => !connus.has(e.contenu))} vide="Aucun nouvel élément." libelle="Ajouter aux propositions de la bible"
    rendu={(e) => <><strong>{e.contenu}</strong><small>Dans votre texte : « {e.preuve} »</small><Descriptions faits={e.faits} /></>}
    valider={(l) => {
      for (const { type, contenu, faits } of l) livre.moteur.ajouterReference(livre.id, { type, contenu, faits, statut: "proposee" });
      livre.change();
      dire("Propositions ajoutées. Confirmez-les dans la bible pour qu'elles servent aux contrôles.");
      fermer();
    }} />;
}

function Resume({ g, texte, fermer }: { g: Generation; texte: string; fermer: () => void }) {
  const livre = useLivre();
  const id = g.etapes[0]?.entree.chapitreId;
  return (
    <>
      <p>{texte}</p>
      <div className="actions">
        {livre.chapitres.some((c) => c.id === id) && <button onClick={() => { livre.modifierChapitre(id!, { resume: texte }); dire("Résumé enregistré avec le chapitre."); fermer(); }}>Enregistrer ce résumé</button>}
        <button className="discret" onClick={fermer}>Ignorer</button>
      </div>
    </>
  );
}

const RELATIONS = { soutient: ["bon", "Semble soutenir"], nuance: ["doute", "Soutient en partie"], contredit: ["doute", "Semble contredire"] } as const;

function Avis({ resultat }: { resultat: Resultats["verification"] }) {
  const livre = useLivre();
  const enonce = livre.moteur.enonces(livre.id).find((e) => e.id === resultat.enonceId);
  return (
    <>
      {enonce && <blockquote>{enonce.texte}</blockquote>}
      {!resultat.avis.length && <p>L'IA n'a trouvé aucune référence confirmée qui porte sur cette affirmation.</p>}
      <ul className="fiches">
        {resultat.avis.map((a) => {
          const [ton, libelle] = RELATIONS[a.relation];
          return <li key={a.referenceId}><Statut ton={ton}>{libelle}</Statut><p className="citation">« {a.extrait} »</p><p>{a.explication}</p></li>;
        })}
      </ul>
      <p className="note">C'est un avis, pas une validation. Votre décision se prend sur l'affirmation elle-même.</p>
    </>
  );
}

function Ecarts({ ecarts, fermer }: { ecarts: Resultats["coherence"]["ecarts"]; fermer: () => void }) {
  const livre = useLivre();
  if (!ecarts.length) return <p>L'IA n'a signalé aucune contradiction. Cela ne garantit pas qu'il n'y en ait aucune.</p>;
  const references = new Map(livre.moteur.references(livre.id).map((r) => [r.id, r.contenu]));
  return (
    <ul className="fiches">
      {ecarts.map((e, i) => (
        <li key={i}>
          <Statut ton="doute">{e.certitude === "probable" ? "Contradiction probable" : "Contradiction possible"}</Statut>
          <p>{e.explication}</p>
          {e.extraits.map((x, j) => <div key={j} className="preuve"><p className="citation">« {x.extrait} »</p><LienPassage id={x.passageId} fermer={fermer} /></div>)}
          {e.referenceIds.map((id) => <div key={id} className="preuve"><small>{livre.fiction ? "Bible" : "Preuve"}</small><p className="citation">{references.get(id) ?? "Référence retirée"}</p></div>)}
        </li>
      ))}
    </ul>
  );
}

/** Un avant et un après. L'ancienne version reste dans l'historique. */
function Proposition({ passageId, avant, texte, chiffres, fermer, children }: { passageId: string; avant: string; texte: string; chiffres: string[]; fermer: () => void; children?: ReactNode }) {
  const livre = useLivre();
  const [ignoree, setIgnoree] = useState(false);
  const p = livre.moteur.trouverPassage(passageId);
  const actuel = p && !p.archive ? p.texte : undefined;
  if (ignoree) return <li><p className="note">Proposition ignorée.</p></li>;
  return (
    <li>
      {children}
      <div className="avant-apres">
        <div><small>Votre texte</small><p className="citation">{avant}</p></div>
        <div><small>Proposition</small><p className="citation">{texte}</p></div>
      </div>
      <Chiffres valeurs={chiffres} />
      {actuel === texte ? <Statut ton="bon">Appliquée</Statut> : actuel !== avant ? <p className="attention">Ce paragraphe a changé depuis la demande. La proposition ne peut plus s'appliquer.</p> : (
        <div className="actions">
          <button onClick={() => { livre.vider(); livre.reecrire(passageId, texte); dire("Proposition appliquée. La version précédente reste dans l'historique."); }}>Appliquer</button>
          <button className="discret" onClick={() => setIgnoree(true)}>Ignorer</button>
          <LienPassage id={passageId} fermer={fermer} />
        </div>
      )}
    </li>
  );
}

function Reecritures({ liste, fermer }: { liste: Resultats["paragraphes"]["paragraphes"]; fermer: () => void }) {
  if (!liste.length) return <p>L'IA ne propose aucun changement.</p>;
  return <ul className="fiches">{liste.map((p) => <Proposition key={p.passageId} passageId={p.passageId} avant={p.avant} texte={p.texte} chiffres={p.chiffresAjoutes} fermer={fermer}><p>{p.explication}</p></Proposition>)}</ul>;
}

const CATEGORIES: Record<string, string> = { structure: "Structure", clarte: "Clarté", rythme: "Rythme", style: "Style", repetition: "Répétition", coherence: "Cohérence", preuve: "Preuve" };

function Revision({ resultat, fermer }: { resultat: Resultats["revision"]; fermer: () => void }) {
  return (
    <>
      <p>{resultat.synthese}</p>
      <ul className="fiches">
        {resultat.remarques.map((r, i) => {
          const entete = <><strong>{CATEGORIES[r.categorie] ?? r.categorie}</strong><p>{r.conseil}</p></>;
          return r.proposition !== null
            ? <Proposition key={i} passageId={r.passageId} avant={r.avant} texte={r.proposition} chiffres={r.chiffresAjoutes} fermer={fermer}>{entete}</Proposition>
            : <li key={i}>{entete}<p className="citation">« {r.extrait} »</p><LienPassage id={r.passageId} fermer={fermer} /></li>;
        })}
      </ul>
    </>
  );
}

function Redaction({ g, resultats, fermer }: { g: Generation; resultats: Resultats["redaction"][]; fermer: () => void }) {
  const livre = useLivre();
  const chapitreId = g.etapes[0]?.entree.chapitreId;
  const paragraphes = resultats.flatMap((r) => r.paragraphes);
  const manques = resultats.flatMap((r) => r.manques);
  const references = new Map(livre.moteur.references(livre.id).map((r) => [r.id, r.faits[0] ? decrireFait(r.faits[0]) : r.contenu]));
  return (
    <>
      {manques.length > 0 && <div className="attention"><p>Informations absentes de vos références, à compléter :</p><ul className="puces">{manques.map((m) => <li key={m}>{m}</li>)}</ul></div>}
      <div className="prose brouillon">
        {paragraphes.map((p, i) => (
          <div key={i}>
            <p>{p.texte}</p>
            {p.referenceIds.length > 0 && <small>D'après : {p.referenceIds.map((id) => references.get(id) ?? "référence retirée").join(" ; ")}</small>}
            <Chiffres valeurs={p.chiffresAjoutes} />
          </div>
        ))}
      </div>
      <p className="note">Les références indiquées sont celles que l'IA déclare avoir suivies. Vérifiez les affirmations après l'ajout.</p>
      <div className="actions">
        <button disabled={!livre.chapitres.some((c) => c.id === chapitreId)} onClick={() => { livre.ajouterBlocs(chapitreId!, paragraphes.map(({ texte }) => ({ texte }))); dire("Texte ajouté à la fin du chapitre."); fermer(); }}>Ajouter à la fin du chapitre</button>
        <button className="discret" onClick={fermer}>Garder pour plus tard</button>
      </div>
    </>
  );
}
