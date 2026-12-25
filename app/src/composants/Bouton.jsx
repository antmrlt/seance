import { useRef, useState } from 'react'

/** Le signe qu'un travail est en cours. */
export const Roue = () => <span className="roue" aria-hidden="true" />

/**
 * Un bouton dont l'action prend du temps : la roue tourne et il ne se reclique pas tant que la promesse de `onClick`
 * n'est pas tenue. `encours` le montre occupé pour un travail suivi ailleurs. `icone` laisse sa place à la roue.
 */
export function Bouton({ onClick, encours = false, disabled = false, icone = null, children, ...reste }) {
  const [attente, setAttente] = useState(false)
  const lance = useRef(false)
  const occupe = attente || encours
  const cliquer = async () => {
    if (lance.current) return
    lance.current = true
    setAttente(true)
    try {
      await onClick()
    } finally {
      lance.current = false
      setAttente(false)
    }
  }
  return (
    <button type="button" {...reste} disabled={disabled || occupe} aria-busy={occupe} onClick={cliquer}>
      {occupe ? <Roue /> : icone}
      {children}
    </button>
  )
}
