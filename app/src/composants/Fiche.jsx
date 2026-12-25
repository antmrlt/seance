import { useEffect, useState } from 'react'
import { useSeance } from '../App.jsx'
import { arrivees, texteEtat } from '../modele.js'
import { NOMS_LANGUES } from './Langues.jsx'
import { api, DISTANT, dureeFilm, genre, langue, pct, taille } from '../outils.js'
import { Affiche, Halo } from './Affiche.jsx'
import { Avis } from './Avis.jsx'
import { ActionPrincipale } from './Carte.jsx'
import { Dialogue, useDernier } from './Dialogue.jsx'
import { Etapes } from './Etapes.jsx'
import { Icone } from './Icone.jsx'
import { Versions } from './Versions.jsx'

const liste = (codes) => codes.map((c) => NOMS_LANGUES[c] ?? c).join(', ')

const SOUS_TITRES = {
  encours: 'Recherche en cours',
  absent: 'Aucun',
  'not-found': 'Aucun assez bien synchronisé',
  error: 'Échec de l’ajout',
  nothing: 'Aucun',
  merged: 'Ajoutés, Radarr relit le fichier'
}

/** La fiche d'un film : son affiche diffuse sa lumière derrière, comme un écran dans le noir. */
export function Fiche({ id, fermer }) {
  const { etat, agir, confirmer, parFilm } = useSeance()
  const [versions, setVersions] = useState(null)
  // La fiche se ferme (Échap, changement de page) : ses versions aussi.
  useEffect(() => {
    if (!id) setVersions(null)
  }, [id])
  const actuel = id ? etat?.films?.find((x) => x.id === id) : null
  const f = useDernier(actuel)
  const t = f ? parFilm.get(f.id) : null
  const arrivee = f && etat ? arrivees(etat).find((a) => a.film.id === f.id) : null
  const st = f?.sousTitres

  const infos = []
  if (f) {
    infos.push(['État', texteEtat(f, t)])
    if (f.duree) infos.push(['Durée', dureeFilm(f.duree)])
    if (f.genres?.length) infos.push(['Genre', f.genres.map(genre).join(', ')])
    if (f.langue) infos.push(['Langue originale', langue(f.langue)])
    if (st) {
      infos.push(['Fichier', `${f.fichier} · ${taille(f.taille)}${f.qualite ? ` · ${f.qualite}` : ''}`])
      const details = `${st.source ? `, ${st.source}` : ''}${st.synchro ? `, calés à ${pct(st.synchro)} sur la voix` : ''}`
      infos.push(['Sous-titres', st.etat === 'ok' ? `${liste(st.langues)}${details}${st.manquantes.length ? ` · manquant : ${liste(st.manquantes).toLowerCase()}` : ''}` : SOUS_TITRES[st.etat]])
    }
  }

  const appliquer = () =>
    agir(async () => {
      if (st.filtre && !(await confirmer('Appliquer tes langues ?', 'Les pistes des langues que tu n’as pas choisies seront retirées de ce fichier.', 'Appliquer'))) return false
      await api('POST', `films/${f.id}/sous-titres`)
    }, st?.manquantes.length ? 'Recherche de sous-titres lancée.' : 'Tes langues sont appliquées en arrière-plan.')

  const supprimer = () =>
    agir(async () => {
      const texte = st ? `Le film et son fichier (${taille(f.taille)}) seront supprimés définitivement de ton PC.` : 'Le film sera retiré de ta liste.'
      if (!(await confirmer(`Supprimer ${f.titre} ?`, texte, 'Supprimer'))) return false
      await api('DELETE', `films/${f.id}?fichiers=${st ? 'oui' : 'non'}`)
      fermer()
    }, 'Film supprimé.')

  return (
    <>
      <Dialogue ouvert={Boolean(actuel)} fermer={fermer} titre={f ? f.titre : ''} classe="dialogue-fiche" sansTitre>
        {f && (
          <div className="fiche">
            <Halo film={f} classe="halo-fiche" />
            <button type="button" className="bouton-icone fiche-fermer" aria-label="Fermer" onClick={fermer}>
              <Icone nom="effacer" />
            </button>
            <div className="fiche-affiche">
              <Affiche film={f} />
            </div>
            <div className="fiche-corps">
              <h2 className="fiche-titre">{f.titre}</h2>
              <p className="fiche-sous-titre">{[f.annee, dureeFilm(f.duree)].filter(Boolean).join(' · ')}</p>
              <Avis film={f} />
              {arrivee && (
                <div className="fiche-arrivee">
                  <p className={arrivee.bloque ? 'souci' : 'texte-second'}>{arrivee.texte}</p>
                  <Etapes etapes={arrivee.etapes} progression={t && t.etape === 'telechargement' ? t.progression : null} />
                </div>
              )}
              <p className="fiche-resume">{f.resume || 'Pas de résumé.'}</p>
              <dl className="fiche-infos">
                {infos.map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
              <div className="boutons">
                <ActionPrincipale film={f} telechargement={t} petit={false} />
                {['introuvable', 'arrete', 'pret'].includes(f.etat) && (
                  <button type="button" className="bouton discret" onClick={() => setVersions({ filmId: f.id, titre: f.titre, titreOriginal: f.titreOriginal, annee: f.annee, aFichier: Boolean(st) })}>
                    <Icone nom="liste" taille={16} />
                    {f.etat === 'pret' ? 'Changer de version' : 'Choisir une version'}
                  </button>
                )}
                {st && !['encours', 'merged'].includes(st.etat) && (st.manquantes.length > 0 || st.filtre) && (
                  <button type="button" className="bouton discret" onClick={appliquer}>
                    {st.manquantes.length ? 'Chercher des sous-titres' : 'Appliquer mes langues'}
                  </button>
                )}
                <button type="button" className="bouton discret danger" onClick={supprimer}>
                  <Icone nom="corbeille" taille={16} />
                  Supprimer
                </button>
              </div>
              {DISTANT && st && <p className="astuce-telecharger">Pour choisir le dossier : clic droit sur « Télécharger ici », puis « Enregistrer le lien sous… ».</p>}
            </div>
          </div>
        )}
      </Dialogue>
      <Versions cible={versions} fermer={() => setVersions(null)} />
    </>
  )
}
