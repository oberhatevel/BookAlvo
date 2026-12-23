import { useEffect, useMemo, useRef, useState } from "react";
import { trouverCitation, type Reference } from "../../../src/index.js";
import { Champ, date, Dialogue, dire, Fichier, Formulaire, nombre, pluriel, tenter } from "../composants.tsx";
import { decrireFait, useLivre } from "../livre/contexte.ts";
import { lireSource } from "../livre/importer.ts";
import type { SourceLivre } from "../livre/Livre.ts";
import { LancerIa } from "./Assistance.tsx";
import { ChampsFait, lireFait } from "./ChampsFait.tsx";

export function References() {
  return useLivre().fiction ? <Bible /> : <Sources />;
}

// --- Fiction -----------------------------------------------------------------

const TYPES = { fiche: "Personnage ou lieu", evenement: "Événement", regle: "Règle du monde" } as const;

function Bible() {
  const livre = useLivre();
  const [edite, setEdite] = useState<Reference | "nouveau">();
  const [ia, setIa] = useState(false);
  const toutes = livre.moteur.references(livre.id).filter((r) => r.statut !== "retiree");
  const proposees = toutes.filter((r) => r.statut === "proposee");
  const fiches = toutes.filter((r) => r.statut === "confirmee");
  return (
    <main className="page">
      <div className="entete">
        <h1>Bible</h1>
        <div className="actions">
          <button onClick={() => setEdite("nouveau")}>Ajouter un élément</button>
          <button className="discret" onClick={() => setIa(true)}>Relever dans mon texte avec l'IA</button>
        </div>
      </div>
      {proposees.length > 0 && (
        <section>
          <h2>Propositions à confirmer</h2>
          <p className="note">Elles ne servent à aucun contrôle avant votre confirmation.</p>
          <ul className="fiches">{proposees.map((r) => <Fiche key={r.id} r={r} modifier={() => setEdite(r)} />)}</ul>
        </section>
      )}
      {!toutes.length && <div className="vide"><p>Notez ici ce qui est établi dans votre récit : « Léa a 32 ans en 2020 », « la magie est interdite à Orne depuis 1890 ». Vos chapitres y seront comparés.</p></div>}
      {(Object.keys(TYPES) as (keyof typeof TYPES)[]).map((type) => {
        const liste = fiches.filter((r) => r.type === type);
        return liste.length > 0 && (
          <section key={type}>
            <h2>{{ fiche: "Personnages et lieux", evenement: "Événements", regle: "Règles du monde" }[type]}</h2>
            <ul className="fiches">{liste.map((r) => <Fiche key={r.id} r={r} modifier={() => setEdite(r)} />)}</ul>
          </section>
        );
      })}
      {ia && <LancerIa type="bible" etapes={[{}]} fermer={() => setIa(false)} />}
      {edite && (
        <Dialogue titre={edite === "nouveau" ? "Nouvel élément" : "Modifier l'élément"} fermer={() => setEdite(undefined)} large>
          <Formulaire libelle="Enregistrer" annuler={() => setEdite(undefined)} envoyer={(d) => {
            const faits = [lireFait(d), ...(edite === "nouveau" ? [] : edite.faits.slice(1))];
            const contenu = d["contenu"]!.trim() || decrireFait(faits[0]!);
            // L'auteur a saisi lui-même l'élément : sa saisie vaut confirmation.
            if (edite === "nouveau") livre.moteur.ajouterReference(livre.id, { type: d["type"] as keyof typeof TYPES, contenu, faits, statut: "confirmee" });
            else livre.moteur.modifierReference(edite.id, { contenu, faits });
            livre.change();
            setEdite(undefined);
          }}>
            {edite === "nouveau" && (
              <div className="champ"><label htmlFor="type-fiche">Catégorie</label>
                <select id="type-fiche" name="type">{Object.entries(TYPES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
            )}
            <ChampsFait reference fait={edite === "nouveau" ? undefined : edite.faits[0]} />
            <Champ libelle="Description" nom="contenu" lignes={3} max={100000} valeur={edite === "nouveau" ? "" : edite.contenu} aide="Facultatif. Transmise à l'IA lorsqu'elle rédige." />
          </Formulaire>
        </Dialogue>
      )}
    </main>
  );
}

function Fiche({ r, modifier }: { r: Reference; modifier?: () => void }) {
  const livre = useLivre();
  const faits = r.faits.map(decrireFait);
  return (
    <li>
      <p>{r.type === "extrait" ? `« ${r.contenu} »` : r.contenu}{r.localisation?.page !== undefined && <small> Page {r.localisation.page}</small>}</p>
      {faits.filter((f) => f !== r.contenu).map((f) => <small key={f}>{f}</small>)}
      <div className="actions">
        {r.statut === "proposee" && <button className="lien" onClick={() => tenter(() => { livre.moteur.confirmerReference(r.id); livre.change(); })}>Confirmer</button>}
        {modifier && <button className="lien" onClick={modifier}>Modifier</button>}
        <button className="lien danger" onClick={() => tenter(() => { livre.moteur.retirerReference(r.id); livre.change(); dire("Élément retiré. Les passages concernés sont à réexaminer."); })}>Retirer</button>
      </div>
    </li>
  );
}

// --- Documentaire --------------------------------------------------------------

function Sources() {
  const livre = useLivre();
  const actives = livre.sources.filter((s) => s.statut !== "retiree");
  const [choisie, setChoisie] = useState<string>();
  const [collage, setCollage] = useState(false);
  const source = actives.find((s) => s.id === choisie) ?? actives[0];
  const importer = async (f: File) => {
    setChoisie(livre.ajouterSource(f.name.replace(/\.[^.]+$/, "").slice(0, 250) || "Document", await lireSource(f)).id);
  };
  return (
    <main className="atelier sources">
      <nav className="colonne" aria-label="Sources">
        <h1>Sources</h1>
        <ul className="menu">
          {actives.map((s) => <li key={s.id}><button aria-current={s === source} onClick={() => setChoisie(s.id)}>{s.nom}</button></li>)}
        </ul>
        <Fichier libelle="Ajouter une source" accepte=".pdf,.docx,.txt,.md" choisir={importer} />
        <button className="discret" onClick={() => setCollage(true)}>Coller un texte</button>
        <p className="note">PDF, Word ou texte. Le fichier est lu sur votre ordinateur : seul son texte est enregistré.</p>
      </nav>
      {source ? <LecteurSource key={source.id} source={source} /> : (
        <section className="lecture"><div className="vide"><p>Ajoutez un document pour retrouver les passages qui soutiennent votre texte.</p></div></section>
      )}
      {collage && (
        <Dialogue titre="Coller un texte" fermer={() => setCollage(false)}>
          <Formulaire libelle="Ajouter la source" annuler={() => setCollage(false)} envoyer={({ nom, texte }) => {
            if (!texte?.trim()) throw new Error("Le texte est vide.");
            if (texte.length > 1_400_000) throw new Error("Texte trop long : découpez-le.");
            setChoisie(livre.ajouterSource(nom!.trim(), { texte }).id);
            setCollage(false);
          }}>
            <Champ libelle="Nom de la source" nom="nom" requis max={255} aide={`Ex. : Entretien du ${date(new Date().toISOString())}`} />
            <Champ libelle="Texte" nom="texte" lignes={10} requis />
          </Formulaire>
        </Dialogue>
      )}
    </main>
  );
}

function LecteurSource({ source }: { source: SourceLivre }) {
  const livre = useLivre();
  const zone = useRef<HTMLDivElement>(null);
  const [selection, setSelection] = useState("");
  const [extrait, setExtrait] = useState<string>();
  const [retrait, setRetrait] = useState(false);
  const [ia, setIa] = useState(false);
  const [visible, setVisible] = useState(60_000);
  const references = livre.moteur.references(livre.id).filter((r) => r.sourceId === source.id && r.statut !== "retiree");

  useEffect(() => {
    const observer = () => {
      const s = getSelection();
      setSelection(s?.rangeCount && zone.current?.contains(s.getRangeAt(0).commonAncestorContainer) ? s.toString().trim() : "");
    };
    document.addEventListener("selectionchange", observer);
    return () => document.removeEventListener("selectionchange", observer);
  }, []);

  const cle = references.map((r) => `${r.id}:${r.version}`).join();
  const morceaux = useMemo(() => {
    const reperes = references.flatMap((r) => (r.localisation ? [r.localisation] : [])).sort((a, b) => a.debut - b.debut);
    const resultat: { texte: string; marque: boolean }[] = [];
    let position = 0;
    for (const { debut, fin } of reperes) {
      if (debut < position || debut > visible) continue;
      resultat.push({ texte: source.texte.slice(position, debut), marque: false }, { texte: source.texte.slice(debut, fin), marque: true });
      position = fin;
    }
    resultat.push({ texte: source.texte.slice(position, Math.max(visible, position)), marque: false });
    return resultat;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cle, source.texte, visible]);

  return (
    <>
      <section className="lecture">
        <div className="entete">
          <div><h2>{source.nom}</h2><small>{source.statut === "partielle" ? "Texte lu en partie" : "Texte lu"} · {nombre(source.texte.length)} caractères</small></div>
          <div className="actions"><button disabled={!selection} onMouseDown={(e) => e.preventDefault()} onClick={() => setExtrait(selection)}>Utiliser la sélection comme preuve</button>
          <button className="discret" onClick={() => setIa(true)}>Proposer des preuves avec l'IA</button></div>
        </div>
        <div ref={zone} className="texte-source">
          {morceaux.map((m, i) => (m.marque ? <mark key={i}>{m.texte}</mark> : <span key={i}>{m.texte}</span>))}
        </div>
        {visible < source.texte.length && <button className="discret" onClick={() => setVisible(visible + 100_000)}>Afficher la suite ({nombre(source.texte.length - visible)} caractères)</button>}
      </section>
      <aside className="colonne">
        <h2>{pluriel(references.length, "preuve")}</h2>
        {!references.length && <p className="note">Sélectionnez une phrase dans le document pour en faire une preuve.</p>}
        <ul className="fiches">{references.map((r) => <Fiche key={r.id} r={r} />)}</ul>
        <label className="interrupteur">
          <input type="checkbox" checked={source.publique} onChange={(e) => livre.rendrePublique(source.id, e.target.checked)} />
          <span>Citer cette source dans le livre<small>Son nom apparaîtra en note de bas de page dans l'export Word.</small></span>
        </label>
        <button className="lien danger" onClick={() => setRetrait(true)}>Retirer la source</button>
      </aside>
      {ia && <LancerIa type="citations" etapes={[{ sourceId: source.id }]} fermer={() => setIa(false)} />}
      {extrait !== undefined && (
        <Dialogue titre="Nouvelle preuve" fermer={() => setExtrait(undefined)} large>
          <blockquote>{extrait}</blockquote>
          {trouverCitation(source.texte, extrait).length > 1 && <p className="note">Cet extrait apparaît plusieurs fois : aucune page ne sera indiquée. Allongez la sélection pour la préciser.</p>}
          <Formulaire libelle="Enregistrer la preuve" annuler={() => setExtrait(undefined)} envoyer={(d) => {
            livre.moteur.ajouterReference(livre.id, { type: "extrait", contenu: extrait, sourceId: source.id, faits: [lireFait(d)], statut: "confirmee" });
            livre.change();
            setExtrait(undefined);
          }}>
            <p>Que prouve cet extrait ?</p>
            <ChampsFait reference />
          </Formulaire>
        </Dialogue>
      )}
      {retrait && (
        <Dialogue titre={`Retirer « ${source.nom} » ?`} fermer={() => setRetrait(false)}>
          <p>Son texte sera effacé et ses preuves retirées. Les affirmations qui s'y appuient seront à réexaminer.</p>
          <Formulaire danger libelle="Retirer la source" annuler={() => setRetrait(false)} envoyer={() => livre.retirerSource(source.id)}>{null}</Formulaire>
        </Dialogue>
      )}
    </>
  );
}
