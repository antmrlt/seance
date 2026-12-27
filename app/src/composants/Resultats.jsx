import { useSeance } from '../App.jsx'
import { minuscule } from '../langue.js'
import { texteEtat } from '../modele.js'
import { ligneInfos, repereLangue, saisons } from '../outils.js'
import { Affiche } from './Affiche.jsx'
import { Icone } from './Icone.jsx'

const STATUTS = { continuing: 'En cours', ended: 'Terminée', upcoming: 'Annoncée' }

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

/** Un résultat : affiche, ligne d'infos et repère. L'affiche ouvre la fiche, où se fait l'ajout. */
function Resultat({ r, connu, ajoute }) {
  const { telechargementDe, ouvrirFiche, ouvrirTitre } = useSeance()
  const serie = r.type === 'serie'
  const repere = serie ? [r.saisons.length ? saisons(r.saisons.length) : '', STATUTS[r.statut]].filter(Boolean).join(' · ') : repereLangue(r.langue)
  return (
    <article className={`resultat ${connu?.etat === 'pret' ? 'pret' : ''}`}>
      <button type="button" className="resultat-affiche" title={r.resume || undefined} aria-label={`${r.titre}. Ouvrir la fiche`} onClick={() => (connu ? ouvrirFiche(connu) : ouvrirTitre(r))}>
        <Affiche film={r} />
      </button>
      <h3 title={r.titre}>{r.titre}</h3>
      <p className="resultat-infos">{ligneInfos(serie ? { ...r, saisons: null } : r)}</p>
      {connu ? (
        <p className={`etat ${connu.etat === 'pret' ? 'pret' : 'route'}`}>
          {serie ? 'Dans tes séries' : 'Dans tes films'} · {minuscule(texteEtat(connu, telechargementDe(connu)))}
        </p>
      ) : ajoute ? (
        <p className="etat route">
          <Icone nom="coche" taille={16} /> {serie ? 'Ajoutée' : 'Ajouté'}
        </p>
      ) : (
        <p className={`resultat-repere ${r.sorti === false ? 'souci' : ''}`}>{r.sorti === false ? (serie ? 'Pas encore diffusée' : 'Pas encore sorti') : repere || '\u00a0'}</p>
      )}
    </article>
  )
}

/** Les films ou les séries trouvés. changer : chercher la même chose dans l'autre sorte. */
export function Resultats({ resultats, chargement, erreur, reessayer, changer }) {
  const { etat, estAjoute } = useSeance()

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
  const { type, liste } = resultats
  const series = type === 'series'
  if (!liste.length)
    return (
      <div className="vide">
        <p>{series ? 'Aucune série trouvée. Essaie le titre original, ou ajoute l’année.' : 'Aucun film trouvé. Essaie le titre original, ou ajoute l’année.'}</p>
        <button type="button" className="bouton discret" onClick={changer}>
          {series ? 'Chercher dans les films' : 'Chercher dans les séries'}
        </button>
      </div>
    )

  const numero = (x) => (series ? x.tvdbId : x.tmdbId)
  const miens = new Map(((series ? etat?.series : etat?.films) ?? []).map((x) => [numero(x), x]))
  return (
    <div className="grille" aria-busy={chargement}>
      {liste.map((r) => (
        <Resultat key={numero(r)} r={r} connu={miens.get(numero(r))} ajoute={estAjoute(r)} />
      ))}
    </div>
  )
}
