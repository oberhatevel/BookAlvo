import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import type { Fait } from "../../../src/index.js";
import { api, type TypeGeneration } from "../api.ts";
import { Champ, date, Dialogue, Formulaire, nombre, pluriel, signaler, tenter } from "../composants.tsx";
import { Editeur, type Selection } from "../editeur/Editeur.tsx";
import { decrireFait, useLivre } from "../livre/contexte.ts";
import { Affirmation } from "./Affirmation.tsx";
import { LancerIa } from "./Assistance.tsx";
import { ChampsFait, lireFait } from "./ChampsFait.tsx";
import { ETATS } from "./Plan.tsx";

const INTENTIONS = { plus_clair: "Plus clair", plus_court: "Plus court", plus_vivant: "Plus vivant", plus_soutenu: "Plus soutenu" };
const PANNEAUX = { verifier: "Vérifier", rediger: "Rédiger", historique: "Historique" } as const;

export function Ecrire({ chapitreId }: { chapitreId: string | undefined }) {
  const livre = useLivre();
  const [selection, setSelection] = useState<Selection>({ passageId: null, texte: "", debut: 0 });
  const [panneau, setPanneau] = useState<keyof typeof PANNEAUX>("verifier");
  const [volet, setVolet] = useState<"plan" | "contexte" | null>(null);
  const [concentration, setConcentration] = useState(false);
  const naviguer = useNavigate();
  const { hash } = useLocation();
  const fermerVolet = useCallback(() => setVolet(null), []);
  useEffect(() => {
    if (!concentration) return;
    const sortir = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("dialog[open]")) setConcentration(false); };
    addEventListener("keydown", sortir);
    return () => removeEventListener("keydown", sortir);
  }, [concentration]);
  const chapitre = livre.chapitres.find((c) => c.id === chapitreId);
  const premier = livre.chapitres[0];
  const selectionner = useCallback((s: Selection) => {
    setSelection((p) => (p.passageId === s.passageId && p.texte === s.texte && p.debut === s.debut ? p : s));
  }, []);

  if (!premier) {
    return <main className="page"><h1>Écrire</h1><div className="vide"><p>Votre livre n'a pas encore de chapitre. <Link to={`/livre/${livre.id}/plan`}>Commencer par le plan</Link></p></div></main>;
  }
  if (!chapitre) return <Navigate to={`/livre/${livre.id}/ecrire/${premier.id}`} replace />;

  const passageId = selection.passageId && livre.moteur.trouverPassage(selection.passageId)?.chapitreId === chapitre.id ? selection.passageId : null;
  const mots = livre.mots(chapitre.id);
  return (
    <main className={`atelier ${concentration ? "concentration" : ""}`}>
      <Volet nom="Chapitres" cote="gauche" ouvert={volet === "plan"} fermer={fermerVolet}>
        <ol className="menu">
          {livre.chapitres.map((c, i) => <li key={c.id}><Link to={`/livre/${livre.id}/ecrire/${c.id}`} aria-current={c === chapitre ? "page" : undefined} onClick={fermerVolet}>{i + 1}. {c.titre}</Link></li>)}
        </ol>
      </Volet>
      <section className="feuille">
        <div className="commandes">
          <button className="discret pour-plan" aria-expanded={volet === "plan"} onClick={() => setVolet("plan")}>Chapitres</button>
          <button className="discret pour-contexte" aria-expanded={volet === "contexte"} onClick={() => setVolet("contexte")}>{livre.fiction ? "Bible et contrôle" : "Preuves et contrôle"}</button>
          <button className="discret" aria-pressed={concentration} onClick={() => setConcentration(!concentration)}>{concentration ? "Quitter la concentration" : "Se concentrer"}</button>
          <button className="discret" onClick={() => void livre.toutControler().then(() => naviguer(`/livre/${livre.id}/verifier`), signaler)}>Relire</button>
        </div>
        <p className="ba-meta">Chapitre {livre.chapitres.indexOf(chapitre) + 1} · {ETATS[chapitre.etat]} · {pluriel(mots, "mot")}</p>
        <h1 className="ba-title">{chapitre.titre}</h1>
        <Editeur key={chapitre.id} chapitreId={chapitre.id} selectionner={selectionner} cible={hash.slice(1)} actif={passageId} />
      </section>
      <Volet nom={livre.fiction ? "Bible et contrôle" : "Preuves et contrôle"} cote="droite" ouvert={volet === "contexte"} fermer={fermerVolet}>
        <div className="bascule" role="tablist">
          {Object.entries(PANNEAUX).map(([v, l]) => <button key={v} role="tab" aria-selected={panneau === v} onClick={() => setPanneau(v as keyof typeof PANNEAUX)}>{l}</button>)}
        </div>
        {panneau === "verifier" && <PanneauVerifier passageId={passageId} selection={selection} />}
        {panneau === "rediger" && <PanneauRediger key={chapitre.id} chapitreId={chapitre.id} />}
        {panneau === "historique" && <PanneauHistorique passageId={passageId} chapitreId={chapitre.id} />}
      </Volet>
    </main>
  );
}

/** Colonne sur grand écran, panneau refermable sur petit écran. */
function Volet({ nom, cote, ouvert, fermer, children }: { nom: string; cote: "gauche" | "droite"; ouvert: boolean; fermer: () => void; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!ouvert) return;
    const declencheur = document.activeElement;
    ref.current?.querySelector<HTMLElement>(".fermer")?.focus({ preventScroll: true });
    const touche = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("dialog[open]")) fermer(); };
    addEventListener("keydown", touche);
    return () => {
      removeEventListener("keydown", touche);
      if (declencheur instanceof HTMLElement && declencheur.isConnected) declencheur.focus({ preventScroll: true });
    };
  }, [ouvert, fermer]);
  return (
    <>
      {ouvert && <div className={`voile ${cote}`} onClick={fermer} />}
      <aside ref={ref} className={`colonne ${cote} ${ouvert ? "ouvert" : ""}`} aria-label={nom}>
        <header><h2>{nom}</h2><button className="discret fermer" onClick={fermer}>Fermer</button></header>
        {children}
      </aside>
    </>
  );
}

function PanneauVerifier({ passageId, selection }: { passageId: string | null; selection: Selection }) {
  const livre = useLivre();
  const [ajout, setAjout] = useState<Selection>();
  const [ia, setIa] = useState<{ type: TypeGeneration; etapes: unknown[] }>();
  const { moteur } = livre;
  if (!passageId) return <p className="note">Placez le curseur dans un paragraphe pour voir ses affirmations.</p>;

  const passage = moteur.passage(passageId);
  const siennes = moteur.enonces(livre.id).filter((e) => e.passageId === passageId).sort((a, b) => a.debut - b.debut);
  return (
    <>
      {livre.fiction && (
        <div className="champ" key={passageId}>
          <label htmlFor="moment">Année de cette scène</label>
          <input id="moment" type="number" step="any" defaultValue={passage.moment ?? ""} onBlur={(e) => {
            const v = e.target.value.trim();
            const moment = v ? Number(v) : null;
            if ((passage.moment ?? null) !== moment) { moteur.modifierPassage(passageId, { moment }); livre.change(); }
          }} />
          <small>Utile pour les flashbacks et les âges.</small>
        </div>
      )}
      <div className="actions">
        <button disabled={!selection.texte.trim()} onMouseDown={(e) => e.preventDefault()} onClick={() => { livre.vider(); setAjout(selection); }}>Vérifier la sélection</button>
      </div>
      <details className="outils-ia">
        <summary>Aide de l'IA sur ce passage</summary>
        <div className="actions">
          <button className="discret" onClick={() => setIa({ type: "faits", etapes: [{ passageIds: [passageId] }] })}>Repérer les affirmations</button>
          <button className="discret" onClick={() => setIa({ type: "correction", etapes: [{ passageIds: [passageId] }] })}>Corriger</button>
        </div>
        <div className="champ">
          <label htmlFor="intention">Reformuler</label>
          <select id="intention" value="" onChange={(e) => setIa({ type: "reformulation", etapes: [{ passageIds: [passageId], intention: e.target.value }] })}>
            <option value="" disabled>Choisir une intention</option>
            {Object.entries(INTENTIONS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
      </details>
      {!siennes.length && <p className="note">Sélectionnez une phrase de ce paragraphe pour la comparer à {livre.fiction ? "la bible" : "vos preuves"}.</p>}
      <ul className="affirmations">{siennes.map((e) => <Affirmation key={e.id} e={e} />)}</ul>
      {ia && <LancerIa {...ia} fermer={() => setIa(undefined)} />}
      {ajout && <AjoutAffirmation passageId={passageId} selection={ajout} fermer={() => setAjout(undefined)} />}
    </>
  );
}

function AjoutAffirmation({ passageId, selection, fermer }: { passageId: string; selection: Selection; fermer: () => void }) {
  const livre = useLivre();
  const [modele, setModele] = useState<Fait>();
  const references = livre.moteur.references(livre.id).filter((r) => r.statut === "confirmee");
  const texte = selection.texte.trim();
  const debut = selection.debut + selection.texte.indexOf(texte);
  // La valeur n'est jamais recopiée : c'est elle que l'auteur doit lire dans son texte.
  const { valeur: _v, validite: _p, moment: _m, ...prerempli } = modele ?? ({} as Fait);
  return (
    <Dialogue titre="Vérifier une affirmation" fermer={fermer} large>
      <blockquote>{texte}</blockquote>
      {references.length > 0 && (
        <div className="champ">
          <label htmlFor="comparer">Comparer avec</label>
          <select id="comparer" defaultValue="" onChange={(e) => setModele(references.find((r) => r.id === e.target.value)?.faits[0])}>
            <option value="">Toutes les références du même sujet</option>
            {references.map((r) => <option key={r.id} value={r.id}>{(r.faits[0] ? decrireFait(r.faits[0]) : r.contenu).slice(0, 120)}</option>)}
          </select>
          <small>Reprend le sujet et la caractéristique de cette référence.</small>
        </div>
      )}
      <Formulaire libelle="Vérifier" annuler={fermer} envoyer={async (d) => {
        const e = livre.moteur.ajouterEnonce(passageId, texte, { debut, faits: [lireFait(d)] });
        await livre.controler([e]);
        fermer();
      }}>
        <p>Que dit votre texte ?</p>
        <ChampsFait key={modele ? decrireFait(modele) : ""} fait={prerempli} />
      </Formulaire>
    </Dialogue>
  );
}

function PanneauRediger({ chapitreId }: { chapitreId: string }) {
  const livre = useLivre();
  const [demande, setDemande] = useState<{ type: TypeGeneration; etapes: unknown[] }>();
  const references = livre.moteur.references(livre.id).filter((r) => r.statut === "confirmee");
  const valide = !!livre.projet.planValideLe;
  return (
    <>
      <Formulaire libelle={valide ? "Rédiger les sections" : "Rédiger un extrait"} envoyer={(d) => {
        const sections = d["sections"]!.split("\n").map((s) => s.trim()).filter(Boolean);
        if (!sections.length) throw new Error("Indiquez au moins une section.");
        if (!valide && sections.length > 1) throw new Error("Une seule section pour un extrait. Validez le plan pour rédiger tout le chapitre.");
        const referenceIds = references.filter((r) => d[r.id]).map((r) => r.id);
        setDemande({ type: valide ? "chapitre" : "extrait", etapes: sections.map((section) => ({ chapitreId, section, referenceIds })) });
      }}>
        <Champ libelle={valide ? "Sections, une par ligne" : "Section à rédiger"} nom="sections" lignes={valide ? 4 : 2} requis
          aide={valide ? "Le coût s'affiche avant le lancement. Rédiger un premier chapitre utilise un crédit pour ce livre." : "Extrait d'essai. Validez le plan pour rédiger le chapitre entier."} />
        {references.length > 0 && (
          <fieldset className="cases">
            <legend>{livre.fiction ? "Éléments de la bible à respecter" : "Preuves à utiliser"}</legend>
            {references.map((r) => <label key={r.id}><input type="checkbox" name={r.id} defaultChecked={references.length <= 20} /><span>{r.faits[0] ? decrireFait(r.faits[0]) : r.contenu}</span></label>)}
          </fieldset>
        )}
      </Formulaire>
      <p className="note"><Link to={`/livre/${livre.id}/assistance`}>Retrouver les textes déjà proposés</Link></p>
      {demande && <LancerIa {...demande} fermer={() => setDemande(undefined)} />}
    </>
  );
}

interface VersionPassage { version: number; texte: string; creeLe: string }

function PanneauHistorique({ passageId, chapitreId }: { passageId: string | null; chapitreId: string }) {
  const livre = useLivre();
  const [versions, setVersions] = useState<VersionPassage[]>([]);
  const enregistre = livre.sauvegarde.etat === "enregistre";
  useEffect(() => {
    setVersions([]);
    if (!passageId || !enregistre) return;
    let abandon = false;
    // Un paragraphe tout juste créé n'est pas encore connu du serveur.
    api<VersionPassage[]>("GET", `projets/${livre.id}/passages/${passageId}/versions`).then((v) => { if (!abandon) setVersions(v); }, () => {});
    return () => { abandon = true; };
  }, [livre, passageId, enregistre]);

  const actuel = passageId ? livre.moteur.passage(passageId).texte : "";
  const vus = new Set([actuel]);
  const anciennes = versions.filter((v) => v.texte && !vus.has(v.texte) && vus.add(v.texte));
  const retires = livre.moteur.etat(livre.id).passages.filter((p) => p.archive && p.chapitreId === chapitreId && p.texte.trim());
  return (
    <>
      <h2>Versions du paragraphe</h2>
      {!passageId ? <p className="note">Placez le curseur dans un paragraphe.</p> : !anciennes.length && <p className="note">{enregistre ? "Aucune version antérieure." : "Disponible après l'enregistrement."}</p>}
      <ul className="fiches">
        {anciennes.map((v) => (
          <li key={v.version}>
            <small>{date(v.creeLe.replace(" ", "T") + (v.creeLe.includes("T") ? "" : "Z"))}, version {v.version}</small>
            <p>{v.texte}</p>
            <button className="lien" onClick={() => { livre.vider(); livre.reecrire(passageId!, v.texte); }}>Revenir à cette version</button>
          </li>
        ))}
      </ul>
      <h2>Paragraphes supprimés</h2>
      {!retires.length && <p className="note">Aucun dans ce chapitre.</p>}
      <ul className="fiches">
        {retires.slice(-50).reverse().map((p) => (
          <li key={p.id}>
            <p>{p.texte}</p>
            <button className="lien" onClick={() => tenter(() => {
              livre.vider();
              livre.moteur.restaurerPassage(p.id, chapitreId, livre.moteur.passagesDuChapitre(livre.id, chapitreId).length);
              livre.texteModifie();
            })}>Remettre à la fin du chapitre</button>
          </li>
        ))}
      </ul>
      <p className="note">{nombre(livre.moteur.passagesDuChapitre(livre.id, chapitreId).length)} paragraphes dans ce chapitre.</p>
    </>
  );
}
