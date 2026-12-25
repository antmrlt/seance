import { useEffect, useState } from 'react'
import { useSeance } from '../App.jsx'
import { actif, choisir } from '../livraisons.js'
import { accord, api, debit, taille } from '../outils.js'
import { Bouton } from './Bouton.jsx'
import { ConnexionQb } from './ConnexionQb.jsx'
import { Langues } from './Langues.jsx'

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

/** Une ligne sur les programmes derrière Séance : le plus important d'abord. */
function resumeServices(s, docker) {
  if (!s) return 'qBittorrent, Prowlarr, Radarr, Sonarr et les sous-titres.'
  if (s.tache && !s.tache.fin) return `${s.tache.titre} en cours…`
  if (s.activites?.length) return s.activites.map((a) => `${a.titre} : ${a.texte.toLowerCase()}`).join(' ')
  if (s.manquants.length) return `Pas encore installé : ${s.manquants.join(', ')}.`
  if (s.arretes.length) return `Arrêté : ${s.arretes.map((a) => a.titre).join(', ')}.`
  if (docker) return 'Gérés par Docker.'
  if (s.misesAJour) return accord(s.misesAJour, 'mise à jour disponible', 'mises à jour disponibles') + '.'
  return 'Tout est installé, à jour et lancé.'
}

/** Docker seulement : propre à cet appareil, comme la qualité préférée. */
function SurCetAppareil() {
  const { etat } = useSeance()
  const [oui, setOui] = useState(() => actif(etat))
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
function Noms() {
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

export function Reglages() {
  const { etat, agir, confirmer, avecCompte, quitter } = useSeance()
  const [connexion, setConnexion] = useState(false)
  if (!etat) return <div className="reglages" role="dialog" aria-label="Réglages"><p className="texte-second">Chargement…</p></div>
  const { disque: d, menage: m } = etat
  const qb = etat.services.qbittorrent

  const menage = () =>
    agir(async () => {
      const noms = m.elements.map((e) => `${e.nom} (${taille(e.taille)})`).join(', ')
      if (!(await confirmer(`Supprimer ${accord(m.elements.length, 'téléchargement terminé', 'téléchargements terminés')} ?`, `Déjà rangés dans tes films, ils ne servent plus qu’au partage, qui s’arrêtera. Tes films ne sont pas touchés. Concerne : ${noms}.`, 'Supprimer'))) return false
      await api('POST', 'menage', { hashes: m.elements.map((e) => e.hash) })
    }, 'Téléchargements terminés supprimés.')

  return (
    <div className="reglages" role="dialog" aria-label="Réglages">
      <div className="reglages-colonne">
        <section>
          <h2 className="sur-titre">Vitesse maximale</h2>
          {etat.vitesse ? <ChoixVitesse /> : <p className="texte-second">Connecte qBittorrent pour régler la vitesse.</p>}
        </section>
        <section>
          <h2 className="sur-titre">Espace disque</h2>
          {d ? (
            <>
              <p className="texte-fort">{taille(d.libre)} libres <span className="texte-second">sur {taille(d.total)}</span></p>
              <div className="jauge" role="meter" aria-label="Espace disque occupé" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((1 - d.libre / d.total) * 100)}>
                <span style={{ width: `${(1 - d.libre / d.total) * 100}%` }} className={d.libre / d.total < 0.1 ? 'presque-plein' : ''} />
              </div>
            </>
          ) : (
            <p className="texte-second">Espace disque inconnu.</p>
          )}
          {m.nombre > 0 && (
            <button type="button" className="bouton discret large" onClick={menage}>
              Libérer {taille(m.taille)}
            </button>
          )}
        </section>
        {etat.docker && (
          <section>
            <h2 className="sur-titre">Sur cet appareil</h2>
            <SurCetAppareil />
          </section>
        )}
        <section>
          <h2 className="sur-titre">Noms des fichiers</h2>
          <Noms />
        </section>
        <section>
          <h2 className="sur-titre">Services</h2>
          <p className="texte-second">{resumeServices(etat.systeme, etat.docker)}</p>
          <a className="bouton discret large" href="#/services">
            Gérer les services
          </a>
        </section>
        {qb !== 'ok' && (
          <section>
            <h2 className="sur-titre">qBittorrent</h2>
            {qb === 'eteint' && etat.docker ? (
              <p className="texte-second">qBittorrent ne répond pas. Docker le relance seul ; sinon : docker compose restart qbittorrent.</p>
            ) : qb === 'eteint' ? (
              <Bouton className="bouton discret large" encours={Boolean(etat.systeme?.activites?.some((a) => a.nom === 'qbittorrent'))} onClick={() => agir(() => api('POST', 'qbittorrent/demarrer'), 'qBittorrent est lancé.')}>
                Démarrer qBittorrent
              </Bouton>
            ) : (
              <button type="button" className="bouton discret large" onClick={() => setConnexion(true)}>
                Connecter qBittorrent
              </button>
            )}
          </section>
        )}
        {avecCompte && (
          <section>
            <h2 className="sur-titre">Compte</h2>
            <div className="reglages-compte">
              <a className="bouton discret" href="#/compte">
                Sécurité
              </a>
              <button type="button" className="bouton discret" onClick={quitter}>
                Se déconnecter
              </button>
            </div>
          </section>
        )}
      </div>
      <div className="reglages-colonne">
        <section>
          <h2 className="sur-titre">Langues</h2>
          <Langues />
        </section>
      </div>
      <ConnexionQb ouvert={connexion} fermer={() => setConnexion(false)} />
    </div>
  )
}
