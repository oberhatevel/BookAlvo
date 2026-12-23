import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { api, type Profil, type ResumeProjet } from "../api.ts";
import { Accueil, Champ, date, Dialogue, Formulaire, pluriel, signaler } from "../composants.tsx";

/** Choix fait sur la page d'accueil du site. */
function romanChoisi(): boolean {
  try {
    return localStorage.getItem("bookalvo.parcours") === "fiction";
  } catch {
    return false;
  }
}

export function Bibliotheque({ profil }: { profil: Profil }) {
  const [projets, setProjets] = useState<ResumeProjet[]>();
  const [creation, setCreation] = useState(false);
  const [aSupprimer, setASupprimer] = useState<ResumeProjet>();
  const [archives, setArchives] = useState(false);
  const naviguer = useNavigate();
  const charger = () => api<ResumeProjet[]>("GET", "projets").then(setProjets, signaler);
  useEffect(() => void charger(), []);

  const visibles = projets?.filter((p) => !!p.archiveLe === archives) ?? [];
  const nbArchives = projets?.filter((p) => p.archiveLe).length ?? 0;
  const archiver = (p: ResumeProjet) =>
    void api("PATCH", `projets/${p.id}`, { archive: !p.archiveLe }).then(charger, signaler);

  return (
    <>
      <header className="barre">
        <Accueil />
        <nav><Link to="/compte">{profil.name}</Link></nav>
      </header>
      <main className="page">
        <div className="entete">
          <h1>{archives ? "Livres archivés" : "Vos livres"}</h1>
          <button onClick={() => setCreation(true)}>Créer un livre</button>
        </div>
        {projets && !visibles.length && (
          <div className="vide">
            <p>{archives ? "Aucun livre archivé." : "Aucun livre pour l'instant. Partez d'une idée, de vos documents ou d'un manuscrit existant."}</p>
          </div>
        )}
        <ul className="livres">
          {visibles.map((p, i) => (
            <li key={p.id}>
              <div>
                <Link to={`/livre/${p.id}`}>{p.titre}</Link>
                <p>{p.type === "fiction" ? "Fiction" : "Documentaire"} · Modifié le {date(p.modifieLe)} · {p.planValideLe ? "Rédaction" : "Plan en préparation"}</p>
              </div>
              <div className="actions">
                {!archives && i === 0 && <Link className="bouton" to={`/livre/${p.id}`}>Reprendre</Link>}
                <button className="lien" onClick={() => archiver(p)}>{p.archiveLe ? "Remettre" : "Archiver"}</button>
                <button className="lien danger" onClick={() => setASupprimer(p)}>Supprimer</button>
              </div>
            </li>
          ))}
        </ul>
        {(nbArchives > 0 || archives) && (
          <button className="lien" onClick={() => setArchives(!archives)}>{archives ? "Revenir aux livres" : `Voir ${pluriel(nbArchives, "livre archivé", "livres archivés")}`}</button>
        )}
      </main>
      {creation && (
        <Dialogue titre="Créer un livre" fermer={() => setCreation(false)}>
          <Formulaire libelle="Créer le livre" annuler={() => setCreation(false)} envoyer={async ({ titre, type }) => {
            const p = await api<ResumeProjet>("POST", "projets", { titre, type });
            void naviguer(`/livre/${p.id}/plan`);
          }}>
            <Champ libelle="Titre provisoire" nom="titre" requis max={255} />
            <fieldset className="choix">
              <legend>Type de livre</legend>
              <label><input type="radio" name="type" value="documentaire" defaultChecked={!romanChoisi()} /><span><strong>Documentaire</strong>Guide, essai, livre d'expert. Vos affirmations sont reliées à des sources.</span></label>
              <label><input type="radio" name="type" value="fiction" defaultChecked={romanChoisi()} /><span><strong>Fiction</strong>Roman, nouvelle. Votre récit est comparé à une bible des personnages et des lieux.</span></label>
            </fieldset>
          </Formulaire>
        </Dialogue>
      )}
      {aSupprimer && (
        <Dialogue titre={`Supprimer « ${aSupprimer.titre} » ?`} fermer={() => setASupprimer(undefined)}>
          <p>Le texte, les sources et l'historique seront effacés définitivement.</p>
          <Formulaire danger libelle="Supprimer définitivement" annuler={() => setASupprimer(undefined)} envoyer={async () => {
            await api("DELETE", `projets/${aSupprimer.id}`);
            setASupprimer(undefined);
            await charger();
          }}>{null}</Formulaire>
        </Dialogue>
      )}
    </>
  );
}
