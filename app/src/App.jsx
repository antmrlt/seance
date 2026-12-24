import { flushSync } from 'react-dom'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Alertes } from './composants/Alertes.jsx'
import { Barre } from './composants/Barre.jsx'
import { Connexion } from './composants/Connexion.jsx'
import { Confirmation } from './composants/Dialogue.jsx'
import { Fiche } from './composants/Fiche.jsx'
import { FicheSerie } from './composants/FicheSerie.jsx'
import { Message } from './composants/Message.jsx'
import { memoriserPrets } from './modele.js'
import { api } from './outils.js'
import { Arrivees } from './pages/Arrivees.jsx'
import { Bibliotheque } from './pages/Bibliotheque.jsx'
import { Decouvrir } from './pages/Decouvrir.jsx'
import { Services } from './pages/Services.jsx'
import { Sources } from './pages/Sources.jsx'

const Contexte = createContext(null)
export const useSeance = () => useContext(Contexte)

const PAGES = { '#/decouvrir': 'decouvrir', '#/arrivees': 'arrivees', '#/sources': 'sources', '#/services': 'services' }
const pageDe = (hash) => PAGES[hash] ?? 'bibliotheque'

/** L'état de Séance, relu toutes les 2 secondes tant que la fenêtre est visible. */
function useEtat() {
  const [etat, setEtat] = useState(null)
  const [panne, setPanne] = useState('')
  const [aConnecter, setAConnecter] = useState(false)
  const suite = useRef(0)
  const actualiser = useCallback(async () => {
    const n = ++suite.current
    try {
      const e = await api('GET', 'etat')
      if (n !== suite.current) return
      setEtat(e)
      setPanne('')
      setAConnecter(false)
    } catch (e) {
      if (n !== suite.current) return
      // 401 : le téléphone n'a pas encore saisi le code (ou le code a changé).
      if (e.statut === 401) setAConnecter(true)
      else setPanne(e.message)
    }
  }, [])
  useEffect(() => {
    void actualiser()
    const minuteur = setInterval(() => !document.hidden && void actualiser(), 2000)
    const visible = () => !document.hidden && void actualiser()
    document.addEventListener('visibilitychange', visible)
    return () => {
      clearInterval(minuteur)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [actualiser])
  return { etat, panne, aConnecter, actualiser }
}

export function App() {
  const { etat, panne, aConnecter, actualiser } = useEtat()
  const [page, setPage] = useState(() => pageDe(location.hash))
  const [message, setMessage] = useState(null)
  const [demande, setDemande] = useState(null)
  const [fiche, setFiche] = useState({ id: 0, type: 'film' })

  useEffect(() => {
    // Changement d'écran en fondu (View Transitions) ; sans, le changement est direct.
    const changer = () => {
      const aller = () => {
        // Une fiche ouverte appartient à la page qu'on quitte (Précédent, lien d'une alerte…).
        flushSync(() => {
          setPage(pageDe(location.hash))
          setFiche({ id: 0, type: 'film' })
        })
        scrollTo(0, 0)
      }
      if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(aller)
      else aller()
    }
    addEventListener('hashchange', changer)
    return () => removeEventListener('hashchange', changer)
  }, [])

  const dire = useCallback((texte, erreur = false) => setMessage({ texte, erreur, n: Date.now() }), [])
  const confirmer = useCallback((titre, texte, bouton) => new Promise((ok) => setDemande({ titre, texte, bouton, ok })), [])

  /** Lance une action : erreur affichée, état relu ensuite. Renvoie false si l'action a échoué ou a été abandonnée. */
  const agir = useCallback(
    async (faire, reussite) => {
      try {
        const r = await faire()
        if (r === false) return false
        if (reussite) dire(reussite)
        void actualiser()
        return r ?? true
      } catch (e) {
        dire(e.message, true)
        return false
      }
    },
    [actualiser, dire]
  )

  const estArrive = useMemo(() => (etat?.films ? memoriserPrets(etat.films) : () => false), [etat?.films])
  const parFilm = useMemo(() => new Map((etat?.telechargements ?? []).filter((t) => t.type !== 'serie').map((t) => [t.filmId, t])), [etat?.telechargements])
  const parSerie = useMemo(() => new Map((etat?.telechargements ?? []).filter((t) => t.type === 'serie').map((t) => [t.serieId, t])), [etat?.telechargements])
  /** Le téléchargement en cours d'un film ou d'une série. */
  const telechargementDe = useCallback((f) => (f.type === 'serie' ? parSerie.get(f.id) : parFilm.get(f.id)), [parFilm, parSerie])
  const ouvrirFiche = useCallback((id, type = 'film') => setFiche({ id, type }), [])

  const valeur = { etat, actualiser, dire, confirmer, agir, ouvrirFiche, estArrive, parFilm, telechargementDe }

  if (aConnecter) return <Connexion connecte={actualiser} />

  return (
    <Contexte.Provider value={valeur}>
      <Barre page={page} />
      <Alertes panne={panne} page={page} />
      <main className="page" id="contenu">
        {page === 'bibliotheque' && <Bibliotheque />}
        {page === 'decouvrir' && <Decouvrir />}
        {page === 'arrivees' && <Arrivees />}
        {page === 'sources' && <Sources />}
        {page === 'services' && <Services />}
      </main>
      <Fiche id={fiche.type === 'film' ? fiche.id : 0} fermer={() => setFiche({ id: 0, type: 'film' })} />
      <FicheSerie id={fiche.type === 'serie' ? fiche.id : 0} fermer={() => setFiche({ id: 0, type: 'serie' })} />
      <Confirmation demande={demande} fermer={() => setDemande(null)} />
      <Message message={message} />
    </Contexte.Provider>
  )
}
