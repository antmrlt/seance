import { useState } from 'react'
import { teinte } from '../outils.js'

/** L'affiche du film, ou à défaut son titre composé sur une teinte qui lui est propre. */
export function Affiche({ film, classe = '' }) {
  const [rate, setRate] = useState(false)
  if (film.affiche && !rate) return <img className={`affiche ${classe}`} src={film.affiche} alt="" loading="lazy" decoding="async" onError={() => setRate(true)} />
  const t = teinte(film.titre)
  return (
    <span className={`affiche affiche-vide ${classe}`} style={{ background: t.fond, color: t.encre }} aria-hidden="true">
      {film.annee > 0 && <span className="affiche-annee">{film.annee}</span>}
      <span className="affiche-titre">{film.titre}</span>
    </span>
  )
}

/** La lumière d'écran : l'affiche floutée qui déborde derrière, aux couleurs du film. */
export function Halo({ film, classe = '' }) {
  if (film.affiche) return <img className={`halo ${classe}`} src={film.affiche} alt="" aria-hidden="true" />
  return <span className={`halo ${classe}`} style={{ background: teinte(film.titre).fond }} aria-hidden="true" />
}
