import { useEffect, useState } from 'react'
import { useSeance } from '../App.jsx'
import { api } from '../outils.js'

/** Ouvrir Séance depuis un téléphone ou un autre PC, sur le même réseau. Réglé seulement depuis ce PC. */
export function Telephone() {
  const { agir, confirmer, etat } = useSeance()
  const docker = etat?.docker
  const [a, setA] = useState(null)
  const [envoi, setEnvoi] = useState(false)
  useEffect(() => {
    const lire = () => api('GET', 'acces').then(setA, () => {})
    void lire()
    const m = setInterval(() => !document.hidden && void lire(), 5000)
    return () => clearInterval(m)
  }, [])
  if (!a) return null

  const faire = async (action, reussite) => {
    setEnvoi(true)
    await agir(async () => setA(await action()), reussite)
    setEnvoi(false)
  }
  const nouveauCode = async () => {
    if (await confirmer('Changer le code ?', 'Les téléphones déjà connectés devront saisir le nouveau code.', 'Changer le code')) await faire(() => api('POST', 'acces/code'), 'Code changé.')
  }

  return (
    <ul className="sources">
      <li className="source service">
        <div className="service-texte">
          <h3>
            Autres appareils <span className={`service-etat ${a.actif ? 'marche' : ''}`}>{a.actif ? 'Activé' : 'Coupé'}</span>
          </h3>
          <p className="texte-second">Ouvre Séance sur ton téléphone ou un autre PC, sur le même réseau que {docker ? 'le serveur' : 'ce PC'}. Tu peux aussi y télécharger tes films et épisodes.</p>
          {!a.actif && !docker && <p className="texte-tertiaire">Windows demandera une autorisation pour le pare-feu.</p>}
          {docker && <p className="texte-tertiaire">Il faut aussi que le port soit ouvert au réseau : SEANCE_ECOUTE_RESEAU=0.0.0.0 dans le fichier .env (voir le README).</p>}
          {a.actif && (
            <dl className="telephone">
              <div>
                <dt>Adresse</dt>
                <dd>
                  {a.nom ? (
                    <code className="telephone-nom">{a.nom}</code>
                  ) : (
                    a.adresses.map((x) => <code key={x}>{x}</code>)
                  )}
                  {!a.nom && !a.adresses.length && <span>http://adresse-du-serveur:7911</span>}
                </dd>
              </div>
              {a.nom && a.adresses.length > 0 && (
                <div>
                  <dt>Sinon</dt>
                  <dd>
                    {a.adresses.map((x) => (
                      <code key={x}>{x}</code>
                    ))}
                  </dd>
                </div>
              )}
              <div>
                <dt>Code</dt>
                <dd>
                  <code className="telephone-code">{`${a.code.slice(0, 4)} ${a.code.slice(4)}`}</code>
                </dd>
              </div>
            </dl>
          )}
          {a.actif && !a.enEcoute && <p className="souci">L’accès est activé mais le port ne répond pas. Coupe-le puis réactive-le.</p>}
          {a.actif && a.reseauPublic && <p className="souci">Windows classe ce réseau comme « public » : le pare-feu bloquera le téléphone. Dans Paramètres, Réseau et Internet, Wi-Fi, choisis « Réseau privé ».</p>}
        </div>
        <div className="source-actions">
          <label className="bascule">
            <input type="checkbox" role="switch" checked={a.actif} disabled={envoi} onChange={() => faire(() => api('PUT', 'acces', { actif: !a.actif }), a.actif ? 'Accès coupé.' : 'Accès activé.')} />
            <span>Accès réseau</span>
          </label>
          {a.actif && (
            <button type="button" className="bouton discret petit" disabled={envoi} onClick={nouveauCode}>
              Changer le code
            </button>
          )}
        </div>
      </li>
    </ul>
  )
}
