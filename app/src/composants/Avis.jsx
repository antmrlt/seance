import { useEffect, useState } from 'react'
import { api, surCinq } from '../outils.js'
import { noteDe } from '../suggestions.js'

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

  const attente = Boolean(chemin) && recu?.chemin !== chemin
  const allocine = attente ? null : recu?.allocine
  const spectateurs = allocine?.spectateurs ?? film.allocine?.[0]
  // Sans les spectateurs d'AlloCiné : la presse, ou la note des listes, avec son origine.
  const autre = noteDe(film)
  const [note, origine] = spectateurs ? [spectateurs, 'spectateurs AlloCiné'] : attente ? [] : allocine?.presse ? [allocine.presse, 'presse AlloCiné'] : autre ? [autre.note, autre.origine === 'TMDB' ? 'TMDB' : 'note des spectateurs TV'] : []
  const texte = note && (
    <>
      <strong>{surCinq(note)}</strong>
      <span className="avis-detail">
        <span>sur 5, {origine}</span>
        {spectateurs && allocine?.presse ? <span className="avis-presse">Presse {surCinq(allocine.presse)}</span> : null}
      </span>
    </>
  )
  const lettre = film.type !== 'serie' && film.tmdbId
  if (!attente && !texte && !lettre) return null
  return (
    <div className="avis">
      {texte ? (
        allocine ? (
          <a className="avis-note" href={allocine.lien} target="_blank" rel="noreferrer">{texte}</a>
        ) : (
          <span className="avis-note">{texte}</span>
        )
      ) : (
        attente && <span className="texte-tertiaire">Notes AlloCiné…</span>
      )}
      {lettre && (
        <a className="avis-lien" href={`https://letterboxd.com/tmdb/${film.tmdbId}/`} target="_blank" rel="noreferrer">
          Voir sur Letterboxd
        </a>
      )}
    </div>
  )
}
