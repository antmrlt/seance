import { useCallback, useEffect, useState } from 'react'
import { useSeance } from '../App.jsx'
import { Dialogue } from '../composants/Dialogue.jsx'
import { MotDePasse } from '../composants/Identite.jsx'
import { LOCALE } from '../langue.js'
import { api } from '../outils.js'

const moment = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

/** Où vont les films que ce compte demande. */
function Droit({ valeur, changer, appareilPossible }) {
  return (
    <div className="champ">
      Ses téléchargements
      <div className="segment" role="group" aria-label="Ses téléchargements">
        <button type="button" aria-pressed={valeur === 'serveur'} onClick={() => changer('serveur')}>
          Sur le serveur
        </button>
        <button type="button" aria-pressed={valeur === 'appareil'} disabled={!appareilPossible} onClick={() => changer('appareil')}>
          Sur son appareil
        </button>
      </div>
      <small>
        {valeur === 'appareil'
          ? 'Le serveur télécharge le film, l’envoie à son navigateur, puis le supprime. Ce qui était déjà sur le serveur y reste.'
          : 'Ce qu’il ajoute reste sur le serveur, pour tout le monde. Il peut aussi choisir « Télécharger ici », film par film.'}
        {!appareilPossible && ' « Sur son appareil » demande Séance en Docker.'}
      </small>
    </div>
  )
}

/** ouvert : { compte } pour un compte existant, {} pour un nouveau. */
function Fenetre({ ouvert, fermer, relire, appareilPossible }) {
  const { agir } = useSeance()
  const [v, setV] = useState({ nom: '', motDePasse: '', droit: 'serveur' })
  const [envoi, setEnvoi] = useState(false)
  const compte = ouvert?.compte
  useEffect(() => setV({ nom: '', motDePasse: '', droit: compte?.droit ?? 'serveur' }), [ouvert, compte])
  const envoyer = async (e) => {
    e.preventDefault()
    setEnvoi(true)
    const ok = await agir(
      async () => {
        if (compte) await api('PUT', `comptes/${compte.id}`, { droit: v.droit, motDePasse: v.motDePasse || undefined })
        else await api('POST', 'comptes', v)
        await relire()
      },
      compte ? 'Compte modifié.' : 'Compte ajouté.'
    )
    setEnvoi(false)
    if (ok) fermer()
  }
  return (
    <Dialogue ouvert={Boolean(ouvert)} fermer={fermer} titre={compte ? 'Modifier le compte' : 'Ajouter un compte'} classe="dialogue-etroit">
      <form onSubmit={envoyer}>
        {compte ? (
          <p className="texte-second">{compte.nom}</p>
        ) : (
          <label className="champ">
            Nom
            <input autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={30} required autoFocus value={v.nom} onChange={(e) => setV({ ...v, nom: e.target.value })} />
          </label>
        )}
        <Droit valeur={v.droit} changer={(droit) => setV({ ...v, droit })} appareilPossible={appareilPossible} />
        <MotDePasse
          titre={compte ? 'Nouveau mot de passe (facultatif)' : 'Mot de passe'}
          nouveau
          required={!compte}
          valeur={v.motDePasse}
          changer={(motDePasse) => setV({ ...v, motDePasse })}
          aide={compte ? 'S’il l’a oublié. Il sera déconnecté partout, et son code du téléphone et ses clés d’accès seront retirés.' : '12 caractères au moins. Donne-le-lui : il pourra le changer.'}
        />
        <div className="boutons">
          <button type="submit" className="bouton ambre" disabled={envoi || (!compte && (!v.nom.trim() || !v.motDePasse))}>
            {envoi ? 'Un instant…' : compte ? 'Enregistrer' : 'Ajouter'}
          </button>
        </div>
      </form>
    </Dialogue>
  )
}

/** Les comptes, pour l'administrateur : qui entre, et où vont ses téléchargements. */
export function Comptes() {
  const { agir, confirmer } = useSeance()
  const [l, setL] = useState(null)
  const [erreur, setErreur] = useState('')
  const [fenetre, setFenetre] = useState(null)
  const relire = useCallback(() => api('GET', 'comptes').then((x) => (setL(x), setErreur('')), (e) => setErreur(e.message)), [])
  useEffect(() => void relire(), [relire])
  const fermer = useCallback(() => setFenetre(null), [])
  const retirer = (c) =>
    agir(async () => {
      if (!(await confirmer(`Retirer le compte ${c.nom} ?`, 'Il est déconnecté partout et ne peut plus entrer. Ce qu’il a demandé reste sur le serveur.', 'Retirer'))) return false
      await api('DELETE', `comptes/${c.id}`)
      await relire()
    }, 'Compte retiré.')
  if (!l) return <p className={erreur ? 'souci' : 'texte-second'}>{erreur || 'Chargement…'}</p>
  return (
    <section>
      <div className="ecran-tete">
        <h2>Comptes</h2>
        <button type="button" className="bouton ambre" onClick={() => setFenetre({})}>
          Ajouter un compte
        </button>
      </div>
      <p className="texte-second ecran-intro">Seul l’administrateur touche aux réglages, aux sources et aux comptes. Les autres cherchent, demandent et téléchargent.</p>
      <ul className="sources">
        {l.comptes.map((c) => (
          <li key={c.id} className="source service">
            <div className="service-texte">
              <h3>
                {c.nom}
                {c.ici && <span className="service-etat marche">Toi</span>}
              </h3>
              <p className="texte-second">
                {c.admin ? 'Administrateur' : c.droit === 'appareil' ? 'Télécharge sur son appareil' : 'Télécharge sur le serveur'}
                {' · '}
                {c.vu ? `vu le ${moment.format(c.vu)}` : 'jamais connecté'}
              </p>
            </div>
            {!c.admin && (
              <div className="source-actions">
                <button type="button" className="bouton discret petit" onClick={() => setFenetre({ compte: c })}>
                  Modifier
                </button>
                <button type="button" className="bouton discret danger petit" onClick={() => retirer(c)}>
                  Retirer
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      <Fenetre ouvert={fenetre} fermer={fermer} relire={relire} appareilPossible={l.appareilPossible} />
    </section>
  )
}
