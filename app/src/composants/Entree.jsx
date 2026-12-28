import { useCallback, useEffect, useState } from 'react'
import { clesPossibles, signerParCle } from '../cles-acces.js'
import { api } from '../outils.js'
import { Code, MotDePasse, Nom } from './Identite.jsx'
import { Logo } from './Logo.jsx'

/** Une action de formulaire : le bouton attend, l'erreur s'affiche sous les champs. */
function useEnvoi() {
  const [erreur, setErreur] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const envoyer = async (faire) => {
    setEnvoi(true)
    setErreur('')
    try {
      await faire()
    } catch (e) {
      setErreur(e.message)
    }
    setEnvoi(false)
  }
  return { erreur, setErreur, envoi, envoyer }
}

const Rester = ({ valeur, changer }) => (
  <label className="champ case">
    <input type="checkbox" checked={valeur} onChange={(e) => changer(e.target.checked)} />
    Rester connecté sur cet appareil
    <small>{valeur ? '30 jours au plus. À éviter sur un appareil partagé.' : 'Sinon, déconnexion à la fermeture du navigateur.'}</small>
  </label>
)

/** codes : le code du téléphone est activé. plusieurs : il y a plusieurs comptes, et peut-être pas sur celui-ci. */
function Connexion({ cle, codes, plusieurs, connecte }) {
  const [nom, setNom] = useState('')
  const [motDePasse, setMotDePasse] = useState('')
  const [code, setCode] = useState('')
  const [rester, setRester] = useState(false)
  const { erreur, envoi, envoyer } = useEnvoi()
  const avecCle = cle && clesPossibles()
  const parMotDePasse = (e) => {
    e.preventDefault()
    void envoyer(async () => {
      try {
        await api('POST', 'session/ouvrir', { nom: nom.trim() || undefined, motDePasse, code, rester })
      } catch (x) {
        setCode('')
        throw x
      }
      await connecte()
    })
  }
  const parCle = () =>
    envoyer(async () => {
      await api('POST', 'session/cle', { reponse: await signerParCle('session/cle/defi'), rester })
      await connecte()
    })
  return (
    <form onSubmit={parMotDePasse}>
      <h1>Connexion</h1>
      {avecCle && (
        <>
          <button type="button" className="bouton ambre large" disabled={envoi} onClick={parCle}>
            Utiliser ma clé d’accès
          </button>
          <p className="entree-ou">ou avec le mot de passe</p>
        </>
      )}
      <Nom valeur={nom} changer={setNom} required={plusieurs} autoFocus={!avecCle} aide={plusieurs ? undefined : 'Facultatif tant qu’il n’y a qu’un compte.'} />
      <MotDePasse titre="Mot de passe" valeur={motDePasse} changer={setMotDePasse} />
      {codes && <Code titre={plusieurs ? 'Code à 6 chiffres, si tu l’as activé' : undefined} valeur={code} changer={setCode} secours required={!plusieurs} />}
      <Rester valeur={rester} changer={setRester} />
      {erreur && <p className="souci" role="alert">{erreur}</p>}
      <button type="submit" className={`bouton large ${avecCle ? '' : 'ambre'}`} disabled={envoi || !motDePasse || (plusieurs && !nom.trim()) || (codes && !plusieurs && code.replace(/\W/g, '').length < 6)}>
        {envoi ? 'Vérification…' : 'Se connecter'}
      </button>
    </form>
  )
}

/** reseau : depuis un autre appareil, le code est celui de l'accès réseau. */
function Creation({ avecCode, reseau, connecte }) {
  const [nom, setNom] = useState('')
  // L'assistant d'installation donne le code dans son lien, après le # : il ne part pas sur le réseau.
  const [installation, setInstallation] = useState(() => /^#installation=([\w-]{1,24})$/.exec(location.hash)?.[1] ?? '')
  useEffect(() => {
    if (location.hash.startsWith('#installation=')) history.replaceState(null, '', location.pathname)
  }, [])
  const [motDePasse, setMotDePasse] = useState('')
  const [encore, setEncore] = useState('')
  const [rester, setRester] = useState(false)
  const { erreur, setErreur, envoi, envoyer } = useEnvoi()

  const creer = (e) => {
    e.preventDefault()
    if ([...motDePasse].length < 12) return setErreur('Choisis un mot de passe d’au moins 12 caractères.')
    if (motDePasse !== encore) return setErreur('Les deux mots de passe sont différents.')
    void envoyer(async () => {
      await api('POST', 'compte/creer', { installation, nom, motDePasse, rester })
      await connecte()
    })
  }

  return (
    <form onSubmit={creer}>
      <h1>Crée ton compte</h1>
      <p className="texte-second">C’est le compte administrateur : il règle tout, et ajoute les autres comptes.</p>
      {avecCode && (
        <label className="champ">
          {reseau ? 'Code d’accès' : 'Code d’installation'}
          <input className="champ-code" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={24} placeholder={reseau ? '0000 0000' : 'XXXX-XXXX-XXXX-XXXX'} required autoFocus value={installation} onChange={(e) => setInstallation(e.target.value)} />
          <small>{reseau ? 'Affiché là où tourne Séance. Avec Docker : docker compose exec seance node serveur/docker/code.js' : 'Sur le serveur : docker compose exec seance node serveur/compte/secours.js'}</small>
        </label>
      )}
      <Nom valeur={nom} changer={setNom} required autoFocus={!avecCode} />
      <MotDePasse titre="Mot de passe" nouveau valeur={motDePasse} changer={setMotDePasse} aide="12 caractères au moins. Une phrase, ou celui que propose ton gestionnaire." />
      <MotDePasse titre="Encore une fois" nouveau valeur={encore} changer={setEncore} />
      <Rester valeur={rester} changer={setRester} />
      {erreur && <p className="souci" role="alert">{erreur}</p>}
      <button type="submit" className="bouton ambre large" disabled={envoi || !nom.trim() || !motDePasse || !encore}>
        {envoi ? 'Création…' : 'Créer mon compte'}
      </button>
    </form>
  )
}

/** Avant d'entrer : créer le compte la première fois, se connecter ensuite. */
export function Entree({ connecte }) {
  const [s, setS] = useState(null)
  const [erreur, setErreur] = useState('')
  const lire = useCallback(() => api('GET', 'session').then((x) => (setS(x), setErreur('')), (e) => setErreur(e.message)), [])
  useEffect(() => void lire(), [lire])
  return (
    <main className="entree">
      <Logo />
      {erreur ? (
        <div className="entree-bloc">
          <p className="souci" role="alert">{erreur}</p>
          <button type="button" className="bouton discret large" onClick={lire}>
            Réessayer
          </button>
        </div>
      ) : (
        s && (s.etape === 'creer' ? <Creation avecCode={s.code} reseau={s.reseau} connecte={connecte} /> : <Connexion cle={s.cle} codes={s.codes} plusieurs={Boolean(s.plusieurs)} connecte={connecte} />)
      )}
    </main>
  )
}
