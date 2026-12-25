import { useSeance } from '../App.jsx'
import { arrivees } from '../modele.js'
import { Icone } from './Icone.jsx'
import { Logo } from './Logo.jsx'

/** Le menu tient en une ligne de texte, centrée ; les paramètres sont en retrait à droite. */
export function Barre({ page }) {
  const { etat } = useSeance()
  const n = etat ? arrivees(etat).length : 0

  const lien = (cle, href, texte, extra) => (
    <a href={href} className="menu-lien" aria-current={page === cle ? 'page' : undefined}>
      {texte}
      {extra}
    </a>
  )

  return (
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
      <div className="barre-droite">
        <a className="bouton-icone" href="#/parametres" aria-label="Paramètres" title="Paramètres" aria-current={page === 'parametres' ? 'page' : undefined}>
          <Icone nom="reglages" taille={20} />
        </a>
      </div>
    </header>
  )
}
