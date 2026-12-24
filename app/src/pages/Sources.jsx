import { useCallback, useEffect, useState } from 'react'
import { useSeance } from '../App.jsx'
import { Dialogue } from '../composants/Dialogue.jsx'
import { Icone } from '../composants/Icone.jsx'
import { api, entier } from '../outils.js'

const ACCES = { public: 'Accès libre', private: 'Compte nécessaire', semiPrivate: 'Inscription nécessaire' }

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
        <p className={s.enPanneJusqua ? 'souci' : 'texte-second'}>{s.enPanneJusqua ? 'En panne, nouvel essai automatique plus tard' : (ACCES[s.acces] ?? s.acces)}</p>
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

function Catalogue({ choisir }) {
  const [tout, setTout] = useState(null)
  const [erreur, setErreur] = useState('')
  const [q, setQ] = useState('')
  useEffect(() => {
    api('GET', 'sources/catalogue').then(setTout, (e) => setErreur(e.message))
  }, [])
  const t = q.trim().toLowerCase()
  const r = tout && t ? tout.filter((s) => s.nom.toLowerCase().includes(t)).slice(0, 40) : []
  return (
    <>
      <label className="champ">
        <span className="invisible">Chercher un site</span>
        <input type="search" placeholder="Nom du site" autoComplete="off" autoFocus value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      <div className="catalogue">
        {erreur ? (
          <p className="souci">{erreur}</p>
        ) : !tout ? (
          <p className="texte-second">Chargement du catalogue…</p>
        ) : !t ? (
          <p className="texte-second">Tape le nom d’un site. Prowlarr en connaît {entier(tout.length)}.</p>
        ) : !r.length ? (
          <p className="texte-second">Prowlarr ne connaît pas ce site.</p>
        ) : (
          r.map((s) => (
            <button key={s.n} type="button" onClick={() => choisir(s)}>
              <strong>{s.nom}</strong>
              <span>{[ACCES[s.acces] ?? s.acces, s.langue, s.description].filter(Boolean).join(' · ')}</span>
            </button>
          ))
        )}
      </div>
    </>
  )
}

function Formulaire({ modele, retour, fini }) {
  const { agir, dire } = useSeance()
  const [s, setS] = useState(null)
  const [valeurs, setValeurs] = useState({})
  const [attente, setAttente] = useState(false)
  useEffect(() => {
    api('GET', `sources/catalogue/${modele.n}`).then(
      (x) => {
        setS(x)
        setValeurs(Object.fromEntries(x.champs.filter((c) => c.type !== 'info').map((c) => [c.nom, c.type === 'checkbox' ? c.valeur === true : c.options.length ? Math.max(0, c.options.findIndex((o) => o.valeur === c.valeur)) : (c.valeur ?? '')])))
      },
      (e) => {
        dire(e.message, true)
        retour()
      }
    )
  }, [modele, dire, retour])
  if (!s) return <p className="texte-second">Chargement…</p>
  const changer = (nom, v) => setValeurs((x) => ({ ...x, [nom]: v }))
  const envoyer = async (e) => {
    e.preventDefault()
    setAttente(true)
    const envoi = Object.fromEntries(
      s.champs
        .filter((c) => c.type !== 'info')
        .map((c) => {
          const v = valeurs[c.nom]
          if (c.options.length) return [c.nom, c.options[v]?.valeur]
          if (c.type === 'number') return [c.nom, v === '' ? null : Number(v)]
          return [c.nom, v]
        })
    )
    const ok = await agir(() => api('POST', 'sources', { n: modele.n, valeurs: envoi }), `${s.nom} est ajoutée.`)
    setAttente(false)
    if (ok) fini()
  }
  return (
    <form onSubmit={envoyer}>
      <p className="texte-second">{[ACCES[s.acces], s.description].filter(Boolean).join('. ')}</p>
      {s.champs.map((c) => {
        const aide = c.aide && <small>{c.aide}</small>
        if (c.type === 'info') return <p key={c.nom} className="texte-second champ">{c.libelle} : {c.aide}</p>
        if (c.type === 'checkbox')
          return (
            <label key={c.nom} className="champ case">
              <input type="checkbox" checked={valeurs[c.nom]} onChange={(e) => changer(c.nom, e.target.checked)} />
              <span>{c.libelle}</span>
              {aide}
            </label>
          )
        if (c.options.length)
          return (
            <label key={c.nom} className="champ">
              {c.libelle}
              <select value={valeurs[c.nom]} onChange={(e) => changer(c.nom, Number(e.target.value))}>
                {c.options.map((o, i) => (
                  <option key={i} value={i}>
                    {o.nom}
                  </option>
                ))}
              </select>
              {aide}
            </label>
          )
        return (
          <label key={c.nom} className="champ">
            {c.libelle}
            <input type={c.type === 'password' ? 'password' : c.type === 'number' ? 'number' : 'text'} step="any" autoComplete="off" value={valeurs[c.nom] ?? ''} onChange={(e) => changer(c.nom, e.target.value)} />
            {aide}
          </label>
        )
      })}
      <div className="boutons">
        <button type="submit" className="bouton ambre" disabled={attente}>
          {attente ? 'Test en cours…' : 'Tester et ajouter'}
        </button>
        <button type="button" className="bouton discret" onClick={retour}>
          Retour
        </button>
      </div>
    </form>
  )
}

export function Sources() {
  const { actualiser } = useSeance()
  const [liste, setListe] = useState(null)
  const [erreur, setErreur] = useState('')
  const [ajout, setAjout] = useState(false)
  const [modele, setModele] = useState(null)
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
  const fermer = useCallback(() => {
    setAjout(false)
    setModele(null)
  }, [])
  const retour = useCallback(() => setModele(null), [])
  return (
    <div className="ecran">
      <div className="ecran-tete">
        <h1>Sources</h1>
        <button type="button" className="bouton ambre" onClick={() => setAjout(true)}>
          <Icone nom="plus" taille={16} />
          Ajouter une source
        </button>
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
      <Dialogue ouvert={ajout} fermer={fermer} titre={modele ? modele.nom : 'Ajouter une source'}>
        {modele ? (
          <Formulaire
            modele={modele}
            retour={retour}
            fini={() => {
              fermer()
              relire()
              void actualiser()
            }}
          />
        ) : (
          <Catalogue choisir={setModele} />
        )}
      </Dialogue>
    </div>
  )
}
