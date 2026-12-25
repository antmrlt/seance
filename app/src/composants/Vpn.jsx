import { useEffect, useState } from 'react'
import { useSeance } from '../App.jsx'
import { api } from '../outils.js'
import { Bouton } from './Bouton.jsx'

function Bloc({ etat, marche, children, actions }) {
  return (
    <ul className="sources">
      <li className="source service">
        <div className="service-texte">
          <h3>
            VPN {etat && <span className={`service-etat ${marche ? 'marche' : ''}`}>{etat}</span>}
          </h3>
          {children}
        </div>
        {actions && <div className="source-actions">{actions}</div>}
      </li>
    </ul>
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
      <Bloc>
        <p className="texte-second">Avec Docker, Proton VPN se place devant qBittorrent grâce au fichier docker-compose.vpn.yml (voir le README).</p>
      </Bloc>
    )
  if (!v) return null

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

  return (
    <Bloc
      etat={!v.carte ? 'Non utilisé' : !v.qbittorrent ? 'En attente de qBittorrent' : v.connecte ? 'Protégé' : 'Coupé'}
      marche={v.connecte}
      actions={
        v.carte ? (
          <Bouton className="bouton discret petit" encours={envoi} disabled={!v.qbittorrent} onClick={() => void retirer()}>
            Ne plus passer par le VPN
          </Bouton>
        ) : (
          proton && (
            <Bouton className="bouton ambre petit" encours={envoi} onClick={() => changer(proton.nom, 'qBittorrent ne passe plus que par Proton VPN.')}>
              Passer par Proton VPN
            </Bouton>
          )
        )
      }
    >
      <p className="texte-second">qBittorrent ne télécharge qu’à travers ton VPN. S’il se coupe, tout s’arrête au lieu de passer par ta connexion normale.</p>
      {v.carte && <p className="texte-tertiaire">Carte utilisée : {v.carte}</p>}
      {!v.qbittorrent && !occupe && <p className="souci">qBittorrent ne répond pas : démarre-le ou connecte-le.</p>}
      {v.carte && v.qbittorrent && !v.connecte && <p className="souci">Le VPN n’est pas connecté : rien ne se télécharge. Connecte-le dans son application.</p>}
      {!v.carte && v.qbittorrent && !proton && <p className="texte-tertiaire">Connecte Proton VPN : le bouton apparaîtra ici.</p>}
      {!v.carte && (
        <p className="texte-tertiaire">
          Il faut un abonnement Proton payant, l’offre gratuite bloque le torrent.{' '}
          <a href="https://protonvpn.com/download" target="_blank" rel="noreferrer">
            Télécharger Proton VPN
          </a>
        </p>
      )}
      {!v.carte && autres.length > 0 && (
        <details className="vpn-autres">
          <summary>Utiliser un autre VPN</summary>
          <p className="texte-tertiaire">Choisis la carte de ton VPN, connecté, et aucune autre.</p>
          <div className="choix">
            {autres.map((c) => (
              <button key={c.nom} type="button" className="pastille" disabled={envoi} onClick={() => changer(c.nom, `qBittorrent ne passe plus que par « ${c.nom} ».`)}>
                {c.nom}
              </button>
            ))}
          </div>
        </details>
      )}
    </Bloc>
  )
}
