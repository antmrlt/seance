import { useEffect, useMemo, useRef, useState } from 'react'
import { useSeance } from '../App.jsx'
import { Affiche, Halo } from '../composants/Affiche.jsx'
import { Avis } from '../composants/Avis.jsx'
import { ChoixSaisons } from '../composants/ChoixSaisons.jsx'
import { Dialogue, useDernier } from '../composants/Dialogue.jsx'
import { Icone } from '../composants/Icone.jsx'
import { Rangee } from '../composants/Rangee.jsx'
import { Versions } from '../composants/Versions.jsx'
import { api, dureeFilm, genre, langue, ligneInfos, taille } from '../outils.js'
import { Preferences, usePreferences } from '../preferences.jsx'
import { cleDe, composer, definitions, fusionner, genresDe, majuscule, TRIS } from '../suggestions.js'

/** Combien de titres la grille montre à la fois. */
const PAS = 60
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
            <p className="fiche-sous-titre">{[s.annee, s.type === 'serie' ? `Saison ${s.saison}${s.listes.length ? ' en cours' : ''}` : dureeFilm(s.duree), s.note > 0 && `${s.note.toFixed(1).replace('.', ',')} / 10`].filter(Boolean).join(' · ')}</p>
            <Avis film={s} />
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

/** Les listes du moment (films et séries), relues tant que des titres sont en cours de vérification. Sans Sonarr : les films seuls. */
function useListes() {
  const [liste, setListe] = useState(null)
  const [erreur, setErreur] = useState('')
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
  return { liste, erreur, enCours }
}

/** Tout ce que les sources ont. Séance l'explore en arrière-plan : on redemande jusqu'à ce qu'elle ait fini. */
function useSources() {
  const [etat, setEtat] = useState({ titres: [], avancement: null, fini: false })
  useEffect(() => {
    let fini = false
    let minuteur
    let version = ''
    const lire = async () => {
      try {
        const r = await api('GET', `decouverte/sources?v=${version}`)
        if (fini) return
        version = r.version
        setEtat((e) => ({ titres: r.titres ?? e.titres, avancement: r.avancement, fini: !r.avancement }))
        if (r.avancement) minuteur = setTimeout(lire, 5000)
      } catch {
        if (!fini) minuteur = setTimeout(lire, 15000)
      }
    }
    void lire()
    return () => {
      fini = true
      clearTimeout(minuteur)
    }
  }, [])
  return etat
}

function texteAvancement(a) {
  if (a.fait < a.total) return `Exploration de tes sources : ${a.fait} sur ${a.total}`
  return a.reste ? `Reconnaissance des titres : encore ${a.reste}` : 'Exploration de tes sources…'
}

const TYPES = [
  ['', 'Tout'],
  ['film', 'Films'],
  ['serie', 'Séries']
]

export function Decouvrir() {
  const { agir } = useSeance()
  const prefs = usePreferences()
  const { liste, erreur, enCours } = useListes()
  const sources = useSources()
  const [ouverte, setOuverte] = useState(null)
  const [cible, setCible] = useState(null)
  const [saisons, setSaisons] = useState(null)
  const [ajoutes, setAjoutes] = useState(() => new Set())
  const [type, setType] = useState('')
  const [genreVoulu, setGenre] = useState('')
  const [rangee, setRangee] = useState('')
  const [tri, setTri] = useState(TRIS[0][0])
  const [maximum, setMaximum] = useState(PAS)
  const filtres = useRef(null)

  const ajouter = (s) => {
    if (s.type === 'serie') return setSaisons({ tvdbId: s.tvdbId, titre: s.titre })
    return agir(async () => {
      await api('POST', 'films', { tmdbId: s.tmdbId, profil: prefs.profil, langue: prefs.langue, taille: prefs.leger ? 'leger' : undefined })
      setAjoutes((x) => new Set(x).add(cleDe(s)))
    }, prefs.leger ? `${s.titre} ajouté. Séance prendra la version la plus légère.` : `${s.titre} ajouté.`)
  }

  const verifies = liste?.filter((s) => s.sorti && s.dispo.etat !== 'attente').length ?? 0
  const aVerifier = liste?.filter((s) => s.sorti).length ?? 0
  const tout = useMemo(() => fusionner(liste ?? [], sources.titres), [liste, sources.titres])
  // Seulement ce que tes sources ont vraiment, et en VF si c'est ce que tu veux.
  const disponibles = useMemo(() => tout.filter((s) => s.dispo.etat === 'ok' && (prefs.langue !== 'vf' || s.dispo.francais)), [tout, prefs.langue])
  const duType = useMemo(() => disponibles.filter((s) => !type || (s.type ?? 'film') === type), [disponibles, type])
  const genres = useMemo(() => {
    const n = new Map()
    for (const s of duType) for (const g of genresDe(s)) n.set(g, (n.get(g) ?? 0) + 1)
    return [...n].filter(([g, total]) => total >= 5 || g === genreVoulu).sort((a, b) => b[1] - a[1]).map(([g]) => g)
  }, [duType, genreVoulu])
  const rangees = useMemo(() => composer(duType), [duType])

  // Un genre ou « Tout voir » : une grille, à la place des rangées.
  const grille = useMemo(() => {
    if (!genreVoulu && !rangee) return null
    const d = definitions().find((x) => x.cle === rangee)
    const l = duType.filter((s) => (!d || d.prend(s)) && (!genreVoulu || genresDe(s).includes(genreVoulu)))
    return { titre: [d?.titre, genreVoulu && majuscule(genreVoulu)].filter(Boolean).join(' · '), titres: TRIS.find((t) => t[0] === tri)[2](l) }
  }, [duType, genreVoulu, rangee, tri])

  /** Un autre filtre repart du début, sans laisser la page au milieu de la liste précédente. */
  const filtrer = (action) => {
    action()
    setMaximum(PAS)
    const f = filtres.current
    if (f && f.getBoundingClientRect().top < 0) f.scrollIntoView()
  }

  const carte = (s) => <CarteSuggestion key={cleDe(s)} s={s} ouvrir={setOuverte} ajouter={ajouter} ajoute={ajoutes.has(cleDe(s))} />
  const cherche = enCours || (!sources.fini && sources.avancement)

  return (
    <div className="decouvrir">
      <header className="decouvrir-tete">
        <div className="decouvrir-lumiere" aria-hidden="true">
          {(disponibles.length ? disponibles : tout).filter((s) => s.affiche).slice(0, 5).map((s) => (
            <Affiche key={cleDe(s)} film={s} classe="lumiere-affiche" />
          ))}
        </div>
        <h1>Découvrir</h1>
        <p className="texte-second">Les films et les séries dont on parle, et tout ce que tes sources ont{prefs.langue === 'vf' ? ' en VF' : ''}.</p>
        <div className="decouvrir-outils">
          {cherche && (
            <span className="verification">
              <span className="point-vivant" aria-hidden="true" />
              {sources.avancement ? texteAvancement(sources.avancement) : `Vérification sur tes sources : ${verifies} sur ${aVerifier}`}
            </span>
          )}
          <Preferences {...prefs} />
        </div>
      </header>

      {disponibles.length > 0 && (
        <div className="decouvrir-filtres" ref={filtres}>
          <div className="segment" role="group" aria-label="Films ou séries">
            {TYPES.map(([k, nom]) => (
              <button key={k} type="button" aria-pressed={type === k} onClick={() => filtrer(() => (setType(k), setRangee('')))}>
                {nom}
              </button>
            ))}
          </div>
          <div className="decouvrir-genres" role="group" aria-label="Genre">
            <button type="button" className="pastille" aria-pressed={!genreVoulu} onClick={() => filtrer(() => (setGenre(''), setRangee('')))}>
              Tous les genres
            </button>
            {genres.map((g) => (
              <button key={g} type="button" className="pastille" aria-pressed={genreVoulu === g} onClick={() => filtrer(() => setGenre(genreVoulu === g ? '' : g))}>
                {majuscule(g)}
              </button>
            ))}
          </div>
        </div>
      )}

      {erreur && !liste && !disponibles.length ? (
        <p className="vide">{erreur}</p>
      ) : !liste && !disponibles.length ? (
        <p className="vide">Chargement des tendances…</p>
      ) : grille ? (
        <section className="decouvrir-grille" aria-label={grille.titre}>
          <div className="decouvrir-grille-tete">
            <button type="button" className="bouton discret petit" onClick={() => filtrer(() => (setGenre(''), setRangee('')))}>
              <Icone nom="gauche" taille={16} />
              Retour
            </button>
            <h2>
              {grille.titre}
              <span className="compte">{grille.titres.length}</span>
            </h2>
            <label className="preference">
              <span>Trier</span>
              <select value={tri} onChange={(e) => filtrer(() => setTri(e.target.value))}>
                {TRIS.map(([k, nom]) => (
                  <option key={k} value={k}>{nom}</option>
                ))}
              </select>
            </label>
          </div>
          {grille.titres.length ? <div className="grille">{grille.titres.slice(0, maximum).map(carte)}</div> : <p className="vide">Rien ici pour l’instant.</p>}
          {grille.titres.length > maximum && (
            <button type="button" className="bouton discret decouvrir-plus" onClick={() => setMaximum(maximum + PAS)}>
              Voir plus ({grille.titres.length - maximum} restants)
            </button>
          )}
        </section>
      ) : (
        <div className="rangees">
          {rangees.map((r) => (
            <Rangee
              key={r.cle}
              titre={r.titre}
              nombre={r.total}
              action={
                r.total > r.titres.length && (
                  <button type="button" className="pastille tout-voir" aria-label={`Tout voir : ${r.titre}`} onClick={() => filtrer(() => setRangee(r.cle))}>
                    Tout voir
                  </button>
                )
              }
            >
              {r.titres.map(carte)}
            </Rangee>
          ))}
          {!disponibles.length && (cherche ? (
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
