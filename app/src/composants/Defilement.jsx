import { useEffect, useRef } from 'react'

/**
 * La barre de défilement, la même que sur le site : un trait posé sur la page, sans bande derrière. Elle paraît quand
 * la page bouge ou quand la souris approche du bord. Dans une fiche en pleine page, elle suit la fiche.
 * Celle du navigateur est masquée dans style.css ; au doigt, elle est gardée.
 */
export function Defilement() {
  const ref = useRef(null)
  useEffect(() => {
    if (!matchMedia('(pointer: fine)').matches) return
    const barre = ref.current
    const trait = barre.firstChild
    const fiche = barre.closest('dialog')
    const zone = fiche ?? document.documentElement
    const source = fiche ?? window
    let course = 0 // chemin du trait, en px
    let page = 0 // chemin de la page, en px
    let repos = 0
    let prise = 0
    const placer = () => {
      trait.style.transform = `translateY(${page > 0 ? Math.min(1, zone.scrollTop / page) * course : 0}px)`
    }
    const mesurer = () => {
      page = zone.scrollHeight - zone.clientHeight
      barre.hidden = page < 2
      if (barre.hidden) return
      const hauteur = Math.max(48, (barre.clientHeight * zone.clientHeight) / zone.scrollHeight)
      course = barre.clientHeight - hauteur
      trait.style.height = `${hauteur}px`
      placer()
    }
    const defiler = () => {
      placer()
      barre.classList.add('visible')
      clearTimeout(repos)
      repos = setTimeout(() => barre.classList.remove('visible'), 900)
    }
    const glisser = (e) => {
      if (!barre.classList.contains('prise') || !course) return
      zone.scrollTo({ top: ((e.clientY - prise - barre.getBoundingClientRect().top) / course) * page, behavior: 'instant' })
    }
    // Attraper le trait, ou cliquer à côté pour l'amener sous la souris.
    const prendre = (e) => {
      if (e.button) return
      e.preventDefault()
      const { top, height } = trait.getBoundingClientRect()
      const dessus = e.clientY >= top && e.clientY <= top + height
      prise = dessus ? e.clientY - top : height / 2
      barre.setPointerCapture(e.pointerId)
      barre.classList.add('prise')
      if (!dessus) glisser(e)
    }
    const lacher = () => barre.classList.remove('prise')
    source.addEventListener('scroll', defiler, { passive: true })
    addEventListener('resize', mesurer)
    barre.addEventListener('pointerdown', prendre)
    barre.addEventListener('pointermove', glisser)
    barre.addEventListener('lostpointercapture', lacher)
    const taille = new ResizeObserver(mesurer)
    for (const x of fiche ? [fiche, ...fiche.children] : [document.body]) if (x !== barre) taille.observe(x)
    return () => {
      clearTimeout(repos)
      taille.disconnect()
      source.removeEventListener('scroll', defiler)
      removeEventListener('resize', mesurer)
      barre.removeEventListener('pointerdown', prendre)
      barre.removeEventListener('pointermove', glisser)
      barre.removeEventListener('lostpointercapture', lacher)
    }
  }, [])
  return (
    <div ref={ref} className="barre-page" aria-hidden="true">
      <div />
    </div>
  )
}
