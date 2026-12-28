import { useEffect, useState } from 'react'
import { useSeance } from '../App.jsx'
import { actif, choisir, surAppareil } from '../livraisons.js'
import { accord, api, debit, taille } from '../outils.js'
import { Bouton } from './Bouton.jsx'
import { ConnexionQb } from './ConnexionQb.jsx'

export const LIMITES = [
  [0, 'Illimitée'],
  [10485760, '10'],
  [5242880, '5'],
  [2097152, '2'],
  [1048576, '1']
]

/** Vitesse maximale, en boutons : un clic suffit. */
export function ChoixVitesse() {
  const { etat, agir } = useSeance()
  if (!etat?.vitesse) return null
  const actuelle = etat.vitesse.limite
  const connue = LIMITES.some(([v]) => v === actuelle)
  return (
    <div className="vitesses" role="group" aria-label="Vitesse maximale">
      {LIMITES.map(([v, nom]) => (
        <button key={v} type="button" className="pastille" aria-pressed={actuelle === v} aria-label={v ? `${nom} Mo/s` : nom} onClick={() => agir(() => api('POST', 'vitesse', { limite: v }), 'Vitesse maximale modifiée.')}>
          {nom}
        </button>
      ))}
      {!connue && <span className="texte-second">{debit(actuelle)}</span>}
    </div>
  )
}

/** Docker seulement : propre à cet appareil, comme la qualité préférée. */
export function SurCetAppareil() {
  const { etat } = useSeance()
  const [oui, setOui] = useState(() => actif(etat))
  if (surAppareil(etat)) return <p className="texte-second">Ce que tu demandes arrive ici dès que c’est prêt, puis disparaît du serveur. Garde Séance ouverte dans ce navigateur, ou rouvre-la plus tard.</p>
  return (
    <label className="interrupteur">
      <input
        type="checkbox"
        role="switch"
        checked={oui}
        onChange={(e) => {
          choisir(e.target.checked)
          setOui(e.target.checked)
        }}
      />
      <span>
        Enregistrer sur cet appareil dès que c’est prêt
        <small>Ce que tu demandes depuis ce navigateur, sous-titres compris.</small>
      </span>
    </label>
  )
}

/** Les noms des fichiers : le titre seul, et en français si on veut. Radarr renomme tout ce qui existe déjà. */
export function Noms() {
  const { etat, agir, confirmer } = useSeance()
  const [noms, setNoms] = useState(null)
  useEffect(() => {
    api('GET', 'reglages/noms').then(setNoms, () => setNoms(false))
  }, [])
  if (noms === false) return <p className="texte-second">Radarr ne répond pas.</p>
  if (!noms) return <p className="texte-second">Chargement…</p>
  const exemple = etat?.films?.find((f) => f.etat === 'pret')
  const nombre = etat?.films?.filter((f) => f.etat === 'pret').length ?? 0
  const changer = (nouveau) =>
    agir(async () => {
      const langue = nouveau.francais !== noms.francais
      const texte = langue
        ? `Radarr va relire les titres ${nouveau.francais ? 'en français' : 'dans leur langue d’origine'}, puis renommer les dossiers et les fichiers de tes films. Ça peut prendre quelques minutes.`
        : `Radarr va renommer les fichiers de tes ${nombre} films prêts. Les films eux-mêmes ne changent pas.`
      if (!(await confirmer('Renommer tes films ?', texte, 'Renommer'))) return false
      await api('PUT', 'reglages/noms', nouveau)
      setNoms(nouveau)
    }, 'Radarr renomme tes films.')
  return (
    <div className="noms">
      <label className="interrupteur">
        <input type="checkbox" role="switch" checked={noms.renommer} onChange={(e) => changer({ ...noms, renommer: e.target.checked })} />
        <span>
          Titre seulement
          <small>{exemple ? `${exemple.titre}.mkv` : 'Le Titre.mkv'}</small>
        </span>
      </label>
      <label className="interrupteur">
        <input type="checkbox" role="switch" checked={noms.francais} onChange={(e) => changer({ ...noms, francais: e.target.checked })} />
        <span>
          Titres en français
          <small>Dans Séance et dans les noms de fichiers</small>
        </span>
      </label>
    </div>
  )
}

/** La place qui reste, et de quoi en regagner. */
export function EspaceDisque() {
  const { etat, agir, confirmer } = useSeance()
  const { disque: d, menage: m } = etat
  const menage = () =>
    agir(async () => {
      const noms = m.elements.map((e) => `${e.nom} (${taille(e.taille)})`).join(', ')
      if (!(await confirmer(`Supprimer ${accord(m.elements.length, 'téléchargement terminé', 'téléchargements terminés')} ?`, `Déjà rangés dans tes films, ils ne servent plus qu’au partage, qui s’arrêtera. Tes films ne sont pas touchés. Concerne : ${noms}.`, 'Supprimer'))) return false
      await api('POST', 'menage', { hashes: m.elements.map((e) => e.hash) })
    }, 'Téléchargements terminés supprimés.')
  const regler = (auto) =>
    agir(async () => {
      if (auto && !(await confirmer('Supprimer les téléchargements une fois rangés ?', 'Quelques minutes après le rangement, Séance les retire de qBittorrent, et le partage s’arrête. Ceux déjà rangés sont concernés aussi. Tes films et tes séries ne sont pas touchés.', 'Activer'))) return false
      await api('PUT', 'menage', { auto })
    }, auto ? 'Suppression automatique activée.' : 'Suppression automatique désactivée.')
  return (
    <>
      {d ? (
        <div>
          <p className="texte-fort">
            {taille(d.libre)} libres <span className="texte-second">sur {taille(d.total)}</span>
          </p>
          <div className="jauge" role="meter" aria-label="Espace disque occupé" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((1 - d.libre / d.total) * 100)}>
            <span style={{ width: `${(1 - d.libre / d.total) * 100}%` }} className={d.libre / d.total < 0.1 ? 'presque-plein' : ''} />
          </div>
        </div>
      ) : (
        <p className="texte-second">Espace disque inconnu.</p>
      )}
      {m.nombre > 0 && (
        <button type="button" className="bouton discret" onClick={menage}>
          Libérer {taille(m.taille)}
        </button>
      )}
      <label className="interrupteur">
        <input type="checkbox" role="switch" checked={m.auto} onChange={(e) => regler(e.target.checked)} />
        <span>
          Supprimer les téléchargements une fois rangés
          <small>Sans partage ensuite. Certains sites privés exigent de partager.</small>
        </span>
      </label>
    </>
  )
}

/** qBittorrent ne répond pas : le démarrer, ou s'y connecter. */
export function QBittorrent() {
  const { etat, agir } = useSeance()
  const [connexion, setConnexion] = useState(false)
  if (etat.services.qbittorrent === 'eteint' && etat.docker) return <p className="texte-second">Docker le relance seul ; sinon : docker compose restart qbittorrent.</p>
  if (etat.services.qbittorrent === 'eteint')
    return (
      <Bouton className="bouton discret" encours={Boolean(etat.systeme?.activites?.some((a) => a.nom === 'qbittorrent'))} onClick={() => agir(() => api('POST', 'qbittorrent/demarrer'), 'qBittorrent est lancé.')}>
        Démarrer qBittorrent
      </Bouton>
    )
  return (
    <>
      <button type="button" className="bouton discret" onClick={() => setConnexion(true)}>
        Connecter qBittorrent
      </button>
      <ConnexionQb ouvert={connexion} fermer={() => setConnexion(false)} />
    </>
  )
}
