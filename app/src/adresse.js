// Où on en est, écrit dans l'adresse : #/decouvrir?genre=horreur&fiche=film-1002. Actualiser ou revenir en arrière y ramène.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'

const abonnes = new Set()
const prevenir = () => abonnes.forEach((f) => f())
const abonner = (f) => {
  abonnes.add(f)
  return () => abonnes.delete(f)
}
addEventListener('popstate', prevenir)
addEventListener('hashchange', prevenir)

export const cheminDe = (hash) => hash.split('?')[0]
const lire = () => new URLSearchParams(location.hash.split('?')[1] ?? '')

/**
 * Change des paramètres ; une valeur vide les retire. pousser : une étape de plus, que « Précédent » annule.
 * marque : ce que l'étape retient en plus.
 */
export function changerAdresse(valeurs, { pousser = false, marque } = {}) {
  const params = lire()
  for (const [nom, v] of Object.entries(valeurs)) {
    if (v) params.set(nom, v)
    else params.delete(nom)
  }
  const chemin = cheminDe(location.hash) || '#/'
  const adresse = params.size ? `${chemin}?${params}` : chemin
  if (adresse === (location.hash || '#/')) return
  if (pousser) {
    retenir()
    history.pushState({ y: scrollY, ...marque }, '', adresse)
  } else history.replaceState(history.state, '', adresse)
  prevenir()
}

/** La page, sans ses paramètres. */
export const useChemin = () => useSyncExternalStore(abonner, () => cheminDe(location.hash))

/** Un paramètre de l'adresse, '' s'il n'y est pas. */
export const useParametre = (nom) => useSyncExternalStore(abonner, () => lire().get(nom) ?? '')

/** Un texte qu'on tape : l'adresse suit après une courte pause. Commencer à chercher compte comme une étape. */
export function useTexte(nom, pousser = false) {
  const dansAdresse = useParametre(nom)
  const [texte, setTexte] = useState(dansAdresse)
  const ecrit = useRef(dansAdresse)
  useEffect(() => {
    if (dansAdresse === ecrit.current) return
    ecrit.current = dansAdresse
    setTexte(dansAdresse)
  }, [dansAdresse])
  useEffect(() => {
    const t = texte.trim()
    if (t === ecrit.current) return
    const minuteur = setTimeout(() => {
      const debut = !ecrit.current
      ecrit.current = t
      changerAdresse({ [nom]: t }, { pousser: pousser && debut })
    }, 250)
    return () => clearTimeout(minuteur)
  }, [nom, texte, pousser])
  return [texte, setTexte]
}

/* ---------- la fiche ouverte ---------- */

export const ficheDe = (s) => (s.type === 'serie' ? `serie-${s.tvdbId}` : `film-${s.tmdbId}`)
export const lireFiche = (cle) => {
  const m = /^(film|serie)-(\d{1,9})$/.exec(cle)
  return m && { type: m[1], numero: Number(m[2]) }
}
let enRetour = false
addEventListener('popstate', () => (enRetour = false))
export const pousserFiche = (cle) => changerAdresse({ fiche: cle }, { pousser: true, marque: { fiche: true } })
/** Appelée aussi quand la fenêtre finit de se fermer : il n'y a alors plus rien à quitter. */
export function quitterFiche() {
  if (!lire().get('fiche') || enRetour) return
  if (history.state?.fiche) {
    enRetour = true
    history.back()
  } else changerAdresse({ fiche: '' })
}

/* ---------- la position dans la page ---------- */

const ATTENTE = 10_000
let recherche = 0
function retenir() {
  if (!recherche && history.state?.y !== scrollY) history.replaceState({ ...history.state, y: scrollY }, '')
}
function abandonner() {
  clearInterval(recherche)
  recherche = 0
}
/** Revient où on était. Le contenu arrive peu à peu : on attend que la page soit assez longue, sauf si on y touche. */
export function replacer(y = history.state?.y ?? 0) {
  abandonner()
  const essayer = () => {
    if (y > 0 && document.documentElement.scrollHeight < y + innerHeight) return false
    scrollTo(0, y)
    return true
  }
  if (essayer()) return
  const debut = Date.now()
  recherche = setInterval(() => (essayer() || Date.now() - debut > ATTENTE) && abandonner(), 100)
}

/** À poser une fois : retient la position de chaque étape, et la retrouve à l'ouverture. */
export function usePosition() {
  const demarrer = useCallback(() => {
    history.scrollRestoration = 'manual'
    let minuteur
    const noter = () => {
      clearTimeout(minuteur)
      minuteur = setTimeout(retenir, 150)
    }
    const oublier = () => clearTimeout(minuteur)
    const gestes = ['wheel', 'touchmove', 'keydown', 'pointerdown']
    addEventListener('scroll', noter, { passive: true })
    addEventListener('popstate', oublier)
    addEventListener('pagehide', retenir)
    for (const g of gestes) addEventListener(g, abandonner, { passive: true })
    if (history.state?.y) replacer()
    return () => {
      oublier()
      abandonner()
      removeEventListener('scroll', noter)
      removeEventListener('popstate', oublier)
      removeEventListener('pagehide', retenir)
      for (const g of gestes) removeEventListener(g, abandonner)
    }
  }, [])
  useEffect(demarrer, [demarrer])
}
