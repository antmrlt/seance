import { Icone } from './Icone.jsx'

/**
 * Par où ça passe, en trois étapes reliées. points : { icone, nom, detail, ton } ; ton : 'sur', 'mal', 'eteint' ou rien.
 * traits : l'état de chaque lien, 'actif' (des données passent), 'coupe', 'eteint' ou rien.
 */
export function Chemin({ points, traits }) {
  return (
    <ol className="chemin">
      {points.map(({ icone, nom, detail, ton = '' }, i) => (
        <li key={i} className={ton}>
          {i > 0 && (
            <span className={`chemin-trait ${traits[i - 1] ?? ''}`} aria-hidden="true">
              {traits[i - 1] === 'coupe' && <Icone nom="effacer" taille={16} />}
            </span>
          )}
          <span className="chemin-icone">
            <Icone nom={icone} taille={28} />
          </span>
          <strong>{nom}</strong>
          <span className="chemin-detail">{detail}</span>
        </li>
      ))}
    </ol>
  )
}

/** Une partie de la page : son titre et son action, le chemin, puis la suite. */
export function Partie({ titre, texte, souci, action, children }) {
  return (
    <section className="partie">
      <header>
        <div>
          <h3>{titre}</h3>
          <p className={souci ? 'souci' : 'texte-second'}>{texte}</p>
        </div>
        {action}
      </header>
      {children}
    </section>
  )
}

/** La place du chemin pendant qu'on lit son état. */
export const CheminFantome = () => <div className="chemin chemin-fantome ligne-fantome" role="status" aria-label="Chargement" />
