import { useEffect, useMemo, useRef, useState } from 'react'
import { useSeance } from '../App.jsx'
import { S } from '../langue.js'
import { accord, api, debit, entier, taille } from '../outils.js'
import { dessiner, voisins } from '../schema.js'
import { Bouton } from './Bouton.jsx'
import { Squelette } from './Reglage.jsx'

const SERVICES = ['#/parametres/services', 'Voir les services']

/** Chaque élément : son nom, son rôle, ce qu'il fait, où il se règle. */
const ELEMENTS = {
  toi: ['Toi', 'PC ou téléphone', 'Tu ouvres Séance dans ton navigateur, sur ce PC ou depuis un autre appareil, et tu choisis un film ou une série.', ['#/parametres/reseau', 'Régler les appareils']],
  seance: ['Séance', 'Le seul écran', 'Reçoit ta demande et la confie à Radarr pour un film, à Sonarr pour une série. Séance surveille aussi les autres programmes.', SERVICES],
  radarr: ['Radarr', 'Les films', 'Demande à Prowlarr de chercher le film, choisit une version selon tes réglages, l’envoie à qBittorrent, puis range et renomme le fichier.', SERVICES],
  sonarr: ['Sonarr', 'Les séries', 'Fait comme Radarr pour les séries, et guette les nouveaux épisodes des saisons que tu suis.', SERVICES],
  prowlarr: ['Prowlarr', 'La recherche', 'Interroge toutes tes sources à la demande de Radarr ou Sonarr, et leur rend les versions trouvées.', ['#/sources', 'Voir mes sources']],
  qbittorrent: ['qBittorrent', 'Le téléchargement', 'Télécharge la version que Radarr ou Sonarr a choisie.', ['#/arrivees', 'Voir les arrivées']],
  vpn: ['VPN', 'Le passage protégé', 'Cache ton adresse pendant les téléchargements. S’il se coupe, qBittorrent s’arrête au lieu de passer par ta connexion normale.', ['#/parametres/reseau', 'Régler le VPN']],
  internet: ['Internet', 'Tes sources', 'Les sites où Prowlarr cherche, et les partages d’où viennent les fichiers.', ['#/sources', 'Voir mes sources']],
  disque: ['Disque', 'Films et séries', 'Tes films et tes séries, un dossier par titre.', ['#/', 'Voir la bibliothèque']],
  sousTitres: ['Sous-titres', 'SRT Merger', 'Une fois le fichier rangé, trouve les sous-titres dans tes langues, les cale sur la voix et les ajoute.', ['#/parametres/langues', 'Régler les langues']]
}

/** Où en est chacun : { texte, mal, demarrer }. */
function etats(e) {
  const sys = e.systeme
  const programme = (nom, marche) => {
    const change = sys?.activites?.find((a) => a.nom === nom)
    if (change) return { texte: S(change.texte) }
    if (marche) return { texte: 'En marche' }
    if (sys?.manquants?.includes(ELEMENTS[nom][0])) return { texte: 'Pas installé', mal: true }
    if (sys?.arretes?.some((a) => a.nom === nom)) return { texte: 'Arrêté', mal: true, demarrer: true }
    return { texte: 'Ne répond pas', mal: true }
  }
  return {
    seance: { texte: 'En marche' },
    radarr: programme('radarr', e.services.radarr),
    sonarr: programme('sonarr', e.services.sonarr),
    prowlarr: programme('prowlarr', e.services.prowlarr),
    qbittorrent: programme('qbittorrent', e.services.qbittorrent !== 'eteint'),
    vpn: !e.vpn ? { texte: e.docker ? 'Réglé avec Docker' : 'Pas de VPN' } : e.vpn.connecte === false ? { texte: 'Coupé', mal: true } : e.vpn.connecte ? { texte: 'Connecté' } : {},
    internet: e.sources === null ? {} : { texte: accord(e.sources, 'source', 'sources', entier(e.sources)), mal: e.sources === 0 },
    disque: e.disque ? { texte: `${taille(e.disque.libre)} libres` } : {}
  }
}

/** Les programmes et leurs liens. Toucher un élément allume les siens et dit ce qu'il fait. */
export function Schema() {
  const { etat, agir } = useSeance()
  const [choix, setChoix] = useState('radarr')
  const [largeur, setLargeur] = useState(0)
  const cadre = useRef(null)
  const pret = Boolean(etat)
  useEffect(() => {
    if (!pret) return
    const o = new ResizeObserver(([e]) => setLargeur(Math.floor(e.contentRect.width)))
    o.observe(cadre.current)
    return () => o.disconnect()
  }, [pret])
  const plan = useMemo(() => (largeur ? dessiner(largeur) : null), [largeur])
  if (!etat) return <Squelette />

  const ou = etats(etat)
  const lies = voisins(choix)
  const debitActuel = etat.vitesse?.actuelle ?? 0
  const teinte = ({ de, vers }) => {
    const telecharge = de === 'qbittorrent' || de === 'vpn'
    if (telecharge && ou.vpn.mal && vers !== 'disque') return 'coupe'
    if (de === choix || vers === choix) return 'lie'
    return telecharge && debitActuel > 0 ? 'actif' : ''
  }
  // Les traits allumés passent au-dessus des autres.
  const rang = { '': 0, actif: 1, coupe: 2, lie: 3 }
  const traits = plan?.traits.map((t) => ({ ...t, ton: teinte(t) })).sort((a, b) => rang[a.ton] - rang[b.ton])
  const [nom, , texte, [adresse, action]] = ELEMENTS[choix]
  const sien = ou[choix] ?? {}
  return (
    <>
      <p className="texte-second ecran-intro">Le chemin de ta demande, du choix du titre au fichier rangé. Touche un élément pour voir ses liens.</p>
      <div ref={cadre} className="schema" role="group" aria-label="Schéma" style={{ height: plan?.hauteur }}>
        {plan && (
          <svg width={largeur} height={plan.hauteur} aria-hidden="true">
            <defs>
              <marker id="schema-pointe" orient="auto" markerWidth="8" markerHeight="8" refX="7" refY="4" markerUnits="userSpaceOnUse">
                <path d="M0 0 8 4 0 8Z" />
              </marker>
            </defs>
            {traits.map((t) => (
              <polyline key={`${t.de}-${t.vers}`} className={t.ton} points={t.points.join(' ')} markerEnd="url(#schema-pointe)" />
            ))}
          </svg>
        )}
        {plan &&
          Object.entries(plan.boites).map(([k, b]) => (
            <button
              key={k}
              type="button"
              className={`schema-boite${ou[k]?.mal ? ' mal' : ''}${lies.has(k) ? ' liee' : ''}`}
              aria-pressed={choix === k}
              onClick={() => setChoix(k)}
              style={{ left: b.x, top: b.y, width: b.l, height: b.h }}
            >
              <strong>{ELEMENTS[k][0]}</strong>
              <span>{ou[k]?.mal ? ou[k].texte : ELEMENTS[k][1]}</span>
            </button>
          ))}
      </div>
      <section className="schema-detail" aria-live="polite">
        <div>
          <h3>
            {nom} {sien.texte && <span className={sien.mal ? 'souci' : 'texte-tertiaire'}>{sien.texte}</span>}
          </h3>
          <p className="texte-second">{texte}</p>
          {choix === 'qbittorrent' && debitActuel > 0 && <p className="texte-tertiaire">{debit(debitActuel)}</p>}
        </div>
        <div className="source-actions">
          {sien.demarrer && (
            <Bouton className="bouton ambre petit" onClick={() => agir(() => api('POST', `systeme/${choix}/demarrer`), `${nom} est lancé.`)}>
              Démarrer
            </Bouton>
          )}
          <a className="bouton discret petit" href={adresse}>
            {action}
          </a>
        </div>
      </section>
    </>
  )
}
