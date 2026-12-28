import { flushSync } from 'react-dom'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { cheminDe, ficheDe, lireFiche, pousserFiche, quitterFiche, replacer, useParametre, usePosition } from './adresse.js'
import { Alertes } from './composants/Alertes.jsx'
import { Barre } from './composants/Barre.jsx'
import { ConfirmerIdentite } from './composants/Confirmer.jsx'
import { ChoixSaisons } from './composants/ChoixSaisons.jsx'
import { Roue } from './composants/Bouton.jsx'
import { Connexion } from './composants/Connexion.jsx'
import { Confirmation } from './composants/Dialogue.jsx'
import { Defilement } from './composants/Defilement.jsx'
import { Entree } from './composants/Entree.jsx'
import { Fiche } from './composants/Fiche.jsx'
import { FicheDecouverte } from './composants/FicheDecouverte.jsx'
import { FicheSerie } from './composants/FicheSerie.jsx'
import { Message } from './composants/Message.jsx'
import { useEnregistrement } from './enregistrement.js'
import { memoriserPrets } from './modele.js'
import { api, definirConfirmeur } from './outils.js'
import { usePreferences } from './preferences.jsx'
import { AjoutSource } from './pages/AjoutSource.jsx'
import { Arrivees } from './pages/Arrivees.jsx'
import { Bibliotheque } from './pages/Bibliotheque.jsx'
import { Decouvrir } from './pages/Decouvrir.jsx'
import { Parametres } from './pages/Parametres.jsx'
import { Sources } from './pages/Sources.jsx'

const Contexte = createContext(null)
export const useSeance = () => useContext(Contexte)

const PAGES = { '#/decouvrir': 'decouvrir', '#/arrivees': 'arrivees', '#/sources': 'sources', '#/services': 'parametres', '#/compte': 'parametres' }
const pageDe = (hash) => PAGES[cheminDe(hash)] ?? (/^#\/sources\/ajouter(\/|$)/.test(hash) ? 'ajout-source' : /^#\/parametres(\/|$)/.test(cheminDe(hash)) ? 'parametres' : 'bibliotheque')
/** L'entrée du menu à souligner : l'ajout fait partie des sources. */
const menuDe = (page) => (page === 'ajout-source' ? 'sources' : page)

/** L'état de Séance, relu toutes les 2 secondes tant que la fenêtre est visible. */
function useEtat() {
  const [etat, setEtat] = useState(null)
  const [panne, setPanne] = useState('')
  /** 'compte' : se connecter. 'code' : le code affiché sur le PC, depuis le réseau local. */
  const [aConnecter, setAConnecter] = useState('')
  const attente = useRef(false)
  const suite = useRef(0)
  const actualiser = useCallback(async () => {
    const n = ++suite.current
    try {
      const e = await api('GET', 'etat')
      if (n !== suite.current) return
      setEtat(e)
      setPanne('')
      setAConnecter('')
      attente.current = false
    } catch (e) {
      if (n !== suite.current) return
      // 401 : pas encore connecté, ou plus.
      if (e.statut === 401) {
        setAConnecter(e.mode ?? 'code')
        attente.current = true
      } else setPanne(e.message)
    }
  }, [])
  useEffect(() => {
    void actualiser()
    const minuteur = setInterval(() => !document.hidden && !attente.current && void actualiser(), 2000)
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
  const [identite, setIdentite] = useState(null)
  const [avecCompte, setAvecCompte] = useState(false)
  /** Séance redémarre à notre demande : son silence n'est pas une panne, jusqu'à une minute. */
  const [redemarre, setRedemarre] = useState(false)

  useEffect(() => {
    // Une seule fenêtre pour toutes les demandes en cours.
    let enCours = null
    definirConfirmeur(() => (enCours ??= new Promise((ok) => setIdentite({ ok })).finally(() => (enCours = null))))
    return () => definirConfirmeur(null)
  }, [])
  // Depuis le réseau local avec le code, ou en démonstration, il n'y a pas de compte à régler.
  const connecte = Boolean(etat) && !aConnecter
  useEffect(() => {
    if (connecte) api('GET', 'session').then(() => setAvecCompte(true), () => setAvecCompte(false))
  }, [connecte])

  useEffect(() => {
    // Changement d'écran en fondu (View Transitions) ; sans, le changement est direct.
    let affichee = pageDe(location.hash)
    const changer = () => {
      // Un filtre, une recherche, une fiche ou une source ne changent pas de page : on retrouve seulement sa position.
      const suivante = pageDe(location.hash)
      if (suivante === affichee) return void (history.state?.y !== undefined && replacer())
      affichee = suivante
      const aller = () => {
        flushSync(() => setPage(pageDe(location.hash)))
        replacer()
      }
      if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(aller)
      else aller()
    }
    addEventListener('hashchange', changer)
    return () => removeEventListener('hashchange', changer)
  }, [])

  const dire = useCallback((texte, erreur = false) => setMessage({ texte, erreur, n: Date.now() }), [])
  useEnregistrement(connecte ? etat : null, dire)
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
        if (!e.annule) dire(e.message, true)
        return false
      }
    },
    [actualiser, dire]
  )

  const redemarrer = useCallback(
    async (faire) => {
      setRedemarre(true)
      try {
        await faire?.()
        const limite = Date.now() + 60_000
        let partie = false
        while (Date.now() < limite) {
          await new Promise((ok) => setTimeout(ok, 500))
          const la = await fetch('/icone.svg', { cache: 'no-store', signal: AbortSignal.timeout(5000) }).then(() => true, () => false)
          if (!la) partie = true
          else if (partie) {
            await actualiser()
            dire('Séance a redémarré.')
            return true
          }
        }
        throw new Error('Séance n’a pas redémarré. Relance-la depuis son icône.')
      } finally {
        setRedemarre(false)
      }
    },
    [actualiser, dire]
  )
  // Le nouveau moteur est prêt : Séance va redémarrer d'elle-même.
  const tache = etat?.systeme?.tache
  const moteurPret = Boolean(tache?.redemarre)
  useEffect(() => {
    if (moteurPret) void agir(() => redemarrer())
  }, [moteurPret, agir, redemarrer])

  const estArrive = useMemo(() => (etat?.films ? memoriserPrets(etat.films) : () => false), [etat?.films])
  const parFilm = useMemo(() => new Map((etat?.telechargements ?? []).filter((t) => t.type !== 'serie').map((t) => [t.filmId, t])), [etat?.telechargements])
  const parSerie = useMemo(() => new Map((etat?.telechargements ?? []).filter((t) => t.type === 'serie').map((t) => [t.serieId, t])), [etat?.telechargements])
  /** Le téléchargement en cours d'un film ou d'une série. */
  const telechargementDe = useCallback((f) => (f.type === 'serie' ? parSerie.get(f.id) : parFilm.get(f.id)), [parFilm, parSerie])

  const prefs = usePreferences(connecte)
  usePosition()
  const [ajoutes, setAjoutes] = useState(() => new Set())
  const [saisons, setSaisons] = useState(null)
  const marquer = useCallback((s) => setAjoutes((x) => new Set(x).add(ficheDe(s))), [])
  const estAjoute = useCallback((s) => ajoutes.has(ficheDe(s)), [ajoutes])
  /** Un film part tout de suite ; pour une série, on demande d'abord les saisons. */
  const ajouter = (s, ici = false) => {
    if (s.type === 'serie') return setSaisons({ tvdbId: s.tvdbId, titre: s.titre, saisons: Array.isArray(s.saisons) ? s.saisons : undefined })
    return agir(async () => {
      await api('POST', 'films', { tmdbId: s.tmdbId, profil: prefs.profil, langue: prefs.langue, taille: prefs.leger ? 'leger' : undefined, ici: ici || undefined })
      marquer(s)
    }, ici ? `${s.titre} arrivera ici dès que c’est prêt, puis disparaîtra du serveur.` : prefs.leger ? `${s.titre} ajouté. Séance prendra la version la plus légère.` : `${s.titre} ajouté.`)
  }

  // La fiche ouverte est dans l'adresse. Un titre pas encore ajouté garde sa fiche même une fois ajouté.
  const cleFiche = useParametre('fiche')
  const [nouveau, setNouveau] = useState(null)
  const fiche = useMemo(() => lireFiche(cleFiche), [cleFiche])
  const titreNouveau = fiche && nouveau?.cle === cleFiche ? nouveau.s : null
  const lue = fiche?.type === 'film' ? Boolean(etat?.films) : Boolean(etat)
  // Une série passe d'elle-même à sa fiche complète dès que Sonarr la suit : ses autres épisodes se prennent de là.
  const connu = fiche && (fiche.type === 'serie' || !titreNouveau) ? (fiche.type === 'film' ? etat?.films?.find((f) => f.tmdbId === fiche.numero) : etat?.series?.find((s) => s.tvdbId === fiche.numero)) : null
  const aLire = Boolean(connecte && fiche && lue && !connu && !titreNouveau)
  // Séance s'ouvre (ou se recharge) sur une fiche : un écran d'attente, plutôt que la page du dessous, jusqu'à ce qu'elle soit là.
  const [directe, setDirecte] = useState(() => Boolean(fiche))
  const ouverte = Boolean(connu || titreNouveau)
  const fermee = !fiche
  useEffect(() => {
    if (!directe || !(ouverte || fermee)) return
    const minuteur = setTimeout(() => setDirecte(false), fermee ? 0 : 500)
    return () => clearTimeout(minuteur)
  }, [directe, ouverte, fermee])
  const ouvrirFiche = useCallback((film) => {
    setNouveau(null)
    pousserFiche(ficheDe(film))
  }, [])
  const ouvrirTitre = useCallback((s) => {
    setNouveau({ cle: ficheDe(s), s })
    pousserFiche(ficheDe(s))
  }, [])
  useEffect(() => {
    if (!aLire) return
    let fini = false
    api('GET', `${fiche.type === 'serie' ? 'series' : 'films'}/lookup/${fiche.numero}`).then(
      (s) => !fini && setNouveau({ cle: cleFiche, s }),
      (e) => {
        if (fini) return
        dire(e.message, true)
        quitterFiche()
      }
    )
    return () => {
      fini = true
    }
  }, [aLire, fiche, cleFiche, dire])

  const quitter = useCallback(
    () =>
      agir(async () => {
        await api('POST', 'session/fermer', {})
        // Tout recharger : rien de ce qui était affiché ne reste en mémoire.
        location.replace('./')
      }),
    [agir]
  )

  /** Sans comptes (démonstration), tout est permis. */
  const admin = !etat?.utilisateur || etat.utilisateur.admin
  const valeur = { admin, etat, actualiser, dire, confirmer, agir, prefs, ajouter, estAjoute, ouvrirFiche, ouvrirTitre, estArrive, parFilm, telechargementDe, avecCompte, quitter, redemarre, redemarrer }

  if (aConnecter === 'code') return <Connexion connecte={actualiser} />
  if (aConnecter) return <Entree connecte={actualiser} />

  return (
    <Contexte.Provider value={valeur}>
      <Defilement />
      <Barre page={menuDe(page)} />
      <Alertes panne={panne} page={menuDe(page)} />
      <main className="page" id="contenu">
        {page === 'bibliotheque' && <Bibliotheque />}
        {page === 'decouvrir' && <Decouvrir />}
        {page === 'arrivees' && <Arrivees />}
        {page === 'sources' && (admin ? <Sources /> : <Bibliotheque />)}
        {page === 'ajout-source' && (admin ? <AjoutSource /> : <Bibliotheque />)}
        {page === 'parametres' && <Parametres />}
      </main>
      {directe && fiche && !panne && !(etat && !lue) && (
        <div className="fiche-attente" role="status" aria-label="Chargement">
          <Roue />
        </div>
      )}
      <Fiche id={connu && fiche.type === 'film' ? connu.id : 0} fermer={quitterFiche} />
      <FicheSerie
        id={connu && fiche.type === 'serie' ? connu.id : 0}
        nouvelle={fiche?.type === 'serie' ? titreNouveau : null}
        fermer={quitterFiche}
        ajouter={ajouter}
        ajoute={Boolean(titreNouveau && estAjoute(titreNouveau))}
        marquer={marquer}
        bloque={page === 'decouvrir' && titreNouveau?.sorti === false}
      />
      <FicheDecouverte
        s={fiche?.type === 'film' ? titreNouveau : null}
        fermer={quitterFiche}
        prefs={prefs}
        ajouter={ajouter}
        ajoute={Boolean(titreNouveau && estAjoute(titreNouveau))}
        marquer={marquer}
        bloque={page === 'decouvrir' && titreNouveau?.sorti === false}
      />
      <ChoixSaisons
        cible={saisons}
        prefs={prefs}
        fermer={(ajoute) => {
          if (ajoute) marquer({ type: 'serie', tvdbId: saisons.tvdbId })
          setSaisons(null)
        }}
      />
      <Confirmation demande={demande} fermer={() => setDemande(null)} />
      <ConfirmerIdentite demande={identite} fermer={() => setIdentite(null)} />
      <Message message={message} />
    </Contexte.Provider>
  )
}
