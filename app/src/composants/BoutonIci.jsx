import { useSeance } from '../App.jsx'
import { peutIci } from '../livraisons.js'
import { Icone } from './Icone.jsx'

/** Demander un titre pour cet appareil : dès que le serveur l'a, il arrive ici tout seul, puis le serveur le supprime. */
export function BoutonIci({ prendre, disabled, petit = false }) {
  const { etat } = useSeance()
  if (!peutIci(etat)) return null
  return (
    <button type="button" className={`bouton discret ${petit ? 'petit' : ''}`} onClick={prendre} disabled={disabled} title="Arrive sur cet appareil dès que c’est prêt, puis disparaît du serveur.">
      <Icone nom="telecharger" taille={16} />
      Télécharger ici
    </button>
  )
}
