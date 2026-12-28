import { useSeance } from '../App.jsx'
import { minuscule, S } from '../langue.js'
import { api } from '../outils.js'
import { Bouton, Roue } from './Bouton.jsx'
import { Icone } from './Icone.jsx'

const RAISONS = {
  radarr: 'la recherche et le rangement des films sont arrêtés',
  prowlarr: 'les sources sont indisponibles',
  sonarr: 'les séries sont arrêtées'
}

/** Un service en panne : le problème et sa solution sur la même ligne. Rien quand tout va bien. */
export function Alertes({ panne, page }) {
  const { etat, admin, agir, redemarre } = useSeance()
  const l = []
  const services = () => (location.hash = '#/parametres/services')
  if (redemarre) l.push({ texte: 'Séance redémarre…', calme: true })
  else if (panne) l.push({ texte: panne })
  else if (etat) {
    const s = etat.services
    const sys = etat.systeme
    // Démarrage, mise à jour, réglage… : fermé un moment, c'est normal. Une vraie panne revient ensuite.
    const change = (nom) => sys?.activites?.find((a) => a.nom === nom)
    const enTache = sys?.tache && !sys.tache.fin
    const arrete = (nom) => sys?.arretes.find((a) => a.nom === nom)
    const demarrer = (a) => ({ bouton: `Démarrer ${a.titre}`, action: () => agir(() => api('POST', `systeme/${a.nom}/demarrer`), `${a.titre} est lancé.`) })
    if (enTache && page !== 'services') l.push({ texte: `${S(sys.tache.titre)} en cours…`, bouton: 'Suivre', action: services, calme: true })
    if (sys?.manquants.length && page !== 'services') l.push({ texte: `Pas encore installé : ${sys.manquants.map(S).join(', ')}.`, bouton: 'Terminer l’installation', action: services })
    // Pendant une opération, son titre suffit ; sur la page Services, chaque programme montre déjà ce qu'il fait.
    if (!enTache && page !== 'services') for (const a of sys?.activites ?? []) l.push({ texte: `${a.titre} : ${minuscule(S(a.texte))}`, calme: true })
    for (const nom of ['radarr', 'prowlarr']) {
      if (s[nom] || change(nom)) continue
      const a = arrete(nom)
      if (a) l.push({ texte: `${a.titre} est arrêté : ${RAISONS[nom]}.`, ...demarrer(a) })
      else if (!sys?.manquants.includes(nom === 'radarr' ? 'Radarr' : 'Prowlarr')) l.push({ texte: `${nom === 'radarr' ? 'Radarr' : 'Prowlarr'} ne répond pas : ${RAISONS[nom]}.`, bouton: 'Services', action: services })
    }
    if (!s.sonarr && !change('sonarr') && arrete('sonarr')) l.push({ texte: `Sonarr est arrêté : ${RAISONS.sonarr}.`, ...demarrer(arrete('sonarr')) })
    if (s.qbittorrent === 'eteint' && !change('qbittorrent') && !sys?.manquants.includes('qBittorrent')) {
      if (etat.docker) l.push({ texte: 'qBittorrent ne répond pas : aucun téléchargement ne peut avancer.', bouton: 'Services', action: services })
      else l.push({ texte: 'qBittorrent est fermé : aucun téléchargement ne peut avancer.', bouton: 'Démarrer qBittorrent', action: () => agir(() => api('POST', 'qbittorrent/demarrer'), 'qBittorrent est lancé.') })
    }
    if (etat.vpn?.connecte === false) l.push({ texte: 'Ton VPN est coupé : rien ne se télécharge tant qu’il n’est pas reconnecté.', ...(page !== 'services' && { bouton: 'Services', action: services }) })
    if (etat.sources === 0) l.push({ texte: 'Aucune source : les films ajoutés ne pourront pas être trouvés.', bouton: 'Ajouter une source', action: () => (location.hash = '#/sources') })
  }
  if (!l.length) return null
  return (
    <div className="alertes" role="status">
      {l.map((a) => (
        <p key={a.texte} className={`alerte${a.calme ? ' calme' : ''}`}>
          {a.calme ? <Roue /> : <Icone nom="alerte" />}
          <span>{a.texte}</span>
          {admin && a.bouton && (
            <Bouton className="bouton discret petit" onClick={a.action}>
              {a.bouton}
            </Bouton>
          )}
        </p>
      ))}
    </div>
  )
}
