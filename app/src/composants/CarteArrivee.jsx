import { useSeance } from '../App.jsx'
import { S } from '../langue.js'
import { api } from '../outils.js'
import { Affiche } from './Affiche.jsx'
import { Etapes } from './Etapes.jsx'
import { Icone } from './Icone.jsx'

/** Un film en route : où il en est, en clair, et de quoi le mettre en pause ou l'annuler. */
export function CarteArrivee({ arrivee, detaillee = false }) {
  const { admin, agir, confirmer, ouvrirFiche } = useSeance()
  const { film, telechargement: t, etapes, texte, bloque } = arrivee
  const courante = etapes.find((e) => e.etat === 'encours' || e.etat === 'bloque')
  const serie = film.type === 'serie'
  const nom = serie && t?.episode ? `${film.titre} · ${S(t.episode)}` : film.titre
  const annuler = () =>
    agir(
      async () => {
        const texte = serie
          ? 'Le téléchargement s’arrête et les données déjà reçues sont supprimées. Ces épisodes sont arrêtés : Séance ne les cherche plus. Le reste de la série continue.'
          : 'Le téléchargement s’arrête et les données déjà reçues sont supprimées. Le film reste dans ta liste, arrêté : Séance ne le cherche plus. Tu pourras le relancer ou le retirer.'
        if (!(await confirmer(`Annuler ${nom} ?`, texte, 'Annuler le téléchargement'))) return false
        await api('DELETE', serie ? `series/telechargements/${t.id}` : `telechargements/${t.id}${film.id ? `?film=${film.id}` : ''}`)
      },
      serie ? `${nom} : arrêté.` : `${film.titre} est arrêté.`
    )
  return (
    <article className={`arrivee ${bloque ? 'bloquee' : ''} ${detaillee ? 'detaillee' : ''}`}>
      <button type="button" className="arrivee-affiche" onClick={() => film.id && ouvrirFiche(film)} aria-label={`Ouvrir la fiche de ${film.titre}`} disabled={!film.id}>
        <Affiche film={film} />
      </button>
      <div className="arrivee-corps">
        <div className="arrivee-tete">
          <h3>
            {film.titre} {serie ? t?.episode && <span className="arrivee-episode">{S(t.episode)}</span> : film.annee > 0 && <span className="texte-second">{film.annee}</span>}
          </h3>
          <div className="arrivee-actions">
            {admin && t?.hash && t.etape === 'telechargement' && (
              <button type="button" className="bouton-icone" aria-label={t.enPause ? `Reprendre ${nom}` : `Mettre ${nom} en pause`} onClick={() => agir(() => api('POST', `telechargements/${t.hash}/${t.enPause ? 'reprendre' : 'pause'}`))}>
                <Icone nom={t.enPause ? 'lecture' : 'pause'} />
              </button>
            )}
            {t && (film.gerable ?? admin) && (
              <button type="button" className="bouton-icone danger" aria-label={`Annuler ${nom}`} onClick={annuler}>
                <Icone nom="effacer" />
              </button>
            )}
          </div>
        </div>
        <p className={`arrivee-texte ${bloque ? 'souci' : ''}`}>
          {bloque && <Icone nom="alerte" taille={16} />}
          <span>
            {courante && (
              <strong className={bloque ? '' : 'etape-courante'}>
                {courante.nom}
                {bloque ? ' bloqué' : ''} ·{' '}
              </strong>
            )}
            {texte}
          </span>
        </p>
        <Etapes etapes={etapes} compact={!detaillee} progression={t && t.etape === 'telechargement' ? t.progression : null} />
        {detaillee && t?.version && <p className="arrivee-version">{t.version}</p>}
      </div>
    </article>
  )
}
