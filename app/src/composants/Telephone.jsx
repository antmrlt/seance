import { useEffect, useState } from 'react'
import { useSeance } from '../App.jsx'
import { api } from '../outils.js'
import { Bouton, Roue } from './Bouton.jsx'
import { Reglage, Squelette } from './Reglage.jsx'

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
      <Reglage titre="Autres appareils" aide={aide}>
        <Squelette lignes={4} />
      </Reglage>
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

  return (
    <Reglage titre="Autres appareils" aide={aide}>
      <label className="bascule">
        <input type="checkbox" role="switch" checked={change ? envoi === 'activer' : a.actif} disabled={Boolean(envoi)} aria-busy={change} onChange={basculer} />
        <span>Accès réseau</span>
        <span className={`service-etat ${change ? 'change' : ''}`} role="status">
          {change && <Roue />}
          {envoi === 'activer' ? 'Activation…' : envoi === 'couper' ? 'Coupure…' : a.actif ? 'Activé' : 'Coupé'}
        </span>
      </label>
      {!a.actif && !docker && <p className="texte-tertiaire">{envoi === 'activer' ? 'Si Windows demande une autorisation pour le pare-feu, réponds Oui. Sa fenêtre peut s’ouvrir derrière celle-ci.' : 'Windows peut demander une autorisation pour le pare-feu.'}</p>}
      {docker && <p className="texte-tertiaire">Il faut aussi que le port soit ouvert au réseau : SEANCE_ECOUTE_RESEAU=0.0.0.0 dans le fichier .env (voir le README).</p>}
      {a.actif && (
        <>
          <dl className="telephone">
            <div>
              <dt>Adresse</dt>
              <dd>
                <code>{a.nom ?? a.adresses[0] ?? 'http://adresse-du-serveur:7911'}</code>
              </dd>
            </div>
            {(a.nom ? a.adresses : a.adresses.slice(1)).map((x) => (
              <div key={x}>
                <dt>ou</dt>
                <dd>
                  <code>{x}</code>
                </dd>
              </div>
            ))}
            <div>
              <dt>Code</dt>
              <dd>
                <code>{`${a.code.slice(0, 4)} ${a.code.slice(4)}`}</code>
              </dd>
            </div>
          </dl>
          <Bouton className="bouton discret petit" encours={envoi === 'code'} disabled={change} onClick={() => void nouveauCode()}>
            Changer le code
          </Bouton>
        </>
      )}
      {a.actif && !a.enEcoute && <p className="souci">L’accès est activé mais le port ne répond pas. Coupe-le puis réactive-le.</p>}
      {a.actif && a.reseauPublic && <p className="souci">Windows classe ce réseau comme « public » : le pare-feu bloquera le téléphone. Dans Paramètres, Réseau et Internet, Wi-Fi, choisis « Réseau privé ».</p>}
    </Reglage>
  )
}
