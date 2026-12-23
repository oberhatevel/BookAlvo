import { useEffect, useRef, useState } from "react";
import { Link, Navigate, NavLink, useParams } from "react-router";
import icone from "../../../charte/icone.svg";
import logo from "../../../charte/logo.svg";
import { Dialogue, dire, pluriel, signaler } from "../composants.tsx";
import { ContexteLivre, useLivre } from "../livre/contexte.ts";
import { exporterTexte, exporterWord } from "../livre/exporter.ts";
import { Livre } from "../livre/Livre.ts";
import { Assistance } from "./Assistance.tsx";
import { Ecrire } from "./Ecrire.tsx";
import { Plan } from "./Plan.tsx";
import { References } from "./References.tsx";
import { Verifier } from "./Verifier.tsx";

export function EcranLivre() {
  const { id = "" } = useParams();
  const [livre, setLivre] = useState<Livre>();
  const [erreur, setErreur] = useState("");
  const [essai, setEssai] = useState(0);

  useEffect(() => {
    let ouvert: Livre | undefined;
    let abandonne = false;
    setLivre(undefined);
    Livre.ouvrir(id).then(
      (l) => { if (!abandonne) setLivre((ouvert = l)); },
      (e: Error) => { if (!abandonne) setErreur(e.message); },
    );
    const quitter = (e: BeforeUnloadEvent) => { ouvert?.vider(); if (ouvert?.enAttente) e.preventDefault(); };
    const masquer = () => { if (document.hidden) ouvert?.vider(); if (document.hidden && ouvert?.enAttente) void ouvert.enregistrer().catch(() => {}); };
    addEventListener("beforeunload", quitter);
    document.addEventListener("visibilitychange", masquer);
    return () => {
      abandonne = true;
      removeEventListener("beforeunload", quitter);
      document.removeEventListener("visibilitychange", masquer);
      ouvert?.fermer();
    };
  }, [id, essai]);

  if (erreur) return <main className="page"><h1>Livre indisponible</h1><p>{erreur}</p><Link to="/">Revenir à vos livres</Link></main>;
  if (!livre) return <p className="attente">Ouverture du livre…</p>;
  return (
    <ContexteLivre value={livre}>
      <Cadre recharger={() => setEssai(essai + 1)} />
    </ContexteLivre>
  );
}

function Cadre({ recharger }: { recharger: () => void }) {
  const livre = useLivre();
  const { onglet, chapitreId } = useParams();
  const [exporter, setExporter] = useState(false);
  const base = `/livre/${livre.id}`;
  const aTraiter = livre.moteur.aTraiter(livre.id).length;
  if (!onglet) return <Navigate to={livre.chapitres[0] ? `${base}/ecrire/${livre.chapitres[0].id}` : `${base}/plan`} replace />;

  return (
    <div className="livre">
      <header className="barre">
        <Link to="/" className="accueil" aria-label="BookAlvo" onClick={(e) => {
          if ("message" in livre.sauvegarde && !confirm("Vos dernières modifications ne sont pas enregistrées. Quitter quand même ?")) e.preventDefault();
        }}><img className="complet" src={logo} alt="" width="136" height="33" /><img className="compact" src={icone} alt="" width="36" height="36" /></Link>
        <p className="titre-livre">{livre.projet.titre}</p>
        <nav className="onglets">
          <NavLink to={`${base}/plan`}>Plan</NavLink>
          <NavLink to={`${base}/ecrire`}>Écrire</NavLink>
          <NavLink to={`${base}/references`}>{livre.fiction ? "Bible" : "Sources"}</NavLink>
          <NavLink to={`${base}/verifier`}>Contrôle{aTraiter > 0 && <span className="pastille" aria-label={`${aTraiter} à traiter`}>{aTraiter}</span>}</NavLink>
          <NavLink to={`${base}/assistance`}>Assistance IA</NavLink>
        </nav>
        <EtatSauvegarde />
        <button className="discret" onClick={() => setExporter(true)}>Exporter</button>
      </header>
      <Alerte recharger={recharger} />
      {onglet === "plan" && <Plan />}
      {onglet === "ecrire" && <Ecrire chapitreId={chapitreId} />}
      {onglet === "references" && <References />}
      {onglet === "verifier" && <Verifier />}
      {onglet === "assistance" && <Assistance />}
      {exporter && <Export fermer={() => setExporter(false)} />}
    </div>
  );
}

function Export({ fermer }: { fermer: () => void }) {
  const livre = useLivre();
  const restants = livre.moteur.aTraiter(livre.id).length;
  const vides = livre.chapitres.filter((c) => !livre.mots(c.id)).length;
  const mots = livre.chapitres.reduce((n, c) => n + livre.mots(c.id), 0);
  const notes = livre.sources.filter((s) => s.publique && s.statut !== "retiree").length;
  const avertissements = [
    restants > 0 && `${pluriel(restants, "affirmation reste", "affirmations restent")} à traiter dans « Contrôle ».`,
    vides > 0 && `${pluriel(vides, "chapitre est vide", "chapitres sont vides")}.`,
    !livre.fiction && !notes && "Aucune source n'est rendue publique : le document n'aura pas de notes de bas de page.",
  ].filter((a) => a !== false);
  return (
    <Dialogue titre="Exporter le livre" fermer={fermer}>
      <p>{livre.projet.titre} · {pluriel(livre.chapitres.length, "chapitre")} · {pluriel(mots, "mot")}, dans leur état actuel.</p>
      {avertissements.length > 0 && <div className="attention"><p>À savoir avant l'export :</p><ul className="puces">{avertissements.map((a) => <li key={a}>{a}</li>)}</ul></div>}
      <div className="actions">
        <button onClick={() => void exporterWord(livre).then(() => { dire(restants ? "Document Word créé, avec des affirmations encore à traiter." : "Document Word créé."); fermer(); }, signaler)}>Créer le document Word</button>
        <button className="discret" onClick={() => { exporterTexte(livre); fermer(); }}>Créer un fichier texte</button>
      </div>
      <p className="note">L'export EPUB n'est pas encore disponible.</p>
    </Dialogue>
  );
}

function EtatSauvegarde() {
  const { etat } = useLivre().sauvegarde;
  const heure = useRef<string>(undefined);
  const precedent = useRef(etat);
  if (precedent.current !== etat) {
    if (etat === "enregistre") heure.current = new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }).replace(":", "\u00a0h\u00a0");
    precedent.current = etat;
  }
  const texte = etat === "enregistre" ? `Enregistré${heure.current ? ` à ${heure.current}` : ""}`
    : etat === "en_attente" || etat === "en_cours" ? "Enregistrement…" : "Enregistrement impossible";
  return <p className={`sauvegarde ${etat}`} role="status">{texte}</p>;
}

function Alerte({ recharger }: { recharger: () => void }) {
  const livre = useLivre();
  const s = livre.sauvegarde;
  if (!("message" in s)) return null;
  const consignes = {
    hors_ligne: "Vos modifications restent dans cette page et seront renvoyées automatiquement. Ne la fermez pas.",
    session: "Reconnectez-vous dans un autre onglet, puis réessayez ici. Vos modifications restent dans cette page.",
    conflit: "Téléchargez votre version si vous voulez la garder : recharger la remplace par la version enregistrée.",
    refuse: "Le serveur a refusé vos dernières modifications. Téléchargez votre texte par précaution.",
  };
  return (
    <div className="alerte" role="alert">
      <p><strong>{s.message}</strong> {consignes[s.etat]}</p>
      {s.etat !== "conflit" && <button onClick={() => void livre.enregistrer().catch(() => {})}>Réessayer</button>}
      {s.etat === "session" && <a className="bouton discret" href="/app/" target="_blank" rel="noreferrer">Se reconnecter</a>}
      <button className="discret" onClick={() => exporterTexte(livre)}>Télécharger mon texte</button>
      {s.etat === "conflit" && <button className="discret" onClick={recharger}>Recharger le livre</button>}
    </div>
  );
}
