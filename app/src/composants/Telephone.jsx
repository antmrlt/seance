import { useEffect, useState } from 'react'
import { useSeance } from '../App.jsx'
import { accord, api } from '../outils.js'
import { Bouton, Roue } from './Bouton.jsx'
import { Chemin, CheminFantome, Partie } from './Chemin.jsx'
import { Qr } from './Identite.jsx'

/** Ouvrir Séance depuis un téléphone ou un autre PC, sur le même réseau. Réglé seulement depuis ce PC. */
export function Telephone() {
  const { agir, confirmer, etat } = useSeance()
  const docker = etat?.docker
  const [a, setA] = useState(null)
  /** Ce qu'on vient de demander : 'activer', 'couper' ou 'code'. */
  const [envoi, setEnvoi] = useState('')
  useEffect(() => {
    const lire = () => api('GET', 'acces').then(setA, () => {})
    void lire()
    const m = setInterval(() => !document.hidden && void lire(), 5000)
    return () => clearInterval(m)
  }, [])
  const aide = `Ouvre Séance sur ton téléphone ou un autre PC, sur le même réseau que ${docker ? 'le serveur' : 'ce PC'}, pour ajouter des films ou les télécharger.`
  if (!a)
    return (
      <Partie titre="Autres appareils" texte={aide}>
        <CheminFantome />
      </Partie>
    )

  const faire = async (quoi, action, reussite) => {
    setEnvoi(quoi)
    await agir(async () => setA(await action()), reussite)
    setEnvoi('')
  }
  const basculer = () => faire(a.actif ? 'couper' : 'activer', () => api('PUT', 'acces', { actif: !a.actif }), a.actif ? 'Accès coupé.' : 'Accès activé.')
  const change = envoi === 'activer' || envoi === 'couper'
  const nouveauCode = async () => {
    if (await confirmer('Changer le code ?', 'Les téléphones déjà connectés devront saisir le nouveau code.', 'Changer le code')) await faire('code', () => api('POST', 'acces/code'), 'Code changé.')
  }

  const adresse = a.actif ? (a.nom ?? a.adresses[0]) : null
  const autres = a.actif ? a.adresses.filter((x) => x !== adresse) : []
  // En chiffres, l'adresse marche sur tous les téléphones ; une box donne presque toujours du 192.168.
  const aScanner = a.actif ? (a.adresses.find((x) => x.startsWith('http://192.168.')) ?? a.adresses[0] ?? a.nom) : null
  const bloque = a.actif && (!a.enEcoute || a.reseauPublic)

  return (
    <Partie
      titre="Autres appareils"
      texte={aide}
      action={
        <label className="bascule">
          <span className={`service-etat ${change ? 'change' : ''}`} role="status">
            {change && <Roue />}
            {envoi === 'activer' ? 'Activation…' : envoi === 'couper' ? 'Coupure…' : a.actif ? 'Activé' : 'Coupé'}
          </span>
          <input type="checkbox" role="switch" aria-label="Accès réseau" checked={change ? envoi === 'activer' : a.actif} disabled={Boolean(envoi)} aria-busy={change} onChange={basculer} />
        </label>
      }
    >
      <Chemin
        points={[
          { icone: 'ordinateur', nom: docker ? 'Le serveur' : 'Ce PC', detail: 'Séance tourne ici' },
          { icone: 'wifi', nom: 'Ton réseau', detail: 'Wi-Fi ou câble', ton: a.actif ? '' : 'eteint' },
          { icone: 'telephone', nom: 'Téléphone ou PC', detail: !a.actif ? 'Accès coupé' : a.appareils ? accord(a.appareils, 'appareil autorisé', 'appareils autorisés') : 'Aucun pour l’instant', ton: a.actif && !bloque ? '' : 'eteint' }
        ]}
        traits={!a.actif ? ['eteint', 'eteint'] : !a.enEcoute ? ['coupe', 'eteint'] : a.reseauPublic ? ['', 'coupe'] : ['', '']}
      />
      {a.actif && !a.enEcoute && <p className="souci">L’accès est activé mais le port ne répond pas. Coupe-le puis réactive-le.</p>}
      {a.actif && a.reseauPublic && <p className="souci">Windows classe ce réseau comme « public » : le pare-feu bloquera le téléphone. Dans Paramètres, Réseau et Internet, Wi-Fi, choisis « Réseau privé ».</p>}
      {!a.actif && !docker && <p className="texte-tertiaire">{envoi === 'activer' ? 'Si Windows demande une autorisation pour le pare-feu, réponds Oui. Sa fenêtre peut s’ouvrir derrière celle-ci.' : 'Windows peut demander une autorisation pour le pare-feu.'}</p>}
      {a.actif && a.enEcoute && (
        <div className="appairage">
          {aScanner && <Qr texte={aScanner} titre={'QR code de l’adresse de Séance'} />}
          <dl>
            <div>
              <dt>{aScanner ? 'Scanne le QR code, ou ouvre cette adresse' : 'Ouvre cette adresse'}</dt>
              <dd>
                <code>{adresse ?? 'http://adresse-du-serveur:7911'}</code>
                {autres.map((x) => (
                  <small key={x}>
                    ou{' '}
                    <code>{x}</code>
                  </small>
                ))}
              </dd>
            </div>
            <div>
              <dt>Puis saisis ce code</dt>
              <dd className="appairage-code">
                <code>{`${a.code.slice(0, 4)} ${a.code.slice(4)}`}</code>
                <Bouton className="bouton discret petit" encours={envoi === 'code'} disabled={change} onClick={() => void nouveauCode()}>
                  Changer le code
                </Bouton>
              </dd>
            </div>
          </dl>
        </div>
      )}
      {docker && <p className="texte-tertiaire">Il faut aussi que le port soit ouvert au réseau : SEANCE_ECOUTE_RESEAU=0.0.0.0 dans le fichier .env (voir le README).</p>}
    </Partie>
  )
}
