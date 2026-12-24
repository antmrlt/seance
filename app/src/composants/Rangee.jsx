import { useCallback, useEffect, useRef, useState } from 'react'
import { Icone } from './Icone.jsx'

/** Une rangée d'affiches qui défile à l'horizontale, avec ses flèches dans la marge. */
export function Rangee({ titre, nombre, action, children, large = false }) {
  const piste = useRef(null)
  const [bords, setBords] = useState({ debut: true, fin: true })
  const mesurer = useCallback(() => {
    const p = piste.current
    if (p) setBords({ debut: p.scrollLeft < 4, fin: p.scrollLeft + p.clientWidth >= p.scrollWidth - 4 })
  }, [])
  useEffect(() => {
    mesurer()
    const o = new ResizeObserver(mesurer)
    o.observe(piste.current)
    return () => o.disconnect()
  }, [mesurer, children])
  const defiler = (sens) => {
    const p = piste.current
    p.scrollBy({ left: sens * p.clientWidth * 0.85, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }
  return (
    <section className="rangee" aria-label={titre}>
      <div className="rangee-tete">
        <h2>
          {titre}
          {nombre !== undefined && <span className="compte">{nombre}</span>}
        </h2>
        {action}
      </div>
      <div className="rangee-cadre">
        {!bords.debut && (
          <button type="button" className="fleche gauche" aria-label={`${titre} : films précédents`} onClick={() => defiler(-1)}>
            <Icone nom="gauche" taille={24} />
          </button>
        )}
        <div className={`piste ${large ? 'large' : ''}`} ref={piste} onScroll={mesurer}>
          {children}
        </div>
        {!bords.fin && (
          <button type="button" className="fleche droite" aria-label={`${titre} : films suivants`} onClick={() => defiler(1)}>
            <Icone nom="droite" taille={24} />
          </button>
        )}
      </div>
    </section>
  )
}
