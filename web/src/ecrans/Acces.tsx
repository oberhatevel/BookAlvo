import { useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { api, type Profil } from "../api.ts";
import logo from "../../../charte/logo.svg";
import { Champ, dire, Formulaire } from "../composants.tsx";
import { PageAccueil } from "./Accueil.tsx";

function Cadre({ children }: { children: ReactNode }) {
  return (
    <main className="acces">
      <img src={logo} alt="BookAlvo" width="165" height="40" />
      <section>{children}</section>
    </main>
  );
}

export function Acces({ entrer }: { entrer: (p: Profil) => void }) {
  const { pathname } = useLocation();
  const [mode, setMode] = useState<"accueil" | "connexion" | "inscription" | "oubli">(pathname === "/" ? "accueil" : "connexion");
  const courriel = <Champ libelle="Adresse e-mail" nom="email" type="email" autoComplete="email" requis />;
  if (mode === "accueil") return <PageAccueil essayer={() => setMode("inscription")} connecter={() => setMode("connexion")} />;
  if (mode === "oubli") {
    return (
      <Cadre>
        <h1>Mot de passe oublié</h1>
        <Formulaire key="o" libelle="Recevoir un lien" annuler={() => setMode("connexion")} envoyer={async (d) => {
          await api("POST", "mot-de-passe/oubli", d);
          dire("Si un compte existe à cette adresse, un lien vient d'être envoyé.");
          setMode("connexion");
        }}>{courriel}</Formulaire>
      </Cadre>
    );
  }
  const nouveau = mode === "inscription";
  return (
    <Cadre>
      <h1>{nouveau ? "Créer un compte" : "Se connecter"}</h1>
      <Formulaire key={mode} libelle={nouveau ? "Créer mon compte" : "Se connecter"} envoyer={async (d) => entrer(await api<Profil>("POST", mode, d))}>
        {nouveau && <Champ libelle="Nom" nom="name" autoComplete="name" requis max={255} />}
        {courriel}
        <Champ libelle="Mot de passe" nom="password" type="password" requis autoComplete={nouveau ? "new-password" : "current-password"}
          {...(nouveau && { min: 10, aide: "10 caractères au minimum." })} />
      </Formulaire>
      <p className="alternatives">
        <button className="lien" onClick={() => setMode(nouveau ? "connexion" : "inscription")}>{nouveau ? "J'ai déjà un compte" : "Créer un compte"}</button>
        {!nouveau && <button className="lien" onClick={() => setMode("oubli")}>Mot de passe oublié</button>}
      </p>
    </Cadre>
  );
}

export function Reinitialisation() {
  const [parametres] = useSearchParams();
  const naviguer = useNavigate();
  return (
    <Cadre>
      <h1>Nouveau mot de passe</h1>
      <Formulaire libelle="Enregistrer" envoyer={async ({ password }) => {
        await api("POST", "mot-de-passe/reinitialisation", { password, email: parametres.get("email"), token: parametres.get("token") });
        dire("Mot de passe modifié. Vous pouvez vous connecter.");
        void naviguer("/", { replace: true });
      }}>
        <Champ libelle="Mot de passe" nom="password" type="password" requis min={10} aide="10 caractères au minimum." autoComplete="new-password" />
      </Formulaire>
      <p className="alternatives"><Link to="/">Retour à la connexion</Link></p>
    </Cadre>
  );
}
