import { useEffect, useRef, useState } from 'react'
import { useSeance } from '../App.jsx'
import { arrivees } from '../modele.js'
import { Icone } from './Icone.jsx'
import { Logo } from './Logo.jsx'
import { Reglages } from './Reglages.jsx'

/** Le menu tient en une ligne de texte, centrée ; les réglages sont en retrait à droite. */
export function Barre({ page }) {
  const { etat } = useSeance()
  const [reglages, setReglages] = useState(false)
  const zone = useRef(null)
  const panneau = useRef(null)
  const n = etat ? arrivees(etat).length : 0

  // Un lien du panneau (Gérer les services) change de page : le panneau se referme.
  useEffect(() => setReglages(false), [page])

  useEffect(() => {
    if (!reglages) return
    // Une fenêtre ouverte depuis le panneau (qBittorrent, une confirmation) se ferme seule : le panneau reste.
    const fenetre = () => document.querySelector('dialog[open]')
    const dehors = (e) => !fenetre() && !zone.current?.contains(e.target) && !panneau.current?.contains(e.target) && setReglages(false)
    const echap = (e) => e.key === 'Escape' && !fenetre() && setReglages(false)
    document.addEventListener('pointerdown', dehors)
    document.addEventListener('keydown', echap)
    return () => {
      document.removeEventListener('pointerdown', dehors)
      document.removeEventListener('keydown', echap)
    }
  }, [reglages])

  const lien = (cle, href, texte, extra) => (
    <a href={href} className="menu-lien" aria-current={page === cle ? 'page' : undefined}>
      {texte}
      {extra}
    </a>
  )

  return (
    <>
      <header className="barre">
        <a className="evitement" href="#contenu">Aller au contenu</a>
        <nav className="menu" aria-label="Menu principal">
          <a href="#/" className="marque-lien" aria-label="Séance, accueil"><Logo /></a>
          <span className="point" aria-hidden="true">·</span>
          {lien('bibliotheque', '#/', 'Bibliothèque')}
          <span className="point" aria-hidden="true">·</span>
          {lien('decouvrir', '#/decouvrir', 'Découvrir')}
          <span className="point" aria-hidden="true">·</span>
          {lien('arrivees', '#/arrivees', 'Arrivées', n > 0 && <span className="compte">{n}</span>)}
          <span className="point" aria-hidden="true">·</span>
          {lien('sources', '#/sources', 'Sources')}
        </nav>
        <div className="barre-droite" ref={zone}>
          <button type="button" className="bouton-icone" aria-label="Réglages : vitesse, espace disque, noms des fichiers et services" aria-expanded={reglages} onClick={() => setReglages(!reglages)}>
            <Icone nom="reglages" taille={20} />
          </button>
        </div>
      </header>
      {/* Hors de la barre : à l’intérieur, le panneau ne pourrait pas flouter la page derrière lui. */}
      {reglages && (
        <div ref={panneau}>
          <Reglages />
        </div>
      )}
    </>
  )
}
