import { useEffect, useRef, useState } from 'react'
import { Icone } from './Icone.jsx'

/** La dernière valeur non vide : une fenêtre garde son contenu le temps de s'effacer. */
export function useDernier(valeur) {
  const ref = useRef(valeur)
  if (valeur) ref.current = valeur
  return valeur ?? ref.current
}

/** Fenêtre modale native : Échap et un clic à côté la ferment. Elle apparaît et s'efface en douceur. */
export function Dialogue({ ouvert, fermer, titre, classe = '', children, sansTitre = false }) {
  const ref = useRef(null)
  const [monte, setMonte] = useState(ouvert)
  useEffect(() => {
    const d = ref.current
    if (ouvert) {
      setMonte(true)
      if (!d.open) d.showModal()
      return
    }
    if (d.open) d.close()
    const t = setTimeout(() => setMonte(false), 260)
    return () => clearTimeout(t)
  }, [ouvert])
  // React fait remonter « close » aux fenêtres du dessous : fermer celle-ci ne doit fermer qu'elle.
  return (
    <dialog ref={ref} className={`dialogue ${classe}`} aria-label={titre} onClose={(e) => e.target === ref.current && fermer()} onMouseDown={(e) => e.target === ref.current && fermer()}>
      {monte && (
        <div className="dialogue-corps">
          {!sansTitre && (
            <div className="dialogue-tete">
              <h2>{titre}</h2>
              <button type="button" className="bouton-icone" aria-label="Fermer" onClick={fermer}>
                <Icone nom="effacer" />
              </button>
            </div>
          )}
          {children}
        </div>
      )}
    </dialog>
  )
}

export function Confirmation({ demande, fermer }) {
  const d = useDernier(demande)
  const repondre = (oui) => {
    demande?.ok(oui)
    fermer()
  }
  return (
    <Dialogue ouvert={Boolean(demande)} fermer={() => repondre(false)} titre={d?.titre ?? ''} classe="dialogue-etroit">
      <p className="texte-second">{d?.texte}</p>
      <div className="boutons">
        <button type="button" className="bouton danger" onClick={() => repondre(true)}>
          {d?.bouton}
        </button>
        <button type="button" className="bouton discret" autoFocus onClick={() => repondre(false)}>
          Annuler
        </button>
      </div>
    </Dialogue>
  )
}
