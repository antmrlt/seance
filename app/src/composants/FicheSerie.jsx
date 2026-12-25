import { useCallback, useEffect, useState } from 'react'
import { useSeance } from '../App.jsx'
import { arrivees, texteEtat } from '../modele.js'
import { accord, api, genre, langue, saisons as nbSaisons, taille, DISTANT } from '../outils.js'
import { usePreferences } from '../preferences.jsx'
import { Affiche, Halo } from './Affiche.jsx'
import { Avis } from './Avis.jsx'
import { ActionPrincipale } from './Carte.jsx'
import { Dialogue, useDernier } from './Dialogue.jsx'
import { Etapes } from './Etapes.jsx'
import { Icone } from './Icone.jsx'
import { Versions } from './Versions.jsx'

const jour = (d) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
const ETATS = { pret: 'Là', route: 'En route', manquant: 'Manquant', ignore: 'Pas demandé' }
const STATUTS = { continuing: 'En cours', ended: 'Terminée', upcoming: 'Annoncée' }

function Saison({ serie, ailleurs, s, episodes, ouverte, basculerOuverte, suivre, versions, relancer, occupe }) {
  const eps = episodes.filter((e) => e.saison === s.numero)
  const manquants = eps.filter((e) => e.etat === 'manquant').length
  return (
    <li className={`saison ${s.suivie ? '' : 'non-suivie'}`}>
      <div className="saison-tete">
        <button type="button" className="saison-nom" aria-expanded={ouverte} onClick={basculerOuverte}>
          <Icone nom={ouverte ? 'bas' : 'droite'} taille={16} />
          <strong>Saison {s.numero}</strong>
          <span className="texte-tertiaire">
            {s.total ? `${s.fichiers} sur ${s.total} épisodes` : 'À venir'}
            {s.taille > 0 && ` · ${taille(s.taille)}`}
          </span>
        </button>
        <div className="saison-actions">
          {s.suivie && manquants > 0 && (
            <button type="button" className="bouton discret petit" onClick={relancer} disabled={occupe}>
              Chercher
            </button>
          )}
          <button type="button" className="bouton discret petit" onClick={versions}>
            Versions
          </button>
          <label className="interrupteur compact">
            <input type="checkbox" role="switch" checked={s.suivie} onChange={(e) => suivre(e.target.checked)} disabled={occupe} />
            <span>Suivie</span>
          </label>
        </div>
      </div>
      {ouverte && (
        <ol className="episodes">
          {eps.length === 0 && <li className="texte-tertiaire">Aucun épisode annoncé.</li>}
          {eps.map((e) => (
            <li key={e.id} className={`episode ${e.etat}`}>
              <span className="episode-numero">{e.numero}</span>
              <span className="episode-titre">{e.titre || `Épisode ${e.numero}`}</span>
              {ailleurs && e.etat === 'pret' ? (
                <a className="episode-telecharger" href={`/fichier/series/${serie}/${e.id}`} download aria-label={`Télécharger l’épisode ${e.numero} sur cet appareil`}>
                  <Icone nom="telecharger" taille={16} />
                  Télécharger
                </a>
              ) : (
                <span className="episode-etat">{e.etat === 'avenir' ? (e.date ? `Le ${jour(e.date)}` : 'À venir') : ETATS[e.etat]}</span>
              )}
            </li>
          ))}
        </ol>
      )}
    </li>
  )
}

/** La fiche d'une série : ses saisons, qu'on suit ou non, et leurs épisodes. */
export function FicheSerie({ id, fermer }) {
  const { etat, agir, confirmer, telechargementDe } = useSeance()
  const prefs = usePreferences()
  const actuelle = id ? etat?.series?.find((x) => x.id === id) : null
  const f = useDernier(actuelle)
  const [episodes, setEpisodes] = useState([])
  const [ouvertes, setOuvertes] = useState(() => new Set())
  const [versions, setVersions] = useState(null)
  const [occupe, setOccupe] = useState(false)
  const t = f ? telechargementDe(f) : null
  const arrivee = f && etat ? arrivees(etat).find((a) => a.film.type === 'serie' && a.film.id === f.id) : null

  const charger = useCallback(() => {
    if (!id) return
    api('GET', `series/${id}/episodes`).then(setEpisodes, () => {})
  }, [id])
  useEffect(() => {
    setEpisodes([])
    setOuvertes(new Set())
    charger()
    if (!id) return setVersions(null)
    const minuteur = setInterval(() => !document.hidden && charger(), 10000)
    return () => clearInterval(minuteur)
  }, [id, charger])

  const action = async (faire, reussite) => {
    setOccupe(true)
    await agir(faire, reussite)
    setOccupe(false)
    charger()
  }
  const supprimer = () =>
    agir(async () => {
      const texte = f.fichiers ? `La série et ses ${accord(f.fichiers, 'épisode', 'épisodes')} (${taille(f.taille)}) seront supprimés définitivement de ton PC.` : 'La série sera retirée de ta liste.'
      if (!(await confirmer(`Supprimer ${f.titre} ?`, texte, 'Supprimer'))) return false
      await api('DELETE', `series/${f.id}?fichiers=${f.fichiers ? 'oui' : 'non'}`)
      fermer()
    }, 'Série supprimée.')

  const infos = []
  if (f) {
    infos.push(['État', texteEtat(f, t)])
    if (f.voulus) infos.push(['Épisodes', `${f.fichiers} sur ${f.voulus} demandés${f.taille ? ` · ${taille(f.taille)}` : ''}`])
    if (f.prochain) infos.push(['Prochain épisode', jour(f.prochain)])
    if (f.genres?.length) infos.push(['Genre', f.genres.map(genre).join(', ')])
    if (f.langue) infos.push(['Langue originale', langue(f.langue)])
  }

  return (
    <>
      <Dialogue ouvert={Boolean(actuelle)} fermer={fermer} titre={f ? f.titre : ''} classe="dialogue-fiche dialogue-fiche-serie" sansTitre>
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
              <p className="fiche-sous-titre">{[f.annee, nbSaisons(f.saisons.length), STATUTS[f.statut]].filter(Boolean).join(' · ')}</p>
              <Avis film={f} />
              {arrivee && (
                <div className="fiche-arrivee">
                  <p className={arrivee.bloque ? 'souci' : 'texte-second'}>
                    {t?.episode && <strong>{t.episode} · </strong>}
                    {arrivee.texte}
                  </p>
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
                <button type="button" className="bouton discret danger" onClick={supprimer}>
                  <Icone nom="corbeille" taille={16} />
                  Supprimer
                </button>
              </div>
            </div>
            <section className="fiche-saisons" aria-label="Saisons">
              <h3>Saisons</h3>
              <ul className="saisons">
                {f.saisons.map((s) => (
                  <Saison
                    key={s.numero}
                    serie={f.id}
                    ailleurs={DISTANT || Boolean(etat?.docker)}
                    s={s}
                    episodes={episodes}
                    occupe={occupe}
                    ouverte={ouvertes.has(s.numero)}
                    basculerOuverte={() =>
                      setOuvertes((x) => {
                        const n = new Set(x)
                        if (n.has(s.numero)) n.delete(s.numero)
                        else n.add(s.numero)
                        return n
                      })
                    }
                    suivre={(oui) => action(() => api('PUT', `series/${f.id}/saisons/${s.numero}`, { suivie: oui }), oui ? `Saison ${s.numero} suivie : Sonarr la cherche.` : `Saison ${s.numero} arrêtée.`)}
                    relancer={() => action(() => api('POST', `series/${f.id}/saisons/${s.numero}/chercher`, { taille: prefs.leger ? 'leger' : undefined }), `Recherche de la saison ${s.numero} lancée.`)}
                    versions={() => setVersions({ type: 'serie', serieId: f.id, tvdbId: f.tvdbId, titre: f.titre, annee: f.annee, saison: s.numero, saisons: f.saisons.map((x) => x.numero), saisonsPleines: f.saisons.filter((x) => x.fichiers > 0).map((x) => x.numero) })}
                  />
                ))}
              </ul>
            </section>
          </div>
        )}
      </Dialogue>
      <Versions cible={versions} prefs={prefs} fermer={() => (setVersions(null), charger())} />
    </>
  )
}
