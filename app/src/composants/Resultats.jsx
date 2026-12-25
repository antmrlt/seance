import { useState } from 'react'
import { useSeance } from '../App.jsx'
import { texteEtat } from '../modele.js'
import { api, ligneInfos, repereLangue } from '../outils.js'
import { cleDe } from '../suggestions.js'
import { Affiche } from './Affiche.jsx'
import { ChoixSaisons } from './ChoixSaisons.jsx'
import { FicheDecouverte } from './FicheDecouverte.jsx'
import { Icone } from './Icone.jsx'

const STATUTS = { continuing: 'En cours', ended: 'Terminée', upcoming: 'Annoncée' }
const normal = (s = '') => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

function Fantomes() {
  return (
    <div className="grille" aria-busy="true" aria-label="Recherche en cours">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="resultat fantome">
          <span className="affiche" />
          <span className="ligne-fantome" />
          <span className="ligne-fantome courte" />
        </div>
      ))}
    </div>
  )
}

/** Un résultat : affiche, ligne d'infos, repère, et l'ajout en un clic (ou le choix des saisons). */
function Resultat({ r, connu, ajoute, ajouter, ouvrir }) {
  const { telechargementDe, ouvrirFiche } = useSeance()
  const serie = r.type === 'serie'
  const repere = serie ? [r.saisons.length ? `${r.saisons.length} saison${r.saisons.length > 1 ? 's' : ''}` : '', STATUTS[r.statut]].filter(Boolean).join(' · ') : repereLangue(r.langue)
  return (
    <article className={`resultat ${connu?.etat === 'pret' ? 'pret' : ''}`}>
      <button type="button" className="resultat-affiche" title={r.resume || undefined} aria-label={`${r.titre}. Ouvrir la fiche`} onClick={() => (connu ? ouvrirFiche(connu.id, serie ? 'serie' : 'film') : ouvrir(r))}>
        <Affiche film={r} />
      </button>
      <h3>{r.titre}</h3>
      <p className="resultat-infos">{ligneInfos(serie ? { ...r, saisons: null } : r)}</p>
      {connu ? (
        <>
          <p className={`etat ${connu.etat === 'pret' ? 'pret' : 'route'}`}>
            {serie ? 'Dans tes séries' : 'Dans tes films'} · {texteEtat(connu, telechargementDe(connu)).toLowerCase()}
          </p>
          <div className="resultat-actions">
            <button type="button" className="bouton discret petit" onClick={() => ouvrirFiche(connu.id, serie ? 'serie' : 'film')}>
              Voir la fiche
            </button>
          </div>
        </>
      ) : ajoute ? (
        <p className="etat route">
          <Icone nom="coche" taille={16} /> {serie ? 'Ajoutée' : 'Ajouté'}
        </p>
      ) : (
        <>
          <p className={`resultat-repere ${r.sorti === false ? 'souci' : ''}`}>{r.sorti === false ? (serie ? 'Pas encore diffusée' : 'Pas encore sorti') : repere || '\u00a0'}</p>
          <div className="resultat-actions">
            <button type="button" className="bouton ambre petit" onClick={() => ajouter(r)} aria-label={`Ajouter ${r.titre}`}>
              <Icone nom="plus" taille={16} />
              Ajouter
            </button>
            <button type="button" className="bouton discret petit" onClick={() => ouvrir(r)} aria-label={`Voir la fiche de ${r.titre}`}>
              Fiche
            </button>
          </div>
        </>
      )}
    </article>
  )
}

/** Les films et les séries trouvés, chacun dans sa section ; celle qui correspond le mieux passe en premier. */
export function Resultats({ resultats, prefs, chargement, erreur, reessayer, q = '' }) {
  const { profil, leger, langue } = prefs
  const { etat, agir } = useSeance()
  const [ajoutes, setAjoutes] = useState(() => new Set())
  const [ouverte, setOuverte] = useState(null)
  const [saisons, setSaisons] = useState(null)

  if (erreur)
    return (
      <div className="vide">
        <p>{erreur}</p>
        <button type="button" className="bouton discret" onClick={reessayer}>
          Réessayer
        </button>
      </div>
    )
  if (chargement && !resultats) return <Fantomes />
  if (!resultats) return null
  const { films, series, erreurSeries } = resultats
  if (!films.length && !series.length && !erreurSeries) return <p className="vide">Rien trouvé. Essaie le titre original, ou ajoute l’année.</p>

  const marquer = (cle) => setAjoutes((s) => new Set(s).add(cle))
  const ajouterFilm = (r) =>
    agir(async () => {
      await api('POST', 'films', { tmdbId: r.tmdbId, profil, langue, taille: leger ? 'leger' : undefined })
      marquer(`f${r.tmdbId}`)
    }, leger ? 'Film ajouté. Séance prendra la version la plus légère.' : 'Film ajouté.')

  const mesFilms = new Map((etat?.films ?? []).map((f) => [f.tmdbId, f]))
  const mesSeries = new Map((etat?.series ?? []).map((s) => [s.tvdbId, s]))
  const exact = (l) => normal(l[0]?.titre) === normal(q)
  const seriesDabord = series.length > 0 && (!films.length || (exact(series) && !exact(films)))

  const sectionFilms = films.length > 0 && (
    <section key="films" className="resultats-groupe" aria-labelledby="res-films">
      <h2 id="res-films">
        Films <span className="compte">{films.length}</span>
      </h2>
      <div className="grille" aria-busy={chargement}>
        {films.map((r) => (
          <Resultat key={r.tmdbId} r={r} connu={mesFilms.get(r.tmdbId)} ajoute={ajoutes.has(`f${r.tmdbId}`)} ajouter={ajouterFilm} ouvrir={setOuverte} />
        ))}
      </div>
    </section>
  )
  const sectionSeries = (series.length > 0 || erreurSeries) && (
    <section key="series" className="resultats-groupe" aria-labelledby="res-series">
      <h2 id="res-series">
        Séries {series.length > 0 && <span className="compte">{series.length}</span>}
      </h2>
      {erreurSeries ? (
        <p className="texte-second">Séries indisponibles pour l’instant : {erreurSeries}</p>
      ) : (
        <div className="grille" aria-busy={chargement}>
          {series.map((r) => (
            <Resultat
              key={r.tvdbId}
              r={r}
              connu={mesSeries.get(r.tvdbId)}
              ajoute={ajoutes.has(`s${r.tvdbId}`)}
              ajouter={setSaisons}
              ouvrir={setOuverte}
            />
          ))}
        </div>
      )}
    </section>
  )

  return (
    <>
      {seriesDabord ? [sectionSeries, sectionFilms] : [sectionFilms, sectionSeries]}
      <FicheDecouverte
        s={ouverte}
        fermer={() => setOuverte(null)}
        prefs={prefs}
        ajouter={(r) => (r.type === 'serie' ? setSaisons(r) : ajouterFilm(r))}
        ajoute={Boolean(ouverte && ajoutes.has(cleDe(ouverte)))}
        marquer={(r) => marquer(cleDe(r))}
      />
      <ChoixSaisons
        cible={saisons}
        prefs={prefs}
        fermer={(ajoute) => {
          if (ajoute) marquer(`s${saisons.tvdbId}`)
          setSaisons(null)
        }}
      />
    </>
  )
}
