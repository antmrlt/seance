import { useCallback, useEffect, useState } from 'react'
import { clesPossibles, signerParCle } from '../cles-acces.js'
import { api } from '../outils.js'
import { Code, CodesSecours, Identifiant, MotDePasse, QrCodes } from './Identite.jsx'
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

function Connexion({ cle, connecte }) {
  const [motDePasse, setMotDePasse] = useState('')
  const [code, setCode] = useState('')
  const [rester, setRester] = useState(false)
  const { erreur, envoi, envoyer } = useEnvoi()
  const avecCle = cle && clesPossibles()
  const parMotDePasse = (e) => {
    e.preventDefault()
    void envoyer(async () => {
      try {
        await api('POST', 'session/ouvrir', { motDePasse, code, rester })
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
      <Identifiant />
      <MotDePasse titre="Mot de passe" valeur={motDePasse} changer={setMotDePasse} autoFocus={!avecCle} />
      <Code valeur={code} changer={setCode} secours />
      <Rester valeur={rester} changer={setRester} />
      {erreur && <p className="souci" role="alert">{erreur}</p>}
      <button type="submit" className={`bouton large ${avecCle ? '' : 'ambre'}`} disabled={envoi || !motDePasse || code.replace(/\W/g, '').length < 6}>
        {envoi ? 'Vérification…' : 'Se connecter'}
      </button>
    </form>
  )
}

function Creation({ avecCode, connecte, retenir }) {
  const [installation, setInstallation] = useState('')
  const [motDePasse, setMotDePasse] = useState('')
  const [encore, setEncore] = useState('')
  const [codes, setCodes] = useState(null)
  const [code, setCode] = useState('')
  const [secours, setSecours] = useState(null)
  const [message, setMessage] = useState('')
  const { erreur, setErreur, envoi, envoyer } = useEnvoi()

  const preparer = (e) => {
    e.preventDefault()
    if ([...motDePasse].length < 12) return setErreur('Choisis un mot de passe d’au moins 12 caractères.')
    if (motDePasse !== encore) return setErreur('Les deux mots de passe sont différents.')
    void envoyer(async () => setCodes(await api('POST', 'compte/preparer', { installation })))
  }
  const creer = (e) => {
    e.preventDefault()
    void envoyer(async () => {
      // Le compte ouvre une session : sans cela, l'accueil remplacerait l'écran des codes de secours.
      retenir(true)
      try {
        setSecours((await api('POST', 'compte/creer', { installation, ticket: codes.ticket, motDePasse, code })).secours)
      } catch (x) {
        retenir(false)
        setCode('')
        throw x
      }
    })
  }

  if (secours)
    return (
      <div className="entree-bloc">
        <h1>Tes codes de secours</h1>
        <CodesSecours codes={secours} dire={setMessage} />
        <p className="texte-second" role="status">{message}</p>
        <button
          type="button"
          className="bouton ambre large"
          onClick={async () => {
            await connecte()
            retenir(false)
          }}
        >
          Je les ai gardés, entrer
        </button>
      </div>
    )
  if (codes)
    return (
      <form onSubmit={creer}>
        <h1>Le code de ton téléphone</h1>
        <p className="texte-second">Scanne ceci avec une application de codes (Google Authenticator, 2FAS, Aegis, ton gestionnaire de mots de passe…). Elle donnera un code à chaque connexion.</p>
        <QrCodes uri={codes.uri} secret={codes.secret} />
        <Code titre="Le code qu’elle affiche" valeur={code} changer={setCode} autoFocus />
        {erreur && <p className="souci" role="alert">{erreur}</p>}
        <button type="submit" className="bouton ambre large" disabled={envoi || code.replace(/\D/g, '').length < 6}>
          {envoi ? 'Création…' : 'Créer mon compte'}
        </button>
        <button type="button" className="lien-bouton" onClick={() => (setCodes(null), setErreur(''))}>
          Revenir au mot de passe
        </button>
      </form>
    )
  return (
    <form onSubmit={preparer}>
      <h1>Crée ton compte</h1>
      <p className="texte-second">Il protège Séance partout où tu l’ouvres.</p>
      <Identifiant />
      {avecCode && (
        <label className="champ">
          Code d’installation
          <input className="champ-code" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={24} placeholder="XXXX-XXXX-XXXX-XXXX" required autoFocus value={installation} onChange={(e) => setInstallation(e.target.value)} />
          <small>Sur le serveur : docker compose exec seance node serveur/compte/secours.js</small>
        </label>
      )}
      <MotDePasse titre="Mot de passe" nouveau valeur={motDePasse} changer={setMotDePasse} autoFocus={!avecCode} aide="12 caractères au moins. Une phrase, ou celui que propose ton gestionnaire." />
      <MotDePasse titre="Encore une fois" nouveau valeur={encore} changer={setEncore} />
      {erreur && <p className="souci" role="alert">{erreur}</p>}
      <button type="submit" className="bouton ambre large" disabled={envoi || !motDePasse || !encore}>
        Continuer
      </button>
    </form>
  )
}

/** Avant d'entrer : créer le compte la première fois, se connecter ensuite. */
export function Entree({ connecte, retenir }) {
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
        s && (s.etape === 'creer' ? <Creation avecCode={s.code} connecte={connecte} retenir={retenir} /> : <Connexion cle={s.cle} connecte={connecte} />)
      )}
    </main>
  )
}
