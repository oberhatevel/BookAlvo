import { Link } from "react-router";
import icone from "../../charte/icone.svg";
import logo from "../../charte/logo.svg";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";

// --- Messages ----------------------------------------------------------------

type Message = { id: number; texte: string; erreur: boolean };
let ecouter: ((m: Message) => void) | undefined;
let compteur = 0;

export function dire(texte: string): void {
  ecouter?.({ id: ++compteur, texte, erreur: false });
}

export function signaler(e: unknown): void {
  ecouter?.({ id: ++compteur, texte: e instanceof Error ? e.message : String(e), erreur: true });
}

/** Exécute une action du moteur et affiche son refus éventuel. */
export function tenter<T>(action: () => T): T | undefined {
  try {
    return action();
  } catch (e) {
    signaler(e);
    return undefined;
  }
}

export function Messages() {
  const [liste, setListe] = useState<Message[]>([]);
  const fermer = (id: number) => setListe((l) => l.filter((m) => m.id !== id));
  useEffect(() => {
    ecouter = (m) => {
      setListe((l) => [...l.slice(-2), m]);
      if (!m.erreur) setTimeout(() => fermer(m.id), 5000);
    };
    return () => (ecouter = undefined);
  }, []);
  return (
    <div className="messages" role="status">
      {liste.map((m) => (
        <p key={m.id} className={m.erreur ? "erreur" : ""}>
          {m.texte}
          <button type="button" className="lien" onClick={() => fermer(m.id)}>Fermer</button>
        </p>
      ))}
    </div>
  );
}

// --- Formulaires -------------------------------------------------------------

interface ProprietesChamp {
  libelle: string;
  nom: string;
  aide?: string | undefined;
  type?: string;
  valeur?: string | number | undefined;
  requis?: boolean;
  lignes?: number;
  suggestions?: string[];
  max?: number;
  min?: number;
  autoComplete?: string;
}

export function Champ({ libelle, nom, aide, type = "text", valeur, requis, lignes, suggestions, max, min, autoComplete }: ProprietesChamp) {
  const id = useId();
  const commun = {
    id, name: nom, defaultValue: valeur ?? "", required: requis ?? false,
    ...(aide && { "aria-describedby": `${id}-aide` }), ...(max && { maxLength: max }), ...(min && { minLength: min }),
  };
  return (
    <div className="champ">
      <label htmlFor={id}>{libelle}</label>
      {lignes ? <textarea {...commun} rows={lignes} /> : (
        <input {...commun} type={type} {...(type === "number" && { step: "any" })} {...(suggestions && { list: `${id}-liste` })} {...(autoComplete && { autoComplete })} />
      )}
      {suggestions && <datalist id={`${id}-liste`}>{suggestions.map((s) => <option key={s} value={s} />)}</datalist>}
      {aide && <small id={`${id}-aide`}>{aide}</small>}
    </div>
  );
}

/** Formulaire qui bloque les doubles envois et affiche l'erreur sur place. */
export function Formulaire({ envoyer, libelle, children, annuler, secondaire, danger }: {
  envoyer: (d: Record<string, string>) => unknown;
  libelle: string;
  children: ReactNode;
  annuler?: () => void;
  /** Une autre action de l'écran est la principale. */
  secondaire?: boolean;
  danger?: boolean;
}) {
  const [erreur, setErreur] = useState("");
  const [occupe, setOccupe] = useState(false);
  const soumettre = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const donnees = Object.fromEntries([...new FormData(e.currentTarget)].map(([k, v]) => [k, String(v)]));
    setErreur("");
    setOccupe(true);
    try {
      await envoyer(donnees);
    } catch (x) {
      setErreur(x instanceof Error ? x.message : String(x));
    } finally {
      setOccupe(false);
    }
  };
  return (
    <form onSubmit={(e) => void soumettre(e)}>
      {children}
      {erreur && <p className="erreur" role="alert">{erreur}</p>}
      <div className="actions">
        <button className={danger ? "detruire" : secondaire ? "discret" : ""} disabled={occupe}>{occupe ? "Un instant…" : libelle}</button>
        {annuler && <button type="button" className="discret" onClick={annuler}>Annuler</button>}
      </div>
    </form>
  );
}

export function Dialogue({ titre, fermer, children, large }: { titre: string; fermer: () => void; children: ReactNode; large?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const declencheur = useRef(document.activeElement);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    const retour = declencheur.current;
    // L'élément est retiré de la page sans fermeture native : le focus est rendu ici.
    return () => { setTimeout(() => { if (retour instanceof HTMLElement && retour.isConnected && document.activeElement === document.body) retour.focus({ preventScroll: true }); }); };
  }, []);
  return (
    <dialog ref={ref} aria-labelledby={id} className={large ? "large" : ""} onCancel={(e) => { if (e.target === ref.current) { e.preventDefault(); fermer(); } }}>
      <header>
        <h2 id={id}>{titre}</h2>
        <button type="button" className="discret" onClick={fermer}>Fermer</button>
      </header>
      {children}
    </dialog>
  );
}

const TONS = { bon: ["ok", "✓"], doute: ["warn", "△"], mauvais: ["error", "!"], info: ["info", "↻"], neutre: ["neutral", "–"] } as const;
export type Ton = keyof typeof TONS;

export function Statut({ ton, children }: { ton: Ton; children: ReactNode }) {
  const [data, icone] = TONS[ton];
  return <span className="ba-status" data-tone={data}><span aria-hidden="true">{icone}</span> {children}</span>;
}

export function Accueil() {
  return (
    <Link to="/" className="accueil" aria-label="BookAlvo">
      <img className="complet" src={logo} alt="" width="136" height="33" />
      <img className="compact" src={icone} alt="" width="36" height="36" />
    </Link>
  );
}

export function Fichier({ libelle, accepte, choisir }: { libelle: string; accepte: string; choisir: (f: File) => Promise<void> }) {
  const [occupe, setOccupe] = useState(false);
  return (
    <label className={`bouton ${occupe ? "occupe" : ""}`}>
      {occupe ? "Lecture du fichier…" : libelle}
      <input
        type="file" accept={accepte} disabled={occupe}
        onChange={(e) => {
          const champ = e.currentTarget;
          const fichier = champ.files?.[0];
          if (!fichier) return;
          setOccupe(true);
          void choisir(fichier).catch(signaler).finally(() => { setOccupe(false); champ.value = ""; });
        }}
      />
    </label>
  );
}

export const date = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
export const nombre = (n: number) => n.toLocaleString("fr-FR");
/** Montant en micro-euros. */
export const euros = (n: number) => (n > 0 && n < 5000 ? "moins de 0,01\u00a0€" : (n / 1e6).toLocaleString("fr-FR", { style: "currency", currency: "EUR" }));
export const pluriel = (n: number, mot: string, s = `${mot}s`) => `${nombre(n)} ${n > 1 ? s : mot}`;
