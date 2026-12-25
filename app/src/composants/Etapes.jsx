import { minuscule } from '../langue.js'

const DIT = { fait: 'terminée', encours: 'en cours', bloque: 'bloquée', avenir: 'à venir' }

/** Les 4 étapes d'une arrivée : version trouvée, téléchargement, rangement, sous-titres. */
export function Etapes({ etapes, progression = null, compact = false }) {
  const n = etapes.findIndex((e) => e.etat === 'encours' || e.etat === 'bloque')
  return (
    <ol className={`etapes ${compact ? 'compact' : ''}`} aria-label={n >= 0 ? `Étape ${n + 1} sur ${etapes.length} : ${minuscule(etapes[n].nom)}, ${DIT[etapes[n].etat]}` : 'Étapes'}>
      {etapes.map((e) => (
        <li key={e.nom} className={`etape ${e.etat}`}>
          <span className="etape-trait">
            {e.etat === 'encours' && progression !== null && <span style={{ width: `${Math.max(4, progression * 100)}%` }} />}
          </span>
          {!compact && <span className="etape-nom">{e.nom}</span>}
        </li>
      ))}
    </ol>
  )
}
