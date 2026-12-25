import { useEffect, useRef, useState } from 'react'

/** Message bref en bas de l'écran. Il passe au-dessus d'une fenêtre ouverte (popover). */
export function Message({ message }) {
  const ref = useRef(null)
  const [texte, setTexte] = useState(null)
  useEffect(() => {
    if (!message) return
    setTexte(message)
    const m = ref.current
    if (m.matches(':popover-open')) m.hidePopover()
    m.showPopover()
    // Une phrase longue (un avertissement) a le temps d’être lue.
    const t = setTimeout(() => m.hidePopover(), message.erreur || message.texte.length > 90 ? 9000 : 4000)
    return () => clearTimeout(t)
  }, [message])
  return (
    <div ref={ref} popover="manual" role={texte?.erreur ? 'alert' : 'status'} className={`message ${texte?.erreur ? 'erreur' : ''}`}>
      {texte?.texte}
    </div>
  )
}
