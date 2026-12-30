import { useEffect, useRef, useState } from 'react'
import { useSeance } from '../App.jsx'
import { accord, api } from '../outils.js'
import { Roue } from './Bouton.jsx'

const lireFichier = (f) =>
  new Promise((ok, non) => {
    const r = new FileReader()
    r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1))
    r.onerror = () => non(new Error('Ce fichier ne peut pas être lu.'))
    r.readAsDataURL(f)
  })

/** La liste Letterboxd de ce compte : importée d'un fichier, ou suivie par pseudo. Découvrir la montre en premier. */
export function TaListe() {
  const { agir, confirmer } = useSeance()
  const [liste, setListe] = useState(null)
  const [pseudo, setPseudo] = useState('')
  /** Ce qui part : « fichier » ou « pseudo ». Lire une longue liste sur Letterboxd prend quelques secondes. */
  const [envoi, setEnvoi] = useState('')
  const choix = useRef(null)
  const enCours = liste?.enCours > 0

  useEffect(() => {
    let fini = false
    // Tant que Radarr reconnaît les titres, le compte avance.
    if (liste !== null && !enCours) return
    const minuteur = setTimeout(
      () =>
        api('GET', 'decouverte/liste').then(
          (l) => {
            if (fini) return
            setListe(l)
            setPseudo((p) => p || l.pseudo)
          },
          () => !fini && setListe((l) => l || false)
        ),
      liste === null ? 0 : 3000
    )
    return () => {
      fini = true
      clearTimeout(minuteur)
    }
  }, [liste, enCours])

  const envoyer = async (genre, corps, message) => {
    setEnvoi(genre)
    try {
      await agir(async () => {
        setListe(await api('PUT', 'decouverte/liste', await corps()))
      }, message)
    } finally {
      setEnvoi('')
    }
  }
  const prendreFichier = (e) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (f) void envoyer('fichier', async () => ({ fichier: await lireFichier(f) }), 'Liste importée. Radarr reconnaît les films.')
  }
  const vider = () =>
    agir(async () => {
      if (!(await confirmer('Vider ta liste ?', 'Elle disparaît de Découvrir. Tes films ne sont pas touchés.', 'Vider'))) return false
      setListe(await api('DELETE', 'decouverte/liste'))
      setPseudo('')
    }, 'Liste vidée.')

  if (liste === false) return <p className="texte-second">Radarr ne répond pas.</p>
  if (!liste) return <p className="texte-second">Chargement…</p>
  return (
    <div className="ta-liste">
      {liste.total > 0 && (
        <div>
          <p className="texte-fort">{accord(liste.total, 'film', 'films')}</p>
          <p className="texte-second">
            {enCours
              ? `Reconnaissance par Radarr : encore ${liste.enCours}`
              : [accord(liste.reconnus, 'reconnu', 'reconnus'), liste.introuvables.length > 0 && accord(liste.introuvables.length, 'introuvable', 'introuvables'), liste.deja > 0 && `${liste.deja} déjà dans ta bibliothèque`].filter(Boolean).join(' · ')}
          </p>
          {liste.pseudo && <p className="texte-tertiaire">{`Relue toutes les 12 heures sur letterboxd.com/${liste.pseudo}`}</p>}
        </div>
      )}
      <form
        className="ta-liste-pseudo"
        onSubmit={(e) => {
          e.preventDefault()
          if (pseudo.trim()) void envoyer('pseudo', async () => ({ pseudo }), 'Liste reprise de Letterboxd. Radarr reconnaît les films.')
        }}
      >
        <label>
          <span className="texte-second">Pseudo Letterboxd</span>
          <input value={pseudo} onChange={(e) => setPseudo(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={40} />
        </label>
        <button type="submit" className="bouton discret" disabled={!pseudo.trim() || Boolean(envoi)} aria-busy={envoi === 'pseudo'}>
          {envoi === 'pseudo' && <Roue />}
          Suivre
        </button>
      </form>
      <p className="texte-tertiaire">La liste doit être publique. Sinon, sur Letterboxd : Settings, Data, Export your data, puis importe le fichier reçu (.zip) ou watchlist.csv.</p>
      <div className="boutons-ligne">
        <button type="button" className="bouton discret" disabled={Boolean(envoi)} aria-busy={envoi === 'fichier'} onClick={() => choix.current.click()}>
          {envoi === 'fichier' && <Roue />}
          Importer un fichier
        </button>
        <input ref={choix} type="file" accept=".csv,.zip" hidden onChange={prendreFichier} />
        {liste.total > 0 && (
          <button type="button" className="bouton discret danger" onClick={vider}>
            Vider la liste
          </button>
        )}
      </div>
      {liste.introuvables.length > 0 && (
        <details className="ta-liste-introuvables">
          <summary>{`Films que Radarr n’a pas reconnus (${liste.introuvables.length})`}</summary>
          <ul>
            {liste.introuvables.map((t) => (
              <li key={`${t.titre}|${t.annee}`}>{t.annee ? `${t.titre} (${t.annee})` : t.titre}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}
