import { useEffect, useState } from 'react'
import { LOCALE } from '../langue.js'
import { accord, api, dureeFilm, pct, taille } from '../outils.js'
import { BoutonIci } from './BoutonIci.jsx'
import { Icone } from './Icone.jsx'
import { BoutonRegarder } from './Lecteur.jsx'

const jour = (d) => new Date(d).toLocaleDateString(LOCALE, { day: 'numeric', month: 'long', year: 'numeric' })

/** Titre, résumé et image des épisodes d'une saison, gardés tant que la fiche est ouverte. */
function useInfos(tvdbId, saison) {
  const [parSaison, setParSaison] = useState({})
  const connue = parSaison[saison]
  useEffect(() => {
    if (!tvdbId || !saison || connue) return
    let fini = false
    const recevoir = (l) => !fini && setParSaison((x) => ({ ...x, [saison]: l }))
    api('GET', `details/series/${tvdbId}/saisons/${saison}`).then(recevoir, () => recevoir([]))
    return () => {
      fini = true
    }
  }, [tvdbId, saison, connue])
  return connue ?? null
}

/** Les épisodes à montrer : ce que Sonarr en sait s'il suit la série, complété par les infos ; sinon les infos seules. */
function reunir(infos, etats, saison) {
  const deSonarr = etats?.filter((e) => e.saison === saison)
  if (!deSonarr?.length) return (infos ?? []).map((i) => ({ ...i, etat: i.date && Date.parse(i.date) <= Date.now() ? 'ignore' : 'avenir' }))
  const parNumero = new Map((infos ?? []).map((i) => [i.numero, i]))
  return deSonarr.map((e) => ({ ...parNumero.get(e.numero), ...e, titre: e.titre || parNumero.get(e.numero)?.titre || '' }))
}

function Image({ url }) {
  const [rate, setRate] = useState(false)
  return <span className="episode-image">{url && !rate && <img src={url} alt="" loading="lazy" decoding="async" onError={() => setRate(true)} />}</span>
}

/** regarder : le lire ici, tout de suite s'il est là, sinon pendant qu'il arrive. */
const REGARDABLE = ['pret', 'route', 'manquant', 'ignore']

function Episode({ e, lien, demander, demanderIci, arreter, versions, regarder, occupe }) {
  const nom = e.titre || `Épisode ${e.numero}`
  return (
    <li className={`episode ${e.etat}`}>
      <Image url={e.image} />
      <div className="episode-texte">
        <h4>
          <span className="episode-numero">{e.numero}</span> {nom}
        </h4>
        <p className="episode-infos">{[e.date && jour(e.date), dureeFilm(e.duree)].filter(Boolean).join(' · ')}</p>
        {e.resume && <p className="episode-resume">{e.resume}</p>}
      </div>
      <div className="episode-action">
        {regarder && <BoutonRegarder regarder={regarder} libelle="Regarder" classe="discret petit" etiquette={`Regarder l’épisode ${e.numero}`} disabled={occupe} />}
        {e.etat === 'pret' &&
          (lien ? (
            <a className="bouton discret petit" href={lien} download aria-label={`Télécharger l’épisode ${e.numero} sur cet appareil`}>
              <Icone nom="telecharger" taille={16} />
              Télécharger ici
            </a>
          ) : (
            <span className="episode-etat">
              <Icone nom="coche" taille={16} />
              Là
            </span>
          ))}
        {versions && ['pret', 'manquant', 'ignore'].includes(e.etat) && (
          <button type="button" className="bouton discret petit" onClick={versions} disabled={occupe} aria-label={`Versions de l’épisode ${e.numero}`}>
            Versions
          </button>
        )}
        {e.etat === 'route' && (
          <span className="episode-etat">
            En route{e.progression > 0 && ` · ${pct(e.progression)}`}
            <span className="episode-progression" aria-hidden="true">
              <span style={{ width: `${(e.progression ?? 0) * 100}%` }} />
            </span>
          </span>
        )}
        {e.etat === 'manquant' && (
          <>
            <span className="episode-etat">Manquant</span>
            <button type="button" className="bouton discret petit" onClick={demander} disabled={occupe} aria-label={`Relancer la recherche de l’épisode ${e.numero}`}>
              <Icone nom="relancer" taille={16} />
              Relancer
            </button>
            {arreter && (
              <button type="button" className="bouton-icone" onClick={arreter} disabled={occupe} aria-label={`Ne plus chercher l’épisode ${e.numero}`} title="Ne plus chercher">
                <Icone nom="effacer" taille={16} />
              </button>
            )}
          </>
        )}
        {e.etat === 'ignore' && (
          <div className="paire">
            <button type="button" className="bouton petit" onClick={demander} disabled={occupe} aria-label={`Télécharger l’épisode ${e.numero}`}>
              <Icone nom="telecharger" taille={16} />
              Télécharger
            </button>
            <BoutonIci petit prendre={demanderIci} disabled={occupe} />
          </div>
        )}
        {e.etat === 'avenir' && <span className="episode-etat">À venir</span>}
      </div>
    </li>
  )
}

/**
 * Une série, saison par saison : on prend toute la saison, ou un épisode à la fois.
 * saisons : [{ numero, total, suivie?, fichiers?, taille? }]. etats : les épisodes d'après Sonarr, null s'il ne suit pas la série.
 * lien : l'adresse du fichier d'un épisode, quand on regarde depuis un autre appareil. regarderEpisode : le lire ici.
 */
export function Saisons({ tvdbId, saisons, saison, choisir, etats, occupe, lien, prendreSaison, prendreEpisode, arreterEpisode, suivre, versions, versionsEpisode, regarderEpisode }) {
  const infos = useInfos(tvdbId, saison)
  const s = saisons.find((x) => x.numero === saison)
  if (!s) return null
  const eps = reunir(infos, etats, saison)
  const compte = (etat) => eps.filter((e) => e.etat === etat).length
  const aPrendre = compte('ignore') + compte('manquant')
  const total = eps.length || s.total
  const chargement = infos === null && !eps.length
  return (
    <section className="film-section" aria-label="Saisons">
      <h3>Saisons</h3>
      {saisons.length > 1 && (
        <div className="filtres saisons-onglets" role="group" aria-label="Saison">
          {saisons.map((x) => (
            <button key={x.numero} type="button" className="pastille" aria-pressed={x.numero === saison} onClick={() => choisir(x.numero)}>
              Saison {x.numero}
              {x.fichiers > 0 && x.fichiers >= x.total && <Icone nom="coche" taille={14} />}
            </button>
          ))}
        </div>
      )}
      <div className="saison-tete">
        <p>
          <strong>Saison {saison}</strong>
          <span className="texte-second">
            {['', total > 0 && (s.fichiers > 0 ? `${s.fichiers} sur ${total} épisodes` : accord(total, 'épisode', 'épisodes')), s.taille > 0 && taille(s.taille)].filter((x) => x !== false).join(' · ')}
          </span>
        </p>
        <div className="saison-actions">
          {suivre && (
            <label className="interrupteur compact" title="Les nouveaux épisodes de cette saison arrivent tout seuls.">
              <input type="checkbox" role="switch" checked={s.suivie} onChange={(e) => suivre(e.target.checked)} disabled={occupe} />
              <span>Suivie</span>
            </label>
          )}
          {versions && (
            <button type="button" className="bouton discret" onClick={versions}>
              Versions de la saison
            </button>
          )}
          {(aPrendre > 0 || (!eps.length && !chargement)) && (
            <>
              <button type="button" className="bouton ambre" onClick={() => prendreSaison(false)} disabled={occupe}>
                <Icone nom="telecharger" taille={16} />
                Télécharger la saison {saison}
              </button>
              <BoutonIci prendre={() => prendreSaison(true)} disabled={occupe} />
            </>
          )}
        </div>
      </div>
      {chargement ? (
        <p className="texte-tertiaire">Chargement des épisodes…</p>
      ) : eps.length ? (
        <ol className="episodes">
          {eps.map((e) => (
            <Episode key={`${saison}.${e.numero}`} e={e} lien={e.id && lien?.(e)} demander={() => prendreEpisode(e, false)} demanderIci={() => prendreEpisode(e, true)} arreter={arreterEpisode && (() => arreterEpisode(e))} versions={versionsEpisode && (() => versionsEpisode(e))} regarder={regarderEpisode && REGARDABLE.includes(e.etat) ? () => regarderEpisode(e) : null} occupe={occupe} />
          ))}
        </ol>
      ) : (
        <p className="texte-second">La liste des épisodes n’est pas disponible pour l’instant.</p>
      )}
    </section>
  )
}
