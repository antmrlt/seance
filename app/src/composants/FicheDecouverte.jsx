import { useMemo, useState } from 'react'
import { dureeFilm, genre, langue } from '../outils.js'
import { cleDe } from '../suggestions.js'
import { BoutonIci } from './BoutonIci.jsx'
import { useDernier } from './Dialogue.jsx'
import { FenetreFilm, GrandEcran } from './GrandEcran.jsx'
import { Icone } from './Icone.jsx'
import { BoutonRegarder, Lecteur } from './Lecteur.jsx'
import { PanneauVersions, useVersions, VersionPrise } from './Versions.jsx'

/** Ce que cherchent les sources. null si rien n'existe encore. */
const cibleDe = (s) => (s.sorti === false ? null : { tmdbId: s.tmdbId, titre: s.titre, titreOriginal: s.titreOriginal, annee: s.annee })

function Contenu({ s, fermer, prefs, ajoute, ajouter, marquer, bloque }) {
  const cle = cleDe(s)
  // L'objet change à chaque note ou disponibilité reçue ; la recherche des versions, elle, ne doit pas repartir.
  const cible = useMemo(() => cibleDe(s), [cle])
  const versions = useVersions({ cible: ajoute ? null : cible, prefs, termine: () => marquer(s) })
  const [prise, setPrise] = useState('')
  const [lecture, setLecture] = useState(null)
  const voulue = versions.liste.find((v) => v.guid === prise)
  // La version conseillée est déjà choisie.
  const choisie = voulue ?? versions.conseil
  // Ajouté au moment de regarder : la version la mieux partagée est prise ; le film repart à la fin, sauf « Garder ».
  const regarder = () => setLecture({ n: Date.now(), titre: s.titre, chemin: 'versions/regarder', corps: { tmdbId: s.tmdbId, profil: prefs.profil, langue: prefs.langue }, prise: () => marquer(s) })
  const infos = [s.annee, dureeFilm(s.duree), s.genres?.map(genre).join(', '), s.langue && `VO ${langue(s.langue)}`]

  return (
    <GrandEcran
      film={s}
      fermer={fermer}
      infos={<span>{infos.filter(Boolean).join(' · ')}</span>}
      actions={
        <>
        <VersionPrise v={choisie} />
        {ajoute ? (
          <span className="etat route film-ajoute">
            <Icone nom="coche" taille={16} /> {'Ajouté'}
          </span>
        ) : (
          <div className="paire">
          <button type="button" className="bouton ambre" onClick={() => (choisie ? versions.choisir(choisie) : ajouter(s))} disabled={bloque || Boolean(versions.envoi)}>
            <Icone nom="plus" taille={16} />
            {versions.envoi ? 'Envoi…' : bloque ? 'Pas encore sorti' : 'Ajouter'}
          </button>
          <BoutonIci prendre={() => (choisie ? versions.choisir(choisie, true) : ajouter(s, true))} disabled={bloque || Boolean(versions.envoi)} />
          </div>
        )}
        {!ajoute && !bloque && <BoutonRegarder regarder={regarder} disabled={Boolean(versions.envoi)} />}
        </>
      }
    >
      {cible && !ajoute && (
        <section className="film-section" aria-labelledby="film-versions">
          <h3 id="film-versions">Versions sur tes sources</h3>
          <PanneauVersions versions={versions} page={{ prise: choisie, prendre: (v) => setPrise(v.guid), verbe: 'Ajouter', bouton: Boolean(voulue), ici: true }} />
        </section>
      )}
      <Lecteur demande={lecture} fermer={() => setLecture(null)} />
    </GrandEcran>
  )
}

/** Un film pas encore ajouté, en pleine page, avec les versions que les sources proposent. */
export function FicheDecouverte({ s: actuelle, fermer, ...reste }) {
  const s = useDernier(actuelle)
  return (
    <FenetreFilm film={s} ouvert={Boolean(actuelle)} fermer={fermer}>
      {s && <Contenu key={cleDe(s)} s={s} fermer={fermer} {...reste} />}
    </FenetreFilm>
  )
}
