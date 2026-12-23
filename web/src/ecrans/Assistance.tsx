import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { api, ErreurApi, type Budget, type Conditions, type Consommation, type Estimation, type Generation, type TypeGeneration } from "../api.ts";
import { date, Dialogue, dire, euros, nombre, pluriel, signaler, Statut } from "../composants.tsx";
import { useLivre } from "../livre/contexte.ts";
import { annuler, demarrer, estimer, expliquerEchec, poursuivre, rechercher } from "../livre/generation.ts";
import { ResultatIa } from "./ResultatIa.tsx";

export const FONCTIONS: Record<TypeGeneration, { titre: string; effet: string }> = {
  plan: { titre: "Proposition de plan", effet: "L'IA lit votre intention et vos sources, puis propose des chapitres." },
  faits: { titre: "Affirmations repérées", effet: "L'IA relève les phrases qui énoncent un fait vérifiable." },
  citations: { titre: "Preuves proposées", effet: "L'IA relève des extraits dans la source. Chaque extrait est ensuite recherché mot pour mot dans le document." },
  bible: { titre: "Éléments pour la bible", effet: "L'IA relève les personnages, lieux et événements déjà établis dans votre texte." },
  resume: { titre: "Résumé de chapitre", effet: "L'IA résume le chapitre. Ce résumé l'aidera à rédiger les suivants." },
  verification: { titre: "Avis sur une affirmation", effet: "L'IA compare le sens de votre phrase à vos références confirmées. Son avis ne change pas le résultat du contrôle." },
  coherence: { titre: "Contradictions possibles", effet: "L'IA relit tout le livre et signale les passages qui semblent s'opposer." },
  correction: { titre: "Proposition de correction", effet: "L'IA corrige l'orthographe, la grammaire et la ponctuation." },
  reformulation: { titre: "Proposition de reformulation", effet: "L'IA propose une autre version du paragraphe." },
  extrait: { titre: "Extrait rédigé", effet: "L'IA rédige une section d'essai." },
  chapitre: { titre: "Chapitre rédigé", effet: "L'IA rédige les sections une par une. Le premier chapitre utilise un crédit pour ce livre." },
  revision: { titre: "Révision éditoriale", effet: "L'IA lit le chapitre comme le ferait un éditeur et formule des conseils." },
};
export const NATURES: Record<Generation["nature"], string> = {
  extraction: "Extraction par l'IA", interpretation: "Interprétation de l'IA", redaction: "Rédaction par l'IA",
};

type Etape = "estimation" | "pret" | "encours" | "echec";

/** Annonce le coût, lance la demande après accord, puis montre le résultat sans rien changer au livre. */
export function LancerIa({ type, etapes, reprise, fermer }: { type: TypeGeneration; etapes?: unknown[]; reprise?: Generation; fermer: () => void }) {
  const livre = useLivre();
  const [estimation, setEstimation] = useState<Estimation>();
  const [conditions, setConditions] = useState<Conditions>();
  const [accord, setAccord] = useState(false);
  const [differe, setDiffere] = useState(false);
  const [etat, setEtat] = useState<Etape>(reprise ? "encours" : "estimation");
  const [erreur, setErreur] = useState("");
  const [bloquante, setBloquante] = useState<Generation>();
  const [g, setG] = useState<Generation | undefined>(reprise);
  const { titre, effet } = FONCTIONS[type];

  const suivre = async (depart: Generation) => {
    setEtat("encours");
    const fin = await poursuivre(livre.id, depart, setG);
    livre.signalerIa();
    if (fin.statut === "echouee" && !fin.etapes.some((e) => e.statut === "reussie")) throw new Error(expliquerEchec(fin));
    if (fin.statut === "annulee") fermer();
  };
  const echouer = (e: unknown) => { setErreur(e instanceof Error ? e.message : String(e)); setEtat("echec"); };

  useEffect(() => {
    let abandon = false;
    if (reprise) {
      if (reprise.statut === "en_cours" && !reprise.differe) void suivre(reprise).catch(echouer);
      return;
    }
    (async () => {
      await livre.enregistrer();
      const e = await estimer(livre.id, type, etapes);
      const c = e.conditionsAcceptees ? undefined : await api<Conditions>("GET", "ia/conditions");
      if (abandon) return;
      setEstimation(e);
      setConditions(c);
      setEtat("pret");
    })().catch((e) => { if (!abandon) echouer(e); });
    return () => { abandon = true; };
    // Une seule fois, à l'ouverture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const lancer = async () => {
    setErreur("");
    setBloquante(undefined);
    setEtat("encours");
    try {
      if (conditions) {
        await api("POST", "ia/conditions", { version: conditions.version });
        setConditions(undefined);
      }
      const nouvelle = await demarrer(livre.id, type, etapes, differe);
      if (differe) {
        livre.signalerIa();
        if (nouvelle.statut === "echouee") throw new Error(expliquerEchec(nouvelle));
        dire("Demande envoyée. Le résultat apparaîtra dans l'onglet « Assistance IA ».");
        fermer();
        return;
      }
      await suivre(nouvelle);
    } catch (e) {
      if (e instanceof ErreurApi && e.code === "generation_en_cours" && !differe) {
        const [ancienne] = (await rechercher(livre.id, Object.keys(FONCTIONS) as TypeGeneration[], ["en_cours"]).catch(() => [])).filter((x) => !x.differe);
        setBloquante(ancienne);
      }
      echouer(e);
    }
  };

  const fini = g && g.statut !== "en_cours" && etat !== "echec";
  const faites = g?.etapes.filter((e) => e.statut === "reussie").length ?? 0;
  return (
    <Dialogue titre={titre} fermer={fermer} large>
      {etat === "estimation" && <p role="status">Calcul du coût…</p>}
      {etat === "pret" && estimation && (
        <>
          <p>{effet}</p>
          {estimation.simulation && <p className="info">Mode simulation : aucun appel payant, textes fictifs.</p>}
          {estimation.avertissements.map((a) => <p key={a} className="attention">{a}</p>)}
          <dl className="cout">
            <div><dt>Coût probable</dt><dd>{euros(differe ? estimation.differe!.probable : estimation.probable)}</dd></div>
            <div><dt>Au maximum, par essai</dt><dd>{euros(differe ? estimation.differe!.maximum : estimation.maximum)}</dd></div>
            <div><dt>Modèle</dt><dd>{estimation.modele}</dd></div>
            <div><dt>Demandes</dt><dd>{nombre(estimation.etapes)}</dd></div>
          </dl>
          <BarreBudget budget={estimation.budget} />
          {estimation.differe && (
            <label className="interrupteur">
              <input type="checkbox" checked={differe} onChange={(e) => setDiffere(e.target.checked)} />
              <span>Traiter en différé, à moitié prix<small>Résultat le plus souvent dans l'heure, au plus tard le lendemain. Vous pouvez fermer la page.</small></span>
            </label>
          )}
          {conditions && (
            <fieldset className="conditions">
              <legend>Ce que deviennent vos textes</legend>
              <ul>{conditions.points.map((p) => <li key={p}>{p}</li>)}</ul>
              <label className="interrupteur"><input type="checkbox" checked={accord} onChange={(e) => setAccord(e.target.checked)} /><span>J'ai lu ces informations et j'accepte ce traitement.</span></label>
            </fieldset>
          )}
          {!(differe ? estimation.differe!.possible : estimation.possible)
            ? <p className="attention" role="alert">Le budget restant ne couvre pas cette demande. Choisissez moins de texte{estimation.differe && !differe ? " ou le traitement différé" : ""}.</p>
            : !differe && estimation.incertain && <p className="attention">Le budget pourrait s'épuiser avant la fin. La demande s'arrêterait alors sans dépasser le plafond, et les étapes terminées seraient conservées.</p>}
          <div className="actions">
            <button disabled={!(differe ? estimation.differe!.possible : estimation.possible) || (!!conditions && !accord)} onClick={() => void lancer()}>Lancer la demande</button>
            <button className="discret" onClick={fermer}>Annuler</button>
          </div>
        </>
      )}
      {etat === "encours" && !fini && (
        <div className="progression" role="status">
          <p>{g && g.etapes.length > 1 ? `${faites} sur ${pluriel(g.etapes.length, "étape terminée", "étapes terminées")}.` : "Demande en cours…"}</p>
          <progress {...(g && g.etapes.length > 1 && { max: g.etapes.length, value: faites })} />
          <small>Vous pouvez fermer cette fenêtre et continuer à écrire. Le résultat restera dans l'onglet « Assistance IA ».</small>
          {g && <button className="discret" onClick={() => void annuler(livre.id, g.id).catch(signaler)}>Arrêter la demande</button>}
        </div>
      )}
      {etat === "echec" && (
        <>
          <p className="erreur" role="alert">{erreur}</p>
          <div className="actions">
            {bloquante && <button onClick={() => void annuler(livre.id, bloquante.id).then(lancer, echouer)}>Arrêter l'autre demande et lancer celle-ci</button>}
            <button className="discret" onClick={fermer}>Fermer sans relancer</button>
          </div>
        </>
      )}
      {fini && <ResultatIa g={g} fermer={fermer} />}
    </Dialogue>
  );
}

export function BarreBudget({ budget }: { budget: Budget }) {
  const messages = {
    normal: "", cible_depassee: "La cible de budget est dépassée, le plafond n'est pas atteint.",
    alerte: "Plus de 80 % du plafond est utilisé.", atteint: "Le plafond est atteint : l'assistance IA est suspendue pour ce livre.",
  };
  return (
    <div className="budget">
      <p><strong>{euros(budget.cout)}</strong> utilisés sur {euros(budget.plafond)} pour ce livre</p>
      <progress className={budget.niveau} max={budget.plafond} value={Math.min(budget.cout, budget.plafond)} aria-label="Budget d'IA utilisé" />
      {budget.niveau !== "normal" && <p className={budget.niveau === "atteint" ? "erreur" : "attention"} role="alert">{messages[budget.niveau]}</p>}
    </div>
  );
}

type LigneHistorique = Pick<Generation, "id" | "type" | "statut" | "differe" | "creeLe">;
const STATUTS: Record<Generation["statut"], string> = { en_cours: "En cours", terminee: "Terminée", echouee: "Interrompue", annulee: "Arrêtée" };

export function Assistance() {
  const livre = useLivre();
  const [demande, setDemande] = useState<{ type: TypeGeneration; etapes?: unknown[] }>();
  const [ouverte, setOuverte] = useState<Generation>();
  const [liste, setListe] = useState<LigneHistorique[]>();
  const [conso, setConso] = useState<Consommation>();
  const [chapitreId, setChapitreId] = useState(livre.chapitres[0]?.id ?? "");
  const naviguer = useNavigate();
  const base = `projets/${livre.id}`;

  const charger = useCallback(async () => {
    const [l, c] = await Promise.all([api<LigneHistorique[]>("GET", `${base}/generations`), api<Consommation>("GET", `${base}/consommation`)]);
    setListe(l);
    setConso(c);
    return l;
  }, [base]);
  useEffect(() => void charger().catch(signaler), [charger, livre.versionIa]);

  // Relève les demandes différées tant que l'écran est ouvert ; sinon la tâche horaire s'en charge.
  const enAttente = liste?.filter((g) => g.differe && g.statut === "en_cours").map((g) => g.id).join() ?? "";
  useEffect(() => {
    if (!enAttente) return;
    const relever = () => void Promise.all(enAttente.split(",").map((id) => api("POST", `${base}/generations/${id}/etape-suivante`))).then(charger).catch(() => {});
    relever();
    const minuteur = setInterval(relever, 60_000);
    return () => clearInterval(minuteur);
  }, [enAttente, base, charger]);

  const ouvrir = (id: string) => void api<Generation>("GET", `${base}/generations/${id}`).then(setOuverte, signaler);
  const lancer = (type: TypeGeneration, etapes?: unknown[]) => setDemande({ type, ...(etapes && { etapes }) });
  const chapitre = [{ chapitreId }];
  const texte = livre.chapitres.some((c) => livre.mots(c.id) > 0);
  const actives = livre.sources.filter((s) => s.statut !== "retiree");
  const nomChapitre = (id: string | null) => (id ? (livre.chapitres.find((c) => c.id === id)?.titre ?? "Chapitre supprimé") : "Livre entier");

  return (
    <main className="page">
      <div className="entete"><h1>Assistance IA</h1></div>
      {conso?.simulation && <p className="info">Mode simulation : aucun appel payant, textes fictifs.</p>}
      {conso && <BarreBudget budget={conso.budget} />}
      <section>
        <h2>Livre entier</h2>
        <ul className="demandes">
          <Demande type="faits" libelle="Repérer les affirmations" actif={texte} lancer={() => lancer("faits", [{}])} />
          <Demande type="coherence" libelle="Chercher les contradictions" actif={texte} lancer={() => lancer("coherence")} />
          {livre.fiction
            ? <Demande type="bible" libelle="Relever les éléments de la bible" actif={texte} lancer={() => lancer("bible", [{}])} />
            : <Demande type="citations" libelle="Proposer des preuves dans vos sources" actif={actives.length > 0} lancer={() => lancer("citations", actives.slice(0, 50).map((s) => ({ sourceId: s.id })))} />}
        </ul>
      </section>
      {livre.chapitres.length > 0 && (
        <section>
          <h2>Un chapitre</h2>
          <div className="champ">
            <label htmlFor="chapitre-ia">Chapitre concerné</label>
            <select id="chapitre-ia" value={chapitreId} onChange={(e) => setChapitreId(e.target.value)}>{livre.chapitres.map((c) => <option key={c.id} value={c.id}>{c.titre}</option>)}</select>
          </div>
          <ul className="demandes">
            <Demande type="correction" libelle="Corriger le texte" actif={livre.mots(chapitreId) > 0} lancer={() => lancer("correction", chapitre)} />
            <Demande type="revision" libelle="Demander une révision éditoriale" actif={livre.mots(chapitreId) > 0} lancer={() => lancer("revision", chapitre)} />
            <Demande type="resume" libelle="Résumer le chapitre" actif={livre.mots(chapitreId) > 0} lancer={() => lancer("resume", chapitre)} />
            <li><div><strong>Rédiger des sections</strong><p>Dans l'écran « Écrire », panneau « Rédiger ».</p></div><button className="discret" onClick={() => void naviguer(`/livre/${livre.id}/ecrire/${chapitreId}`)}>Ouvrir le chapitre</button></li>
          </ul>
        </section>
      )}
      <section>
        <h2>Demandes récentes</h2>
        {liste && !liste.length && <p className="note">Aucune demande pour l'instant.</p>}
        <ul className="demandes">
          {liste?.map((d) => (
            <li key={d.id}>
              <div><strong>{FONCTIONS[d.type].titre}</strong><p>{date(d.creeLe)} · {STATUTS[d.statut]}{d.differe ? " · En différé" : ""}</p></div>
              <div className="actions">
                {d.statut === "en_cours" && <button className="discret" onClick={() => void annuler(livre.id, d.id).then(charger).catch(signaler)}>Arrêter</button>}
                {d.statut === "en_cours" && !d.differe && <button className="discret" onClick={() => ouvrir(d.id)}>Reprendre</button>}
                {(d.statut === "terminee" || d.statut === "echouee") && <button className="discret" onClick={() => ouvrir(d.id)}>Voir le résultat</button>}
              </div>
            </li>
          ))}
        </ul>
      </section>
      {conso && conso.parFonction.length > 0 && (
        <section>
          <h2>Consommation de ce livre</h2>
          <p className="note">Coûts réels, essais échoués compris. Un appel sans réponse compte pour son montant maximal, par prudence.</p>
          <div className="tableaux">
            <Tableau titre="Par fonction" lignes={conso.parFonction.map((l) => ({ ...l, cle: FONCTIONS[l.cle].titre }))} />
            <Tableau titre="Par modèle" lignes={conso.parModele} />
            <Tableau titre="Par chapitre" lignes={conso.parChapitre.map((l) => ({ ...l, cle: nomChapitre(l.cle) }))} />
          </div>
        </section>
      )}
      <ConditionsIa />
      {demande && <LancerIa {...demande} fermer={() => { setDemande(undefined); void charger().catch(signaler); }} />}
      {ouverte && <LancerIa type={ouverte.type} reprise={ouverte} fermer={() => { setOuverte(undefined); void charger().catch(signaler); }} />}
    </main>
  );
}

function Demande({ type, libelle, actif, lancer }: { type: TypeGeneration; libelle: string; actif: boolean; lancer: () => void }) {
  return <li><div><strong>{libelle}</strong><p>{FONCTIONS[type].effet}</p></div><button className="discret" disabled={!actif} aria-label={`Voir le coût : ${libelle}`} onClick={lancer}>Voir le coût</button></li>;
}

function Tableau({ titre, lignes }: { titre: string; lignes: { cle: string | null; appels: number; cout: number }[] }) {
  return (
    <table>
      <caption>{titre}</caption>
      <thead><tr><th scope="col">Élément</th><th scope="col">Appels</th><th scope="col">Coût</th></tr></thead>
      <tbody>{lignes.map((l) => <tr key={l.cle}><th scope="row">{l.cle}</th><td>{nombre(l.appels)}</td><td>{euros(l.cout)}</td></tr>)}</tbody>
    </table>
  );
}

function ConditionsIa() {
  const [c, setC] = useState<Conditions>();
  return (
    <details className="conditions" onToggle={() => { if (!c) api<Conditions>("GET", "ia/conditions").then(setC, signaler); }}>
      <summary>Ce que deviennent vos textes</summary>
      <ul>{c?.points.map((p) => <li key={p}>{p}</li>)}</ul>
    </details>
  );
}

export function Nature({ g, children }: { g: Generation; children?: ReactNode }) {
  return <p className="nature"><Statut ton="neutre">{NATURES[g.nature]}</Statut> {children}</p>;
}

