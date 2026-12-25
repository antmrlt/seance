import { useMemo, useState } from 'react'
import { dureeFilm, genre, langue, saisons as nbSaisons, taille } from '../outils.js'
import { cleDe } from '../suggestions.js'
import { useDernier } from './Dialogue.jsx'
import { FenetreFilm, GrandEcran } from './GrandEcran.jsx'
import { Icone } from './Icone.jsx'
import { PanneauVersions, repere, useVersions } from './Versions.jsx'

/** « 1080p VF + VO · 9,8 Go » */
const libelle = (v, o) => `${[v.resolution ? `${v.resolution}p` : v.qualite, repere(v, o)].filter(Boolean).join(' ')} · ${taille(v.taille)}`

/** Ce que cherchent les sources : le film, ou une saison à la fois. null si rien n'existe encore. */
function cibleDe(s) {
  if (s.sorti === false) return null
  if (s.type !== 'serie') return { tmdbId: s.tmdbId, titre: s.titre, titreOriginal: s.titreOriginal, annee: s.annee, langue: s.langue }
  // La recherche donne les saisons ; une suggestion, la plus récente seulement.
  const saisons = Array.isArray(s.saisons) ? s.saisons.map((x) => x.numero) : Array.from({ length: s.saison ?? 0 }, (_, i) => i + 1)
  if (!saisons.length) return null
  return { type: 'serie', tvdbId: s.tvdbId, titre: s.titre, annee: s.annee, langue: s.langue, saison: s.saison ?? saisons[0], saisons }
}

function Contenu({ s, fermer, prefs, ajoute, ajouter, marquer, bloque }) {
  const serie = s.type === 'serie'
  const cle = cleDe(s)
  // L'objet change à chaque note ou disponibilité reçue ; la recherche des versions, elle, ne doit pas repartir.
  const cible = useMemo(() => cibleDe(s), [cle])
  const versions = useVersions({ cible: ajoute ? null : cible, prefs, termine: () => marquer(s) })
  const [prise, setPrise] = useState('')
  const voulue = versions.liste.find((v) => v.guid === prise)
  // Un film : la version conseillée est déjà choisie. Une série : « Ajouter » demande d'abord quelles saisons.
  const choisie = voulue ?? (serie ? null : versions.conseil)
  const infos = [s.annee, serie ? nbSaisons(Array.isArray(s.saisons) ? s.saisons.length : s.saison) : dureeFilm(s.duree), s.genres?.map(genre).join(', '), s.langue && `VO ${langue(s.langue)}`]

  return (
    <GrandEcran
      film={s}
      fermer={fermer}
      infos={<span>{infos.filter(Boolean).join(' · ')}</span>}
      actions={
        ajoute ? (
          <span className="etat route film-ajoute">
            <Icone nom="coche" taille={16} /> {serie ? 'Ajoutée' : 'Ajouté'}
          </span>
        ) : (
          <button type="button" className="bouton ambre" onClick={() => (choisie ? versions.choisir(choisie) : ajouter(s))} disabled={bloque || Boolean(versions.envoi)}>
            <Icone nom="plus" taille={16} />
            {versions.envoi ? 'Envoi…' : bloque ? 'Pas encore sorti' : choisie ? `Ajouter ${serie ? `la saison ${versions.saison} ` : ''}en ${libelle(choisie, s.langue)}` : serie ? 'Ajouter la série' : 'Ajouter'}
          </button>
        )
      }
    >
      {cible && !ajoute && (
        <section className="film-section" aria-labelledby="film-versions">
          <h3 id="film-versions">Versions sur tes sources</h3>
          <PanneauVersions versions={versions} page={{ prise: choisie, prendre: (v) => setPrise(v.guid), verbe: 'Ajouter', bouton: Boolean(voulue) }} />
        </section>
      )}
    </GrandEcran>
  )
}

/** Un titre pas encore ajouté, en pleine page, avec les versions que les sources proposent. */
export function FicheDecouverte({ s: actuelle, fermer, ...reste }) {
  const s = useDernier(actuelle)
  return (
    <FenetreFilm film={s} ouvert={Boolean(actuelle)} fermer={fermer}>
      {s && <Contenu key={cleDe(s)} s={s} fermer={fermer} {...reste} />}
    </FenetreFilm>
  )
}
