import { useState } from 'react'
import { api } from '../outils.js'
import { Logo } from './Logo.jsx'

/** Sur un autre appareil, la première fois : le code affiché sur le PC, puis l'appareil est retenu. */
export function Connexion({ connecte }) {
  const [code, setCode] = useState('')
  const [erreur, setErreur] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const envoyer = async (e) => {
    e.preventDefault()
    setEnvoi(true)
    try {
      await api('POST', 'connexion', { code })
      setErreur('')
      await connecte()
    } catch (x) {
      setErreur(x.message)
    }
    setEnvoi(false)
  }
  return (
    <main className="connexion">
      <Logo />
      <form onSubmit={envoyer}>
        <label htmlFor="code">Code affiché sur le PC</label>
        <p className="texte-second">Sur le PC, dans Séance : Paramètres, partie Réseau et appareils.</p>
        <input id="code" inputMode="numeric" autoComplete="off" autoFocus maxLength={11} placeholder="0000 0000" value={code} onChange={(e) => setCode(e.target.value)} />
        {erreur && <p className="souci" role="alert">{erreur}</p>}
        <button type="submit" className="bouton ambre" disabled={envoi || code.replace(/\D/g, '').length < 8}>
          Se connecter
        </button>
      </form>
    </main>
  )
}
