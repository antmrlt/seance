import { useEffect, useState } from 'react'
import { useSeance } from '../App.jsx'
import { api } from '../outils.js'
import { Bouton } from './Bouton.jsx'
import { Reglage, Squelette } from './Reglage.jsx'

const AIDE = 'Avec un VPN, qBittorrent ne passe plus que par lui. S’il se coupe, les téléchargements s’arrêtent au lieu de continuer avec ta connexion normale.'

/** Par où passent les téléchargements : le trait est coupé là où rien ne passe. */
function Trajet({ vpn, coupe }) {
  return (
    <p className={`trajet ${coupe ? 'coupe' : ''}`}>
      <span>qBittorrent</span>
      <span className="trajet-trait" aria-hidden="true" />
      {vpn && (
        <>
          <span className="invisible"> passe par </span>
          <strong>{vpn}</strong>
          <span className="trajet-trait" aria-hidden="true" />
        </>
      )}
      <span className="invisible"> vers </span>
      <span>Internet</span>
    </p>
  )
}

/** Le VPN devant qBittorrent. Réglé seulement depuis ce PC ; le VPN lui-même reste son application. */
export function Vpn({ occupe }) {
  const { agir, confirmer, etat } = useSeance()
  const docker = etat?.docker
  const [v, setV] = useState(null)
  const [envoi, setEnvoi] = useState(false)
  useEffect(() => {
    if (docker) return
    const lire = () => api('GET', 'vpn').then(setV, () => {})
    void lire()
    const m = setInterval(() => !document.hidden && void lire(), 5000)
    return () => clearInterval(m)
  }, [docker])

  if (docker)
    return (
      <Reglage titre="VPN" aide={AIDE}>
        <p className="texte-second">Avec Docker, Proton VPN se place devant qBittorrent grâce au fichier docker-compose.vpn.yml (voir le README).</p>
      </Reglage>
    )
  if (!v)
    return (
      <Reglage titre="VPN" aide={AIDE}>
        <Squelette />
      </Reglage>
    )

  const changer = async (carte, reussite) => {
    setEnvoi(true)
    await agir(async () => setV(await api('PUT', 'vpn', { carte })), reussite)
    setEnvoi(false)
  }
  const retirer = async () => {
    if (await confirmer('Ne plus passer par le VPN ?', 'Les téléchargements repartiront avec ta connexion normale : les autres pairs verront ton adresse.', 'Ne plus passer par le VPN'))
      await changer(null, 'qBittorrent utilise de nouveau ta connexion normale.')
  }
  const proton = v.cartes.find((c) => c.proton)
  const autres = v.cartes.filter((c) => !c.proton)

  const nom = v.carte && (/^pro(tonvpn|tun)/i.test(v.carte) ? 'Proton VPN' : v.carte)
  const coupe = Boolean(v.carte && v.qbittorrent && !v.connecte)

  return (
    <Reglage titre="VPN" aide={AIDE}>
      {!v.qbittorrent ? (
        <p className={occupe ? 'texte-second' : 'souci'}>{occupe ? 'qBittorrent démarre…' : `qBittorrent ne répond pas : démarre-le ou connecte-le.${nom ? ` Il reste réglé sur ${nom}.` : ''}`}</p>
      ) : (
        <>
          <Trajet vpn={nom} coupe={coupe} />
          <p className={coupe ? 'souci' : 'texte-second'}>
            {coupe ? `${nom} n’est pas connecté : rien ne se télécharge. Connecte-le dans son application.` : nom ? 'Protégé : les autres voient l’adresse du VPN, pas la tienne.' : 'Pas de VPN : les autres voient ton adresse.'}
          </p>
          {nom ? (
            <Bouton className="bouton discret petit" encours={envoi} onClick={() => void retirer()}>
              Ne plus passer par le VPN
            </Bouton>
          ) : proton ? (
            <Bouton className="bouton ambre" encours={envoi} onClick={() => changer(proton.nom, 'qBittorrent ne passe plus que par Proton VPN.')}>
              Passer par Proton VPN
            </Bouton>
          ) : (
            <ol className="vpn-etapes">
              <li>
                <a href="https://protonvpn.com/download" target="_blank" rel="noreferrer">
                  Installe Proton VPN
                </a>{' '}
                avec un abonnement payant : l’offre gratuite bloque le torrent.
              </li>
              <li>Connecte-le dans son application.</li>
              <li>Reviens ici : le bouton pour l’utiliser apparaîtra.</li>
            </ol>
          )}
          {!nom && autres.length > 0 && (
            <details className="vpn-autres">
              <summary>Utiliser un autre VPN</summary>
              <p className="texte-tertiaire">Choisis la carte réseau de ton VPN, une fois connecté, et aucune autre.</p>
              <div className="choix">
                {autres.map((c) => (
                  <button key={c.nom} type="button" className="pastille" disabled={envoi} onClick={() => changer(c.nom, `qBittorrent ne passe plus que par « ${c.nom} ».`)}>
                    {c.nom}
                  </button>
                ))}
              </div>
            </details>
          )}
        </>
      )}
    </Reglage>
  )
}
