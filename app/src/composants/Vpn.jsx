import { useEffect, useState } from 'react'
import { useSeance } from '../App.jsx'
import { api } from '../outils.js'
import { Bouton } from './Bouton.jsx'
import { Chemin, CheminFantome, Partie } from './Chemin.jsx'

const AIDE = 'Avec un VPN, qBittorrent ne passe plus que par lui. S’il se coupe, les téléchargements s’arrêtent au lieu de continuer avec ta connexion normale.'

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

  if (docker) return <Partie titre="VPN" texte="Avec Docker, Proton VPN se place devant qBittorrent grâce au fichier docker-compose.vpn.yml (voir le README)." />
  if (!v)
    return (
      <Partie titre="VPN" texte={AIDE}>
        <CheminFantome />
      </Partie>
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
  const eteint = !v.qbittorrent
  const coupe = Boolean(nom && !eteint && !v.connecte)
  const passe = !eteint && !coupe && etat?.vitesse?.actuelle > 0 ? 'actif' : ''

  const texte = eteint
    ? occupe
      ? 'qBittorrent démarre…'
      : `qBittorrent ne répond pas : démarre-le ou connecte-le.${nom ? ` Il reste réglé sur ${nom}.` : ''}`
    : coupe
      ? `${nom} n’est pas connecté : rien ne se télécharge. Connecte-le dans son application.`
      : nom
        ? 'Protégé : les autres voient l’adresse du VPN, pas la tienne.'
        : 'Pas de VPN : les autres voient ton adresse.'
  const action = eteint ? null : nom ? (
    <Bouton className="bouton discret petit" encours={envoi} onClick={() => void retirer()}>
      Ne plus passer par le VPN
    </Bouton>
  ) : proton ? (
    <Bouton className="bouton ambre" encours={envoi} onClick={() => changer(proton.nom, 'qBittorrent ne passe plus que par Proton VPN.')}>
      Passer par Proton VPN
    </Bouton>
  ) : null
  const milieu = !nom
    ? { icone: 'maison', nom: 'Ta connexion', detail: 'Ton adresse est visible' }
    : coupe
      ? { icone: 'bouclier-coupe', nom, detail: 'Coupé', ton: 'mal' }
      : { icone: 'bouclier', nom, detail: eteint ? '' : 'Ton adresse est cachée', ton: eteint ? 'eteint' : 'sur' }

  return (
    <Partie titre="VPN" texte={texte} souci={coupe || (eteint && !occupe)} action={action}>
      <Chemin
        points={[
          { icone: 'telecharger', nom: 'qBittorrent', detail: eteint ? (occupe ? 'Démarrage…' : 'Ne répond pas') : coupe ? 'En attente du VPN' : 'Télécharge tes films', ton: eteint && !occupe ? 'mal' : '' },
          milieu,
          { icone: 'monde', nom: 'Internet', detail: 'Les autres pairs', ton: eteint || coupe ? 'eteint' : '' }
        ]}
        traits={eteint ? ['eteint', 'eteint'] : coupe ? ['coupe', 'eteint'] : [passe, passe]}
      />
      {!eteint && !nom && !proton && (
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
      {!eteint && !nom && autres.length > 0 && (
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
      <p className="texte-tertiaire">{AIDE}</p>
    </Partie>
  )
}
