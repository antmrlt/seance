import { useState } from 'react'
import { useSeance } from '../App.jsx'
import { api } from '../outils.js'
import { Dialogue } from './Dialogue.jsx'

export function ConnexionQb({ ouvert, fermer }) {
  const { agir, etat } = useSeance()
  const [utilisateur, setUtilisateur] = useState('admin')
  const [motDePasse, setMotDePasse] = useState('')
  const [attente, setAttente] = useState(false)
  const envoyer = async (e) => {
    e.preventDefault()
    setAttente(true)
    const ok = await agir(() => api('POST', 'qbittorrent/connexion', { utilisateur, motDePasse }), 'qBittorrent est connecté.')
    setAttente(false)
    if (ok) {
      setMotDePasse('')
      fermer()
    }
  }
  return (
    <Dialogue ouvert={ouvert} fermer={fermer} titre="Connecter qBittorrent" classe="dialogue-etroit">
      <p className="texte-second">Donne accès à la vitesse, à la pause et au ménage. {etat?.docker ? 'Le mot de passe reste sur ton serveur, dans les données de Séance.' : 'Le mot de passe est chiffré par Windows et reste sur ce PC.'}</p>
      <form onSubmit={envoyer}>
        <label className="champ">
          Identifiant
          <input value={utilisateur} onChange={(e) => setUtilisateur(e.target.value)} autoComplete="username" required />
        </label>
        <label className="champ">
          Mot de passe
          <input type="password" value={motDePasse} onChange={(e) => setMotDePasse(e.target.value)} autoComplete="current-password" required autoFocus />
        </label>
        <div className="boutons">
          <button type="submit" className="bouton ambre" disabled={attente}>
            {attente ? 'Connexion…' : 'Connecter'}
          </button>
        </div>
      </form>
    </Dialogue>
  )
}
