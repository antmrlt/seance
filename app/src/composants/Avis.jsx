import { useEffect, useState } from 'react'
import { api } from '../outils.js'

const surCinq = (n) => n.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

function Site({ nom, lien, notes = [] }) {
  return (
    <a className="avis-site" href={lien} target="_blank" rel="noreferrer">
      <span className="avis-nom">{nom}</span>
      {notes.filter(([, n]) => n).map(([qui, n]) => (
        <span key={qui}>
          {`${qui} `}
          <strong>{surCinq(n)}</strong>
          <span className="avis-echelle"> / 5</span>
        </span>
      ))}
    </a>
  )
}

/** Les notes d'AlloCiné, qui arrivent après la fiche, et pour un film un lien vers Letterboxd, qui ne laisse pas lire les siennes. */
export function Avis({ film }) {
  const chemin = film.type === 'serie' ? film.tvdbId && `avis/series/${film.tvdbId}` : film.tmdbId && `avis/films/${film.tmdbId}`
  const [recu, setRecu] = useState(null)
  useEffect(() => {
    if (!chemin) return
    let fini = false
    const recevoir = (avis) => !fini && setRecu({ chemin, ...avis })
    api('GET', chemin).then(recevoir, () => recevoir({}))
    return () => {
      fini = true
    }
  }, [chemin])

  if (!chemin) return null
  const attente = recu?.chemin !== chemin
  const allocine = attente ? null : recu.allocine
  const unFilm = film.type !== 'serie'
  if (!attente && !allocine && !unFilm) return null
  return (
    <div className="avis">
      {attente && <span className="texte-tertiaire">Notes AlloCiné…</span>}
      {allocine && <Site nom="AlloCiné" lien={allocine.lien} notes={[['presse', allocine.presse], ['spectateurs', allocine.spectateurs]]} />}
      {unFilm && <Site nom="Voir sur Letterboxd" lien={`https://letterboxd.com/tmdb/${film.tmdbId}/`} />}
    </div>
  )
}
