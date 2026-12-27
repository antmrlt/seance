import { useEffect, useState } from 'react'
import { CODE } from '../langue.js'
import { api, teinte } from '../outils.js'
import { Halo } from './Affiche.jsx'
import { Avis } from './Avis.jsx'
import { Defilement } from './Defilement.jsx'
import { Dialogue } from './Dialogue.jsx'
import { Icone } from './Icone.jsx'

const AUCUN = { fond: '', resume: '', realisation: [], distribution: [], bandeAnnonce: '' }
const ATTENTE = { ...AUCUN, attente: true }
/** Les acteurs montrés d'abord : une rangée sur un grand écran. */
const PREMIERS = 8

/** Image, distribution et bande-annonce : elles arrivent juste après la fiche. */
function useDetails(film) {
  const chemin = film.type === 'serie' ? film.tvdbId && `details/series/${film.tvdbId}` : film.tmdbId && `details/films/${film.tmdbId}`
  const [recu, setRecu] = useState(null)
  useEffect(() => {
    if (!chemin) return
    let fini = false
    const recevoir = (d) => !fini && setRecu({ chemin, ...d })
    api('GET', `${chemin}?langue=${CODE}`).then(recevoir, () => recevoir(AUCUN))
    return () => {
      fini = true
    }
  }, [chemin])
  return !chemin ? AUCUN : recu?.chemin === chemin ? recu : ATTENTE
}

function Photo({ personne }) {
  const [rate, setRate] = useState(false)
  if (personne.photo && !rate) return <img src={personne.photo} alt="" loading="lazy" decoding="async" onError={() => setRate(true)} />
  const t = teinte(personne.nom)
  return (
    <span className="acteur-vide" style={{ background: t.fond, color: t.encre }} aria-hidden="true">
      {personne.nom.split(/\s+/).map((m) => m[0]).slice(0, 2).join('')}
    </span>
  )
}

function Distribution({ personnes }) {
  const [tous, setTous] = useState(false)
  if (!personnes.length) return null
  return (
    <section className="film-section" aria-labelledby="film-distribution">
      <div className="film-section-tete">
        <h3 id="film-distribution">Distribution</h3>
        {personnes.length > PREMIERS && (
          <button type="button" className="pastille" aria-expanded={tous} onClick={() => setTous(!tous)}>
            {tous ? 'Réduire' : 'Tout voir'}
          </button>
        )}
      </div>
      <ul className="acteurs">
        {personnes.slice(0, tous ? undefined : PREMIERS).map((p, i) => (
          <li key={i}>
            <Photo personne={p} />
            <strong>{p.nom}</strong>
            <span>{p.role}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** « Dune : Deuxième partie » : le sous-titre passe à la ligne, plus petit. */
function Titre({ titre }) {
  const [debut, ...suite] = titre.split(/\s+:\s+/)
  return (
    <h2 className={`film-titre ${debut.length > 24 ? 'long' : ''}`}>
      {debut}
      {suite.length > 0 && <span className="invisible"> : </span>}
      {suite.length > 0 && <span className="film-titre-suite">{suite.join(' : ')}</span>}
    </h2>
  )
}

/**
 * La fiche d'un film ou d'une série en pleine page : son image en grand, puis ce que la fiche y ajoute
 * (versions, saisons), puis la distribution. `fin` : la dernière action d'un titre déjà là, à la place de la bande-annonce.
 */
export function GrandEcran({ film, fermer, infos, actions, fin, children }) {
  const d = useDetails(film)
  const [charge, setCharge] = useState('')
  return (
    <div className="film">
      <div className={`film-tete ${d.attente || d.fond ? '' : 'sans-image'}`}>
        <div className="film-image" aria-hidden="true">
          <Halo film={film} classe="halo-film" />
          {d.fond && <img className={`film-fond ${charge === d.fond ? 'la' : ''}`} src={d.fond} alt="" onLoad={() => setCharge(d.fond)} />}
        </div>
        <button type="button" className="film-retour" onClick={fermer}>
          <Icone nom="gauche" />
          Retour
        </button>
        <div className="film-bas">
          <div className="film-texte">
            <Titre titre={film.titre} />
            <p className="film-infos">
              {infos}
              {d.realisation.length > 0 && <span>Un film de {d.realisation.join(', ')}</span>}
            </p>
            <p className="film-resume">{d.resume || film.resume || 'Pas de résumé.'}</p>
            <div className="boutons">
              {actions}
              {fin ??
                (d.bandeAnnonce && (
                  <a className="bouton discret" href={d.bandeAnnonce} target="_blank" rel="noreferrer">
                    <Icone nom="lecture" taille={16} />
                    Bande-annonce
                  </a>
                ))}
            </div>
          </div>
          <Avis film={film} />
        </div>
      </div>
      {children}
      <Distribution personnes={d.distribution} />
      <Defilement />
    </div>
  )
}

/** La fenêtre qui occupe toute la page. Le contenu se démonte à la fermeture. */
export function FenetreFilm({ film, ouvert, fermer, children }) {
  return (
    <Dialogue ouvert={ouvert} fermer={fermer} titre={film?.titre ?? ''} classe="dialogue-film" sansTitre>
      {children}
    </Dialogue>
  )
}
