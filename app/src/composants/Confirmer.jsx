import { useEffect, useState } from 'react'
import { clesPossibles, signerParCle } from '../cles-acces.js'
import { useSeance } from '../App.jsx'
import { api } from '../outils.js'
import { Dialogue } from './Dialogue.jsx'
import { Code, Identifiant, MotDePasse } from './Identite.jsx'

/** Avant un réglage sensible : une page restée ouverte, ou une session volée, ne suffit pas. */
export function ConfirmerIdentite({ demande, fermer }) {
  const { etat } = useSeance()
  const [motDePasse, setMotDePasse] = useState('')
  const [code, setCode] = useState('')
  const [erreur, setErreur] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const [cle, setCle] = useState(false)
  /** Le code du téléphone est activé. */
  const [codes, setCodes] = useState(false)
  const ouvert = Boolean(demande)
  useEffect(() => {
    if (!ouvert) return
    setMotDePasse('')
    setCode('')
    setErreur('')
    api('GET', 'session').then((s) => (setCle(s.cle && clesPossibles()), setCodes(s.codes)), () => setCle(false))
  }, [ouvert])
  const repondre = (oui) => {
    demande?.ok(oui)
    fermer()
  }
  const confirmer = async (lire) => {
    setEnvoi(true)
    setErreur('')
    try {
      await api('POST', 'session/confirmer', await lire())
      repondre(true)
    } catch (e) {
      setErreur(e.message)
      setCode('')
    }
    setEnvoi(false)
  }
  return (
    <Dialogue ouvert={ouvert} fermer={() => repondre(false)} titre="Confirme que c’est toi" classe="dialogue-etroit">
      <p className="texte-second">Ce réglage touche à la sécurité de ton compte. Séance ne te le redemandera pas pendant dix minutes.</p>
      {cle && (
        <button type="button" className="bouton ambre large" disabled={envoi} onClick={() => confirmer(async () => ({ reponse: await signerParCle('session/confirmer/defi') }))}>
          Utiliser ma clé d’accès
        </button>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void confirmer(async () => ({ motDePasse, code }))
        }}
      >
        <Identifiant nom={etat?.utilisateur?.nom} />
        <MotDePasse titre="Mot de passe" valeur={motDePasse} changer={setMotDePasse} autoFocus={!cle} />
        {codes && <Code valeur={code} changer={setCode} secours />}
        {erreur && <p className="souci champ" role="alert">{erreur}</p>}
        <div className="boutons">
          <button type="submit" className={`bouton ${cle ? '' : 'ambre'}`} disabled={envoi || !motDePasse || (codes && code.replace(/\W/g, '').length < 6)}>
            {envoi ? 'Vérification…' : 'Confirmer'}
          </button>
          <button type="button" className="bouton discret" onClick={() => repondre(false)}>
            Annuler
          </button>
        </div>
      </form>
    </Dialogue>
  )
}
