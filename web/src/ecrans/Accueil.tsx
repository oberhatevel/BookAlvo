import inverse from "../../../charte/inverse.svg";
import { Statut } from "../composants.tsx";

export function PageAccueil({ essayer, connecter }: { essayer: () => void; connecter: () => void }) {
  return (
    <main className="vitrine">
      <header>
        <img src={inverse} alt="BookAlvo" width="165" height="40" />
        <button className="sur-encre" onClick={connecter}>Se connecter</button>
      </header>
      <section>
        <div>
          <h1>Transformez vos documents en livre sourcé</h1>
          <p>Écrivez votre livre et gardez, à côté de chaque affirmation, l'extrait qui la soutient.</p>
          <div className="actions">
            <button onClick={essayer}>Essayer sur un chapitre</button>
            <button className="lien" onClick={essayer}>Écrire un roman</button>
          </div>
        </div>
        <figure>
          <p className="prose">Selon notre enquête, <mark>62 % des entreprises françaises</mark> ont revu leur organisation.</p>
          <figcaption>
            <Statut ton="doute">Partiel / ambigu</Statut>
            <blockquote>« 62 % des 100 répondants ont revu leur organisation. »</blockquote>
            <p>La source décrit les répondants. Limitez la conclusion à cet échantillon.</p>
            <small>Exemple fictif</small>
          </figcaption>
        </figure>
      </section>
    </main>
  );
}
