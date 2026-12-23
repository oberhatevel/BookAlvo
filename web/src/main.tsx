import { StrictMode, useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { api, ErreurApi, type Profil } from "./api.ts";
import { Messages } from "./composants.tsx";
import { Acces, Reinitialisation } from "./ecrans/Acces.tsx";
import { Bibliotheque } from "./ecrans/Bibliotheque.tsx";
import { Compte } from "./ecrans/Compte.tsx";
import { EcranLivre } from "./ecrans/EcranLivre.tsx";
import "../../charte/bookalvo.css";
import "./styles.css";

function Application() {
  const [profil, setProfil] = useState<Profil | null>();
  const [erreur, setErreur] = useState("");
  const actualiser = useCallback(
    () =>
      api<Profil>("GET", "moi").then(setProfil, (e: ErreurApi) => {
        if (e.statut === 401) setProfil(null);
        else setErreur(e.message);
      }),
    [],
  );
  useEffect(() => void actualiser(), [actualiser]);

  if (profil === undefined) return <p className="attente">{erreur || "Ouverture…"}</p>;
  return (
    <Routes>
      <Route path="/reinitialisation" element={<Reinitialisation />} />
      {profil ? (
        <>
          <Route path="/" element={<Bibliotheque profil={profil} />} />
          <Route path="/compte" element={<Compte profil={profil} actualiser={actualiser} quitter={() => setProfil(null)} />} />
          <Route path="/livre/:id/:onglet?/:chapitreId?" element={<EcranLivre />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </>
      ) : (
        <Route path="*" element={<Acces entrer={setProfil} />} />
      )}
    </Routes>
  );
}

createRoot(document.getElementById("racine")!).render(
  <StrictMode>
    <BrowserRouter basename="/app">
      <Application />
      <Messages />
    </BrowserRouter>
  </StrictMode>,
);
