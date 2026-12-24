import { useSeance } from '../App.jsx'
import { categorie, texteEtat } from '../modele.js'
import { api, chemin, ligneInfos } from '../outils.js'
import { Affiche, Halo } from './Affiche.jsx'
import { Icone } from './Icone.jsx'

/** L'action la plus utile pour un film, montrée au survol. */
export function ActionPrincipale({ film, telechargement, petit = true }) {
  const { agir } = useSeance()
  const classe = `bouton ${petit ? 'petit' : ''}`
  if (film.etat === 'pret' || (film.type === 'serie' && film.fichiers > 0 && film.etat !== 'telechargement'))
    return (
      <button type="button" className={`${classe} ambre`} onClick={() => agir(() => api('POST', `${chemin(film)}/${film.id}/ouvrir`))}>
        <Icone nom="dossier" taille={16} />
        Ouvrir le dossier
      </button>
    )
  if (telechargement?.hash && telechargement.etape === 'telechargement')
    return (
      <button type="button" className={`${classe} discret`} onClick={() => agir(() => api('POST', `telechargements/${telechargement.hash}/${telechargement.enPause ? 'reprendre' : 'pause'}`))}>
        <Icone nom={telechargement.enPause ? 'lecture' : 'pause'} taille={16} />
        {telechargement.enPause ? 'Reprendre' : 'Mettre en pause'}
      </button>
    )
  if (film.etat === 'introuvable' || film.etat === 'arrete')
    return (
      <button type="button" className={`${classe} discret`} onClick={() => agir(() => api('POST', `${chemin(film)}/${film.id}/chercher`, {}), 'Recherche relancée.')}>
        <Icone nom="relancer" taille={16} />
        {film.etat === 'arrete' ? 'Relancer' : 'Relancer la recherche'}
      </button>
    )
  return null
}

/**
 * Une affiche de la bibliothèque. Au repos : titre et état. Au survol (ou au focus) elle grandit
 * et un panneau superposé montre les infos et l'action, sans décaler la page.
 */
export function Carte({ film }) {
  const { ouvrirFiche, estArrive, telechargementDe } = useSeance()
  const t = telechargementDe(film)
  const cat = categorie(film, t)
  const serie = film.type === 'serie'
  const arrive = !serie && film.etat === 'pret' && estArrive(film.id)
  return (
    <article className={`carte ${cat} ${arrive ? 'arrive' : ''}`}>
      <div className="carte-cadre">
        <button type="button" className="carte-affiche" onClick={() => ouvrirFiche(film.id, serie ? 'serie' : 'film')} aria-label={`${film.titre}${serie ? ', série' : ''}, ${texteEtat(film, t)}. Ouvrir la fiche`}>
          {serie && <span className="type-serie" aria-hidden="true">Série</span>}
          {cat === 'pret' && <Halo film={film} classe="halo-carte" />}
          <Affiche film={film} />
          {t && t.etape === 'telechargement' && (
            <span className="carte-progression" aria-hidden="true">
              <span style={{ width: `${t.progression * 100}%` }} />
            </span>
          )}
        </button>
        <div className="carte-panneau">
          <p className="carte-infos">{ligneInfos(film) || '\u00a0'}</p>
          <ActionPrincipale film={film} telechargement={t} />
        </div>
      </div>
      <div className="carte-texte">
        <h3>{film.titre}</h3>
        <p className={`etat ${cat}`}>{arrive ? 'Arrivé aujourd’hui' : texteEtat(film, t)}</p>
      </div>
    </article>
  )
}
