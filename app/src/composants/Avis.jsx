import { useEffect, useState } from 'react'
import { api, surCinq } from '../outils.js'
import { noteDe } from '../suggestions.js'

/** Les notes, sur 5 : spectateurs d'AlloCiné et presse, qui arrivent après la fiche ; à défaut, celle des listes, avec son origine. */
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

  const attente = Boolean(chemin) && recu?.chemin !== chemin
  const allocine = attente ? null : recu?.allocine
  const spectateurs = allocine?.spectateurs ?? film.allocine?.[0]
  const autre = !attente && !spectateurs && !allocine?.presse && noteDe(film)
  const notes = [
    spectateurs && ['Spectateurs AlloCiné', spectateurs],
    allocine?.presse && [spectateurs ? 'Presse' : 'Presse AlloCiné', allocine.presse],
    autre && [autre.origine === 'TMDB' ? 'TMDB' : 'Spectateurs TV', autre.note]
  ].filter(Boolean)
  if (!notes.length) return null
  const liste = (
    <dl>
      {notes.map(([nom, n]) => (
        <div key={nom}>
          <dt>{nom}</dt>
          <dd>
            {surCinq(n)}
            <span className="invisible"> sur 5</span>
          </dd>
        </div>
      ))}
    </dl>
  )
  return allocine ? (
    <a className="avis" href={allocine.lien} target="_blank" rel="noreferrer" title="Voir sur AlloCiné">
      {liste}
    </a>
  ) : (
    <div className="avis">{liste}</div>
  )
}
