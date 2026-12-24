import { useCallback, useEffect, useState } from 'react'
import { useSeance } from '../App.jsx'
import { clesPossibles, creerCle } from '../cles-acces.js'
import { Dialogue } from '../composants/Dialogue.jsx'
import { Code, CodesSecours, Identifiant, MotDePasse, QrCodes } from '../composants/Identite.jsx'
import { accord, api } from '../outils.js'

const jour = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
const moment = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const EVENEMENTS = {
  creation: 'Compte créé',
  connexion: 'Connexion',
  refus: 'Essai refusé',
  blocage: 'Trop d’essais, bloqué un quart d’heure',
  deconnexion: 'Déconnexion',
  'mot-de-passe': 'Mot de passe changé',
  codes: 'Application de codes changée',
  secours: 'Codes de secours renouvelés',
  'cle-ajoutee': 'Clé d’accès ajoutée',
  'cle-retiree': 'Clé d’accès retirée',
  effacement: 'Compte précédent effacé'
}

function Formulaire({ ouvert, fermer, titre, bouton, envoyer, reussite, pret, children }) {
  const { agir } = useSeance()
  const [envoi, setEnvoi] = useState(false)
  return (
    <Dialogue ouvert={ouvert} fermer={fermer} titre={titre} classe="dialogue-etroit">
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          setEnvoi(true)
          if (await agir(envoyer, reussite)) fermer()
          setEnvoi(false)
        }}
      >
        <Identifiant />
        {children}
        <div className="boutons">
          <button type="submit" className="bouton ambre" disabled={envoi || !pret}>
            {envoi ? 'Un instant…' : bouton}
          </button>
        </div>
      </form>
    </Dialogue>
  )
}

function ChangerMotDePasse({ ouvert, fermer, relire }) {
  const [v, setV] = useState({ actuel: '', nouveau: '', encore: '' })
  useEffect(() => setV({ actuel: '', nouveau: '', encore: '' }), [ouvert])
  const envoyer = async () => {
    if (v.nouveau !== v.encore) throw new Error('Les deux nouveaux mots de passe sont différents.')
    await api('PUT', 'compte/mot-de-passe', { motDePasse: v.actuel, nouveau: v.nouveau })
    await relire()
  }
  return (
    <Formulaire ouvert={ouvert} fermer={fermer} titre="Changer le mot de passe" bouton="Changer" envoyer={envoyer} reussite="Mot de passe changé." pret={v.actuel && v.nouveau && v.encore}>
      <p className="texte-second">Tes autres appareils seront déconnectés.</p>
      <MotDePasse titre="Mot de passe actuel" valeur={v.actuel} changer={(actuel) => setV({ ...v, actuel })} autoFocus />
      <MotDePasse titre="Nouveau mot de passe" nouveau valeur={v.nouveau} changer={(nouveau) => setV({ ...v, nouveau })} aide="12 caractères au moins." />
      <MotDePasse titre="Encore une fois" nouveau valeur={v.encore} changer={(encore) => setV({ ...v, encore })} />
    </Formulaire>
  )
}

function ChangerCodes({ codes, fermer, relire }) {
  const [motDePasse, setMotDePasse] = useState('')
  const [code, setCode] = useState('')
  useEffect(() => {
    setMotDePasse('')
    setCode('')
  }, [codes])
  const envoyer = async () => {
    await api('PUT', 'compte/codes', { ticket: codes.ticket, motDePasse, code })
    await relire()
  }
  return (
    <Formulaire ouvert={Boolean(codes)} fermer={fermer} titre="Changer d’application de codes" bouton="Changer" envoyer={envoyer} reussite="Application de codes changée." pret={motDePasse && code.replace(/\D/g, '').length === 6}>
      <p className="texte-second">Scanne ce QR code avec la nouvelle application. L’ancienne ne marchera plus, et tes autres appareils seront déconnectés.</p>
      {codes && <QrCodes uri={codes.uri} secret={codes.secret} />}
      <Code titre="Le code de la nouvelle application" valeur={code} changer={setCode} />
      <MotDePasse titre="Mot de passe" valeur={motDePasse} changer={setMotDePasse} />
    </Formulaire>
  )
}

const Ligne = ({ titre, texte, children }) => (
  <li className="source service">
    <div className="service-texte">
      <h3>{titre}</h3>
      <p className="texte-second">{texte}</p>
    </div>
    <div className="source-actions">{children}</div>
  </li>
)

/** Comment on entre dans Séance, qui y est connecté, et ce qui s'est passé. */
export function Compte() {
  const { agir, dire, confirmer, quitter } = useSeance()
  const [c, setC] = useState(null)
  const [erreur, setErreur] = useState('')
  const [fenetre, setFenetre] = useState('')
  const [codes, setCodes] = useState(null)
  const [secours, setSecours] = useState(null)
  const [tout, setTout] = useState(false)
  const relire = useCallback(() => api('GET', 'compte').then((x) => (setC(x), setErreur('')), (e) => setErreur(e.message)), [])
  useEffect(() => {
    void relire()
    const m = setInterval(() => !document.hidden && void relire(), 15_000)
    return () => clearInterval(m)
  }, [relire])
  const fermer = useCallback(() => setFenetre(''), [])
  const fermerCodes = useCallback(() => setCodes(null), [])
  const fermerSecours = useCallback(() => setSecours(null), [])

  const faire = (action, reussite) =>
    agir(async () => {
      const r = await action()
      await relire()
      return r
    }, reussite)
  const renouveler = async () => {
    if (await confirmer('Créer de nouveaux codes ?', 'Les codes de secours que tu as gardés ne marcheront plus.', 'Créer')) await faire(async () => setSecours((await api('POST', 'compte/secours', {})).secours))
  }
  const ajouterCle = () => faire(async () => api('POST', 'compte/cles', { reponse: await creerCle() }), 'Clé d’accès ajoutée.')
  const retirerCle = async (k) => {
    if (await confirmer('Retirer cette clé d’accès ?', `« ${k.nom} » n’ouvrira plus Séance. Efface-la aussi dans les mots de passe de l’appareil.`, 'Retirer')) await faire(() => api('DELETE', `compte/cles/${k.id}`), 'Clé d’accès retirée.')
  }

  if (!c) return <div className="ecran">{erreur ? <p className="souci">{erreur}</p> : <p className="texte-second">Chargement…</p>}</div>
  const autres = c.sessions.length - 1
  const journal = tout ? c.journal : c.journal.slice(0, 8)
  const clePossible = c.clePossible && clesPossibles()
  return (
    <div className="ecran">
      <div className="ecran-tete">
        <h1>Compte</h1>
        <button type="button" className="bouton discret" onClick={quitter}>
          Se déconnecter
        </button>
      </div>
      <p className="texte-second ecran-intro">Créé le {jour.format(c.cree)}. Pour entrer : le mot de passe et un code du téléphone, ou une clé d’accès.</p>

      <ul className="sources">
        <Ligne titre="Mot de passe" texte="Séance n’en garde qu’une empreinte.">
          <button type="button" className="bouton discret petit" onClick={() => setFenetre('mdp')}>
            Changer
          </button>
        </Ligne>
        <Ligne titre="Application de codes" texte="Un code à 6 chiffres, demandé avec le mot de passe.">
          <button type="button" className="bouton discret petit" onClick={() => agir(async () => setCodes(await api('POST', 'compte/codes/preparer', {})))}>
            Changer de téléphone
          </button>
        </Ligne>
        <Ligne titre="Codes de secours" texte={c.secours ? `${accord(c.secours, 'code restant', 'codes restants')}, pour entrer sans ton téléphone.` : 'Il n’en reste aucun : crées-en de nouveaux.'}>
          <button type="button" className={`bouton petit ${c.secours > 2 ? 'discret' : 'ambre'}`} onClick={renouveler}>
            En créer de nouveaux
          </button>
        </Ligne>
      </ul>

      <h2 className="sur-titre services-seance">Clés d’accès</h2>
      <p className="texte-second">
        L’empreinte, le visage ou le code de l’appareil remplacent le mot de passe. Une fausse page de connexion ne peut rien en faire.
        {!clePossible && ' À ajouter depuis l’adresse HTTPS de Séance : cette page n’en permet pas.'}
      </p>
      <ul className="sources">
        {c.cles.map((k) => (
          <Ligne key={k.id} titre={k.nom} texte={`Ajoutée le ${jour.format(k.cree)}${k.vu ? `, utilisée le ${moment.format(k.vu)}` : ', jamais utilisée'}`}>
            <button type="button" className="bouton discret danger petit" onClick={() => retirerCle(k)}>
              Retirer
            </button>
          </Ligne>
        ))}
      </ul>
      {clePossible && (
        <div className="services-outils">
          <button type="button" className={`bouton petit ${c.cles.length ? 'discret' : 'ambre'}`} onClick={ajouterCle}>
            Ajouter une clé d’accès
          </button>
        </div>
      )}

      <h2 className="sur-titre services-seance">Appareils connectés</h2>
      <ul className="sources">
        {c.sessions.map((s) => (
          <Ligne key={s.id} titre={<>{s.appareil}{s.ici && <span className="service-etat marche">Cet appareil</span>}</>} texte={`${s.ip} · connecté le ${moment.format(s.cree)}${s.ici ? '' : ` · vu le ${moment.format(s.vu)}`}`}>
            {!s.ici && (
              <button type="button" className="bouton discret petit" onClick={() => faire(() => api('DELETE', `compte/sessions/${s.id}`), 'Appareil déconnecté.')}>
                Déconnecter
              </button>
            )}
          </Ligne>
        ))}
      </ul>
      {autres > 0 && (
        <div className="services-outils">
          <button type="button" className="bouton discret petit" onClick={() => faire(() => api('DELETE', 'compte/sessions'), 'Les autres appareils sont déconnectés.')}>
            Déconnecter tous les autres
          </button>
        </div>
      )}

      <h2 className="sur-titre services-seance">Journal</h2>
      <ul className="journal">
        {journal.map((e, i) => (
          <li key={`${e.date}${i}`} className={['refus', 'blocage'].includes(e.type) ? 'souci' : ''}>
            <time dateTime={e.date}>{moment.format(new Date(e.date))}</time>
            <span>
              {EVENEMENTS[e.type] ?? e.type}
              {e.detail && ` : ${e.detail}`}
            </span>
            <small>
              {e.appareil} · {e.ip}
            </small>
          </li>
        ))}
      </ul>
      {c.journal.length > 8 && (
        <button type="button" className="lien-bouton" onClick={() => setTout(!tout)}>
          {tout ? 'Réduire' : 'Voir la suite'}
        </button>
      )}

      <ChangerMotDePasse ouvert={fenetre === 'mdp'} fermer={fermer} relire={relire} />
      <ChangerCodes codes={codes} fermer={fermerCodes} relire={relire} />
      <Dialogue ouvert={Boolean(secours)} fermer={fermerSecours} titre="Tes codes de secours" classe="dialogue-etroit">
        {secours && <CodesSecours codes={secours} dire={dire} />}
      </Dialogue>
    </div>
  )
}
