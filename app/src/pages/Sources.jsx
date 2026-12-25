import { useCallback, useEffect, useState } from 'react'
import { useSeance } from '../App.jsx'
import { TEXTE_ACCES } from '../composants/Catalogue.jsx'
import { Icone } from '../composants/Icone.jsx'
import { api } from '../outils.js'

function LigneSource({ s, relire }) {
  const { agir, confirmer, dire } = useSeance()
  const [active, setActive] = useState(s.active)
  const [attente, setAttente] = useState(false)
  const basculer = async () => {
    setAttente(true)
    setActive(!active)
    try {
      await api('PUT', `sources/${s.id}`, { active: !active })
    } catch (e) {
      setActive(active)
      dire(e.message, true)
    }
    setAttente(false)
  }
  return (
    <li className="source">
      <div>
        <h3>{s.nom}</h3>
        <p className={s.enPanneJusqua ? 'souci' : 'texte-second'}>{s.enPanneJusqua ? 'En panne, nouvel essai automatique plus tard' : (TEXTE_ACCES[s.acces] ?? s.acces)}</p>
      </div>
      <div className="source-actions">
        <label className="bascule">
          <input type="checkbox" role="switch" checked={active} disabled={attente} onChange={basculer} />
          <span>{active ? 'Active' : 'Inactive'}</span>
        </label>
        <button type="button" className="bouton discret petit" onClick={() => agir(() => api('POST', `sources/${s.id}/tester`), `${s.nom} répond.`)}>
          Tester
        </button>
        <button
          type="button"
          className="bouton discret petit danger"
          onClick={() =>
            agir(async () => {
              if (!(await confirmer(`Retirer ${s.nom} ?`, 'Les films n’y seront plus cherchés. Tes films et téléchargements ne changent pas.', 'Retirer'))) return false
              await api('DELETE', `sources/${s.id}`)
              relire()
            }, 'Source retirée.')
          }
        >
          Retirer
        </button>
      </div>
    </li>
  )
}

export function Sources() {
  const [liste, setListe] = useState(null)
  const [erreur, setErreur] = useState('')
  const relire = useCallback(() => {
    api('GET', 'sources').then(
      (s) => {
        setListe(s)
        setErreur('')
      },
      (e) => setErreur(e.message)
    )
  }, [])
  useEffect(relire, [relire])
  return (
    <div className="ecran">
      <div className="ecran-tete">
        <h1>Sources</h1>
        <a className="bouton ambre" href="#/sources/ajouter">
          <Icone nom="plus" taille={16} />
          Ajouter une source
        </a>
      </div>
      <p className="texte-second ecran-intro">Les sites où les films sont cherchés. N’ajoute que des sites dont tu as le droit de télécharger le contenu.</p>
      {erreur ? (
        <p className="souci">{erreur}</p>
      ) : !liste ? (
        <p className="texte-second">Chargement…</p>
      ) : !liste.length ? (
        <p className="vide">Aucune source pour l’instant.</p>
      ) : (
        <ul className="sources">
          {liste.map((s) => (
            <LigneSource key={s.id} s={s} relire={relire} />
          ))}
        </ul>
      )}
    </div>
  )
}
