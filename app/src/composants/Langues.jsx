import { useEffect, useState } from 'react'
import { useSeance } from '../App.jsx'
import { api } from '../outils.js'
import { Icone } from './Icone.jsx'

export const NOMS_LANGUES = { fre: 'Français', eng: 'Anglais', spa: 'Espagnol', ger: 'Allemand', ita: 'Italien', por: 'Portugais', dut: 'Néerlandais', ara: 'Arabe', jpn: 'Japonais', kor: 'Coréen' }

/** Toujours visibles ; les autres se déplient. */
const COURANTES = ['fre', 'eng', 'spa', 'ger']

/** Les langues courantes et celles choisies d'abord ; les autres se déplient. */
function Choix({ titre, choisies, basculer, toutes }) {
  const [ouvert, setOuvert] = useState(false)
  return (
    <fieldset>
      <legend>{titre}</legend>
      <div className="choix">
        {toutes && (
          <button type="button" className="pastille" aria-pressed={choisies.length === 0} onClick={toutes}>
            Toutes
          </button>
        )}
        {Object.entries(NOMS_LANGUES).filter(([code]) => ouvert || COURANTES.includes(code) || choisies.includes(code)).map(([code, nom]) => (
          <button key={code} type="button" className="pastille" aria-pressed={choisies.includes(code)} onClick={() => basculer(code)}>
            {nom}
          </button>
        ))}
        <button type="button" className="pastille choix-plus" aria-expanded={ouvert} onClick={() => setOuvert(!ouvert)}>
          <Icone nom={ouvert ? 'effacer' : 'plus'} taille={14} />
          {ouvert ? 'Réduire' : 'Autre langue'}
        </button>
      </div>
    </fieldset>
  )
}

/** Quels sous-titres ajouter et quelles pistes garder, pour les films et épisodes qui arrivent. */
export function Langues() {
  const { agir } = useSeance()
  const [l, setL] = useState(null)
  useEffect(() => {
    api('GET', 'reglages/langues').then(setL, () => setL(false))
  }, [])
  if (l === false) return <p className="texte-second">Réglage indisponible.</p>
  if (!l) return <p className="texte-second">Chargement…</p>
  // Affiché tout de suite : deux clics rapprochés partent bien l'un de l'autre.
  const changer = (nouveau) => {
    setL(nouveau)
    return agir(
      () =>
        api('PUT', 'reglages/langues', nouveau).catch((e) => {
          setL(l)
          throw e
        }),
      'Langues enregistrées.'
    )
  }
  const bascule = (liste, code) => (liste.includes(code) ? liste.filter((c) => c !== code) : [...liste, code])
  return (
    <div className="langues">
      <Choix
        titre="Sous-titres à ajouter"
        choisies={l.sousTitres}
        // Au moins une : Séance est là pour sous-titrer.
        basculer={(code) => (l.sousTitres.join() === code ? null : changer({ ...l, sousTitres: bascule(l.sousTitres, code) }))}
      />
      <Choix titre="Pistes audio à garder" choisies={l.audio} toutes={() => changer({ ...l, audio: [] })} basculer={(code) => changer({ ...l, audio: bascule(l.audio, code) })} />
      {l.audio.length > 0 && (
        <label className="interrupteur">
          <input type="checkbox" role="switch" checked={l.originale} onChange={(e) => changer({ ...l, originale: e.target.checked })} />
          <span>
            Garder aussi la version originale
            <small>Un film japonais garde son audio japonais</small>
          </span>
        </label>
      )}
      <label className="interrupteur">
        <input type="checkbox" role="switch" checked={l.retirer} onChange={(e) => changer({ ...l, retirer: e.target.checked })} />
        <span>
          Retirer les autres sous-titres
          <small>Ne garder que ceux des langues cochées</small>
        </span>
      </label>
      <p className="texte-second">Pour les prochains films et épisodes. Pour un film déjà là : le bouton sur sa fiche.</p>
    </div>
  )
}
