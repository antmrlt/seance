import { useCallback, useEffect, useState } from 'react'
import { useSeance } from '../App.jsx'
import { api, SUR_INTERNET, taille } from '../outils.js'
import { Bouton } from './Bouton.jsx'
import { Dialogue, useDernier } from './Dialogue.jsx'
import { Icone } from './Icone.jsx'

/** Choisir un dossier : en parcourant les disques, ou en tapant son chemin. Un dossier qui n'existe pas est créé. */
function ChoixDossier({ cible, nombre, fermer }) {
  const { agir } = useSeance()
  const vue = useDernier(cible)
  const [chemin, setChemin] = useState('')
  const [lieu, setLieu] = useState(null)
  const [deplacer, setDeplacer] = useState(true)
  const [erreur, setErreur] = useState('')
  const films = vue?.type === 'films'

  const aller = useCallback((vers) => {
    setErreur('')
    return api('GET', `dossiers/parcourir?chemin=${encodeURIComponent(vers)}`).then(
      (l) => (setLieu(l), l),
      (e) => (setErreur(e.message), null)
    )
  }, [])
  useEffect(() => {
    if (!cible) return
    setChemin(cible.chemin)
    setDeplacer(true)
    setLieu(null)
    void aller(cible.chemin)
  }, [cible, aller])

  const ouvrir = async (vers) => {
    const l = await aller(vers)
    // Un disque entier ne convient pas : on propose un dossier dessus.
    if (l?.chemin) setChemin(l.racine ? `${l.chemin}${films ? 'films' : 'series'}` : l.chemin)
  }
  const enregistrer = async () => {
    const r = await agir(() => api('PUT', 'dossiers', { type: vue.type, chemin, deplacer: deplacer && nombre > 0 }), deplacer && nombre > 0 ? 'Dossier changé. Le déplacement commence.' : 'Dossier changé.')
    if (r) fermer()
  }

  return (
    <Dialogue ouvert={Boolean(cible)} fermer={fermer} titre={films ? 'Dossier des films' : 'Dossier des séries'} classe="dialogue-etroit dialogue-dossier">
      <label className="dossier-chemin">
        <span className="texte-second">Chemin du dossier</span>
        <input value={chemin} onChange={(e) => setChemin(e.target.value)} spellCheck={false} autoComplete="off" />
      </label>
      <div className="dossier-lieu">
        {lieu && lieu.parent !== null && (
          <button type="button" className="bouton-icone" onClick={() => ouvrir(lieu.parent)} aria-label="Dossier parent" title="Dossier parent">
            <Icone nom="gauche" />
          </button>
        )}
        <span>{lieu ? lieu.chemin || 'Tes disques' : 'Chargement…'}</span>
        {lieu?.libre != null && <span className="texte-tertiaire">{`${taille(lieu.libre)} libres`}</span>}
      </div>
      {erreur && <p className="souci">{erreur}</p>}
      <ul className="dossier-liste">
        {lieu?.dossiers.map((d) => (
          <li key={d.chemin}>
            <button type="button" onClick={() => ouvrir(d.chemin)}>
              <Icone nom="dossier" taille={16} />
              {d.nom}
            </button>
          </li>
        ))}
        {lieu && !lieu.dossiers.length && <li className="texte-tertiaire">Aucun dossier ici.</li>}
      </ul>
      {nombre > 0 && (
        <label className="interrupteur">
          <input type="checkbox" role="switch" checked={deplacer} onChange={(e) => setDeplacer(e.target.checked)} />
          <span>
            {films ? 'Déplacer aussi les films déjà là' : 'Déplacer aussi les séries déjà là'}
            <small>{deplacer ? 'Vers un autre disque, ça peut prendre longtemps.' : 'Ils restent où ils sont, et Séance les voit toujours.'}</small>
          </span>
        </label>
      )}
      <div className="boutons">
        <Bouton className="bouton ambre" onClick={enregistrer} disabled={!chemin.trim() || chemin === vue?.chemin}>
          Enregistrer
        </Bouton>
        <button type="button" className="bouton discret" onClick={fermer}>
          Annuler
        </button>
      </div>
    </Dialogue>
  )
}

/** Où vont les films et les séries, et si Jellyfin s'y retrouvera. */
export function Dossiers() {
  const { etat, agir, confirmer } = useSeance()
  const [d, setD] = useState(null)
  const [cible, setCible] = useState(null)
  const lire = useCallback(() => api('GET', 'dossiers').then(setD, () => setD(false)), [])
  const bouge = Boolean(d && (d.films.deplacement || d.series.deplacement))
  useEffect(() => {
    if (SUR_INTERNET) return
    void lire()
    const minuteur = bouge && setInterval(lire, 3000)
    return () => clearInterval(minuteur)
  }, [lire, bouge])
  if (SUR_INTERNET) return <p className="texte-second">À régler depuis la machine où tourne Séance.</p>
  if (d === false) return <p className="texte-second">Les dossiers ne peuvent pas être lus.</p>
  if (!d) return <p className="texte-second">Chargement…</p>

  const ranger = () =>
    agir(async () => {
      if (etat?.series?.length && !(await confirmer('Renommer les dossiers de tes séries ?', 'Sonarr ajoute l’année au dossier de chaque série et numérote les saisons « Season 01 ». Les épisodes eux-mêmes ne changent pas.', 'Renommer'))) return false
      await api('POST', 'dossiers/jellyfin')
      await lire()
    }, 'Sonarr range les séries pour Jellyfin.')

  return (
    <>
      <ul className="dossiers">
        {[
          ['films', 'Films', d.films],
          ['series', 'Séries', d.series]
        ].map(([type, nom, x]) => (
          <li key={type}>
            <div>
              <strong>{nom}</strong>
              <p className="dossier-nom">{x.chemin}</p>
              <p className="texte-tertiaire">{x.deplacement ? 'Déplacement en cours…' : x.libre === null ? 'Dossier introuvable' : `${taille(x.libre)} libres`}</p>
            </div>
            {d.modifiable && (
              <button type="button" className="bouton discret petit" onClick={() => setCible({ type, chemin: x.chemin })} disabled={x.deplacement} aria-label={type === 'films' ? 'Changer le dossier des films' : 'Changer le dossier des séries'}>
                Changer
              </button>
            )}
          </li>
        ))}
      </ul>
      {!d.modifiable && <p className="texte-tertiaire">En Docker, le dossier des médias se règle avec le script d’installation.</p>}
      {d.films.jellyfin === true && d.series.jellyfin === true && <p className="texte-tertiaire">Les dossiers sont nommés comme Jellyfin le conseille.</p>}
      {d.series.jellyfin === false && (
        <Bouton className="bouton discret" onClick={ranger} encours={d.series.deplacement}>
          Ranger les séries pour Jellyfin
        </Bouton>
      )}
      <ChoixDossier cible={cible} nombre={(cible?.type === 'films' ? etat?.films : etat?.series)?.length ?? 0} fermer={() => (setCible(null), lire())} />
    </>
  )
}
