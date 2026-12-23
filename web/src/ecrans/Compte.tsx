import { useEffect } from "react";
import { Link, useNavigate } from "react-router";
import { api, type Profil } from "../api.ts";
import { Accueil, Champ, Formulaire, signaler } from "../composants.tsx";

export function Compte({ profil, actualiser, quitter }: { profil: Profil; actualiser: () => void; quitter: () => void }) {
  const naviguer = useNavigate();
  useEffect(actualiser, [actualiser]);
  const partir = () => { void naviguer("/"); quitter(); };
  return (
    <>
      <header className="barre">
        <Accueil />
        <nav><Link to="/">Vos livres</Link></nav>
      </header>
      <main className="page etroite">
        <h1>Votre compte</h1>
        <p>{profil.name}, {profil.email}</p>
        <dl className="chiffres">
          <div><dt>Crédits disponibles</dt><dd>{profil.creditsDisponibles}</dd></div>
          <div><dt>Essais d'IA restants</dt><dd>{profil.etapesDecouverteRestantes}</dd></div>
        </dl>
        <p>Un crédit permet de rédiger un livre entier avec l'assistance IA. Écrire, vérifier et exporter ne consomme pas de crédit.</p>
        <button className="discret" onClick={() => void api("POST", "deconnexion").then(partir, signaler)}>Se déconnecter</button>
        <details className="zone-danger">
          <summary>Supprimer le compte</summary>
          <p>Tous vos livres seront effacés définitivement. Exportez-les d'abord si vous souhaitez les garder.</p>
          <Formulaire danger libelle="Supprimer mon compte" envoyer={async (d) => { await api("DELETE", "moi", d); partir(); }}>
            <Champ libelle="Mot de passe" nom="password" type="password" requis autoComplete="current-password" />
          </Formulaire>
        </details>
      </main>
    </>
  );
}
