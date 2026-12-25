import { useEffect, useRef } from 'react'

let ouvertes = 0

/** Une fiche occupe toute la page : « Précédent » la ferme au lieu de quitter l'écran d'où elle vient. */
export function useRetour(ouvert, fermer) {
  const fin = useRef(fermer)
  fin.current = fermer
  useEffect(() => {
    if (!ouvert) return
    ouvertes++
    if (!history.state?.fiche) history.pushState({ fiche: true }, '')
    const precedent = () => fin.current()
    addEventListener('popstate', precedent)
    return () => {
      ouvertes--
      removeEventListener('popstate', precedent)
      // Fermée autrement : son entrée dans l'historique s'en va, sauf si une autre fiche a pris la suite.
      setTimeout(() => !ouvertes && history.state?.fiche && history.back())
    }
  }, [ouvert])
}
