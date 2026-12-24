import { useSeance } from '../App.jsx'
import { api } from '../outils.js'
import { Icone } from './Icone.jsx'

const RAISONS = {
  radarr: 'la recherche et le rangement des films sont arrêtés',
  prowlarr: 'les sources sont indisponibles',
  sonarr: 'les séries sont arrêtées'
}

/** Un service en panne : le problème et sa solution sur la même ligne. Rien quand tout va bien. */
export function Alertes({ panne, page }) {
  const { etat, agir } = useSeance()
  const l = []
  const services = () => (location.hash = '#/services')
  if (panne) l.push({ texte: panne })
  else if (etat) {
    const s = etat.services
    const sys = etat.systeme
    const arrete = (nom) => sys?.arretes.find((a) => a.nom === nom)
    const demarrer = (a) => ({ bouton: `Démarrer ${a.titre}`, action: () => agir(() => api('POST', `systeme/${a.nom}/demarrer`), `${a.titre} est lancé.`) })
    if (sys?.tache && !sys.tache.fin && page !== 'services') l.push({ texte: `${sys.tache.titre} en cours…`, bouton: 'Suivre', action: services, calme: true })
    if (sys?.manquants.length && page !== 'services') l.push({ texte: `Pas encore installé : ${sys.manquants.join(', ')}.`, bouton: 'Terminer l’installation', action: services })
    for (const nom of ['radarr', 'prowlarr']) {
      if (s[nom]) continue
      const a = arrete(nom)
      if (a) l.push({ texte: `${a.titre} est arrêté : ${RAISONS[nom]}.`, ...demarrer(a) })
      else if (!sys?.manquants.includes(nom === 'radarr' ? 'Radarr' : 'Prowlarr')) l.push({ texte: `${nom === 'radarr' ? 'Radarr' : 'Prowlarr'} ne répond pas : ${RAISONS[nom]}.`, bouton: 'Services', action: services })
    }
    if (!s.sonarr && arrete('sonarr')) l.push({ texte: `Sonarr est arrêté : ${RAISONS.sonarr}.`, ...demarrer(arrete('sonarr')) })
    if (s.qbittorrent === 'eteint' && !sys?.manquants.includes('qBittorrent')) {
      if (etat.docker) l.push({ texte: 'qBittorrent ne répond pas : aucun téléchargement ne peut avancer.', bouton: 'Services', action: services })
      else l.push({ texte: 'qBittorrent est fermé : aucun téléchargement ne peut avancer.', bouton: 'Démarrer qBittorrent', action: () => agir(() => api('POST', 'qbittorrent/demarrer'), 'qBittorrent démarre.') })
    }
    if (etat.vpn?.connecte === false) l.push({ texte: 'Ton VPN est coupé : rien ne se télécharge tant qu’il n’est pas reconnecté.', ...(page !== 'services' && { bouton: 'Services', action: services }) })
    if (etat.sources === 0) l.push({ texte: 'Aucune source : les films ajoutés ne pourront pas être trouvés.', bouton: 'Ajouter une source', action: () => (location.hash = '#/sources') })
  }
  if (!l.length) return null
  return (
    <div className="alertes" role="status">
      {l.map((a) => (
        <p key={a.texte} className={`alerte${a.calme ? ' calme' : ''}`}>
          {a.calme ? <span className="point-vivant" aria-hidden="true" /> : <Icone nom="alerte" />}
          <span>{a.texte}</span>
          {a.bouton && (
            <button type="button" className="bouton discret petit" onClick={a.action}>
              {a.bouton}
            </button>
          )}
        </p>
      ))}
    </div>
  )
}
