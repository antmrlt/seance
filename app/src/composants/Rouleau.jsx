import { useLayoutEffect, useRef } from 'react'

/** Un choix entre deux mots : un clic, et l’autre mot monte prendre la place. choix : [[valeur, mot], [valeur, mot]]. */
export function Rouleau({ choix, valeur, changer, titre }) {
  const bande = useRef(null)
  const avant = useRef(valeur)
  const rang = valeur === choix[1][0] ? 1 : 0

  useLayoutEffect(() => {
    if (avant.current === valeur) return
    avant.current = valeur
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const cran = bande.current.firstChild.offsetHeight
    const depart = 1 - rang
    const a = (n) => `translateY(${-n * cran}px)`
    bande.current.getAnimations().forEach((x) => x.cancel())
    // Toujours vers le haut, d'un seul cran.
    bande.current.animate([{ transform: a(depart) }, { transform: a(depart + 1) }], { duration: 380, easing: 'cubic-bezier(0.3, 1.25, 0.5, 1)' })
  }, [valeur, rang])

  return (
    <button
      type="button"
      className="rouleau"
      role="switch"
      aria-checked={rang === 1}
      aria-label={titre}
      title={titre}
      // Le curseur reste dans la recherche.
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => changer(choix[1 - rang][0])}
    >
      <span ref={bande} className="rouleau-bande" style={{ transform: `translateY(calc(${-rang} * var(--cran)))` }} aria-hidden="true">
        {[0, 1, 0, 1].map((n, i) => (
          <span key={i}>{choix[n][1]}</span>
        ))}
      </span>
    </button>
  )
}
