import { useEffect, useState } from 'react'
import { useSeance } from '../App.jsx'
import { Affiche, Halo } from '../composants/Affiche.jsx'
import { ChoixSaisons } from '../composants/ChoixSaisons.jsx'
import { Dialogue, useDernier } from '../composants/Dialogue.jsx'
import { Icone } from '../composants/Icone.jsx'
import { Rangee } from '../composants/Rangee.jsx'
import { Versions } from '../composants/Versions.jsx'
import { api, dureeFilm, genre, langue, ligneInfos, taille } from '../outils.js'
import { Preferences, usePreferences } from '../preferences.jsx'

/** Les rangées, films et séries mêlés : [type, liste, titre]. */
const LISTES = [
  ['film', 'tendance', 'Films tendance de la semaine'],
  ['serie', 'moment', 'Séries du moment'],
  ['film', 'populaire', 'Films populaires en ce moment'],
  ['serie', 'nouvelle', 'Nouvelles séries'],
  ['film', 'pourToi', 'D’après ta bibliothèque']
]
const cleDe = (s) => (s.type === 'serie' ? `s${s.tvdbId}` : `f${s.tmdbId}`)
const res = (r) => (r >= 2160 ? '2160p' : r ? `${r}p` : 'SD')

/** Ce que tes sources ont pour ce titre, en quelques mots. Pour une série : la saison en cours. */
function texteDispo(d, s) {
  if (d.etat === 'ok' && s?.type === 'serie') return [`Saison ${s.saison} en ${res(d.resolution)}`, d.francais && 'VF'].filter(Boolean).join(' · ')
  if (d.etat === 'ok') return [d.leger1080 ? `1080p dès ${taille(d.leger1080)}` : `Jusqu’en ${res(d.resolution)}`, d.francais && 'VF'].filter(Boolean).join(' · ')
  return { attente: 'Vérification…', absent: 'Pas sur tes sources', inconnu: 'Vérification impossible', cinema: 'Au cinéma', avenir: 'Pas encore sorti' }[d.etat] ?? ''
}
const classeDispo = (d) => (d.etat === 'ok' ? 'dispo' : d.etat === 'attente' ? 'attente' : 'absent')

function CarteSuggestion({ s, ouvrir, ajouter, ajoute }) {
  const dispo = s.dispo.etat === 'ok'
  return (
    <article className={`carte suggestion ${dispo ? 'disponible' : ['absent', 'inconnu'].includes(s.dispo.etat) ? 'indisponible' : ''}`}>
      <div className="carte-cadre">
        <button type="button" className="carte-affiche" onClick={() => ouvrir(s)} aria-label={`${s.titre}${s.type === 'serie' ? ', série' : ''}, ${texteDispo(s.dispo, s)}. Ouvrir la fiche`}>
          {s.type === 'serie' && <span className="type-serie" aria-hidden="true">Série</span>}
          <Affiche film={s} />
          {s.note > 0 && <span className="note" aria-hidden="true">{s.note.toFixed(1).replace('.', ',')}</span>}
        </button>
        <div className="carte-panneau">
          <p className="carte-infos">{ligneInfos({ ...s, saisons: null }) || '\u00a0'}</p>
          {ajoute ? (
            <span className="etat route"><Icone nom="coche" taille={16} /> {s.type === 'serie' ? 'Ajoutée' : 'Ajouté'}</span>
          ) : (
            <button type="button" className="bouton petit ambre" onClick={() => ajouter(s)} disabled={!s.sorti}>
              <Icone nom="plus" taille={16} />
              Ajouter
            </button>
          )}
        </div>
      </div>
      <div className="carte-texte">
        <h3>{s.titre}</h3>
        <p className={`etat ${classeDispo(s.dispo)}`}>{ajoute ? (s.type === 'serie' ? 'Ajoutée' : 'Ajouté') : texteDispo(s.dispo, s)}</p>
      </div>
    </article>
  )
}

function FicheSuggestion({ s: actuelle, fermer, ajouter, versions, ajoute }) {
  const s = useDernier(actuelle)
  return (
    <Dialogue ouvert={Boolean(actuelle)} fermer={fermer} titre={s?.titre ?? ''} classe="dialogue-fiche" sansTitre>
      {s && (
        <div className="fiche">
          <Halo film={s} classe="halo-fiche" />
          <button type="button" className="bouton-icone fiche-fermer" aria-label="Fermer" onClick={fermer}>
            <Icone nom="effacer" />
          </button>
          <div className="fiche-affiche">
            <Affiche film={s} />
          </div>
          <div className="fiche-corps">
            <h2 className="fiche-titre">{s.titre}</h2>
            <p className="fiche-sous-titre">{[s.annee, s.type === 'serie' ? `Saison ${s.saison} en cours` : dureeFilm(s.duree), s.note > 0 && `${s.note.toFixed(1).replace('.', ',')} / 10`].filter(Boolean).join(' · ')}</p>
            <p className={`fiche-dispo ${classeDispo(s.dispo)}`}>{s.dispo.etat === 'ok' ? `Disponible sur tes sources · ${texteDispo(s.dispo, s)}` : texteDispo(s.dispo, s)}</p>
            <p className="fiche-resume">{s.resume || 'Pas de résumé.'}</p>
            <dl className="fiche-infos">
              {s.genres.length > 0 && (
                <div>
                  <dt>Genre</dt>
                  <dd>{s.genres.map(genre).join(', ')}</dd>
                </div>
              )}
              {s.langue && (
                <div>
                  <dt>Langue originale</dt>
                  <dd>{langue(s.langue)}</dd>
                </div>
              )}
            </dl>
            <div className="boutons">
              {ajoute ? (
                <span className="etat route"><Icone nom="coche" taille={16} /> {s.type === 'serie' ? 'Ajoutée' : 'Ajouté'}</span>
              ) : (
                <>
                  <button type="button" className="bouton ambre" onClick={() => ajouter(s)} disabled={!s.sorti}>
                    <Icone nom="plus" taille={16} />
                    Ajouter
                  </button>
                  <button type="button" className="bouton discret" onClick={() => versions(s)} disabled={!s.sorti}>
                    <Icone nom="liste" taille={16} />
                    Voir les versions
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </Dialogue>
  )
}

export function Decouvrir() {
  const { agir } = useSeance()
  const prefs = usePreferences()
  const [liste, setListe] = useState(null)
  const [erreur, setErreur] = useState('')
  const [ouverte, setOuverte] = useState(null)
  const [cible, setCible] = useState(null)
  const [saisons, setSaisons] = useState(null)
  const [ajoutes, setAjoutes] = useState(() => new Set())

  // Relu toutes les 4 secondes tant que des titres sont en cours de vérification. Sans Sonarr : les films seuls.
  const enCours = liste?.some((s) => s.dispo.etat === 'attente')
  useEffect(() => {
    let fini = false
    const lire = async () => {
      const [films, series] = await Promise.allSettled([api('GET', 'decouverte'), api('GET', 'decouverte/series')])
      if (fini) return
      if (films.status === 'rejected' && series.status === 'rejected') return setErreur(films.reason.message)
      setListe([...(films.status === 'fulfilled' ? films.value : []), ...(series.status === 'fulfilled' ? series.value : [])])
      setErreur('')
    }
    if (liste === null || enCours) {
      const t = setTimeout(lire, liste === null ? 0 : 4000)
      return () => {
        fini = true
        clearTimeout(t)
      }
    }
  }, [liste, enCours])

  const ajouter = (s) => {
    if (s.type === 'serie') return setSaisons({ tvdbId: s.tvdbId, titre: s.titre })
    return agir(async () => {
      await api('POST', 'films', { tmdbId: s.tmdbId, profil: prefs.profil, langue: prefs.langue, taille: prefs.leger ? 'leger' : undefined })
      setAjoutes((x) => new Set(x).add(cleDe(s)))
    }, prefs.leger ? `${s.titre} ajouté. Séance prendra la version la plus légère.` : `${s.titre} ajouté.`)
  }

  const verifies = liste?.filter((s) => s.sorti && s.dispo.etat !== 'attente').length ?? 0
  const aVerifier = liste?.filter((s) => s.sorti).length ?? 0
  // Seulement ce que tes sources ont vraiment, et en VF si c'est ce que tu veux.
  const garde = (s) => s.dispo.etat === 'ok' && (prefs.langue !== 'vf' || s.dispo.francais)
  const disponibles = liste?.filter(garde) ?? []

  return (
    <div className="decouvrir">
      <header className="decouvrir-tete">
        <div className="decouvrir-lumiere" aria-hidden="true">
          {(disponibles.length ? disponibles : (liste ?? [])).filter((s) => s.affiche).slice(0, 5).map((s) => (
            <Affiche key={cleDe(s)} film={s} classe="lumiere-affiche" />
          ))}
        </div>
        <h1>Découvrir</h1>
        <p className="texte-second">Les films et les séries dont on parle en ce moment, et que tes sources ont{prefs.langue === 'vf' ? ' en VF' : ''}.</p>
        <div className="decouvrir-outils">
          {enCours && (
            <span className="verification">
              <span className="point-vivant" aria-hidden="true" />
              Vérification sur tes sources : {verifies} sur {aVerifier}
            </span>
          )}
          <Preferences {...prefs} />
        </div>
      </header>

      {erreur && !liste ? (
        <p className="vide">{erreur}</p>
      ) : !liste ? (
        <p className="vide">Chargement des tendances…</p>
      ) : (
        <div className="rangees">
          {LISTES.map(([type, cle, titre]) => {
            // Chaque titre n'apparaît qu'une fois, dans la première liste où il figure.
            const titres = liste.filter((s) => (s.type ?? 'film') === type && s.listes[0] === cle && garde(s))
            return (
              titres.length > 0 && (
                <Rangee key={cle} titre={titre} nombre={titres.length}>
                  {titres.map((s) => (
                    <CarteSuggestion key={cleDe(s)} s={s} ouvrir={setOuverte} ajouter={ajouter} ajoute={ajoutes.has(cleDe(s))} />
                  ))}
                </Rangee>
              )
            )
          })}
          {!disponibles.length && (enCours ? (
            <div className="rangee-fantome" aria-hidden="true">
              {Array.from({ length: 7 }, (_, i) => <span key={i} className="affiche" style={{ '--i': i }} />)}
            </div>
          ) : (
            <p className="vide">Aucun de ces titres n’est sur tes sources{prefs.langue === 'vf' ? ' en VF' : ''} pour l’instant.</p>
          ))}
        </div>
      )}

      <FicheSuggestion
        s={ouverte}
        fermer={() => setOuverte(null)}
        ajouter={(s) => (s.type === 'serie' && setOuverte(null), ajouter(s))}
        ajoute={ouverte && ajoutes.has(cleDe(ouverte))}
        versions={(s) => {
          setOuverte(null)
          if (s.type === 'serie') setCible({ type: 'serie', tvdbId: s.tvdbId, titre: s.titre, annee: s.annee, saison: s.saison, saisons: Array.from({ length: s.saison }, (_, i) => i + 1) })
          else setCible({ tmdbId: s.tmdbId, titre: s.titre, annee: s.annee })
        }}
      />
      <Versions
        cible={cible}
        prefs={prefs}
        fermer={(choisi) => {
          if (choisi) setAjoutes((x) => new Set(x).add(cible.type === 'serie' ? `s${cible.tvdbId}` : `f${cible.tmdbId}`))
          setCible(null)
        }}
      />
      <ChoixSaisons
        cible={saisons}
        prefs={prefs}
        fermer={(ajoute) => {
          if (ajoute) setAjoutes((x) => new Set(x).add(`s${saisons.tvdbId}`))
          setSaisons(null)
        }}
      />
    </div>
  )
}
