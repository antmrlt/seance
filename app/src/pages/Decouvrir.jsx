import { useEffect, useMemo, useRef, useState } from 'react'
import { changerAdresse, useParametre } from '../adresse.js'
import { useSeance } from '../App.jsx'
import { Affiche } from '../composants/Affiche.jsx'
import { Icone } from '../composants/Icone.jsx'
import { Rangee } from '../composants/Rangee.jsx'
import { api, ligneInfos, surCinq, taille } from '../outils.js'
import { Preferences } from '../preferences.jsx'
import { S } from '../langue.js'
import { aNoter, avecNotes, cleDe, composer, definitions, fusionner, genresDe, majuscule, noteDe, TRIS } from '../suggestions.js'

/** Ce que la page avait en la quittant : elle le remontre tout de suite en revenant. */
const gardes = { liste: null, sources: null, notes: null, taListe: null }
/** La rangée de ta liste Letterboxd, et sa grille dans « Tout voir ». */
const TA_LISTE = 'ta-liste'
const TITRE_LISTE = 'Ta liste'
/** Au plus tard, la page se montre avec ce qui est arrivé. */
const PATIENCE = 6000
/** Combien de titres la grille montre à la fois. */
const PAS = 60
/** Les titres d'une rangée qu'on voit sans la faire défiler, à peu près. */
const VUS = 8
const res = (r) => (r >= 2160 ? '2160p' : r ? `${r}p` : 'SD')

/** Ce que tes sources ont pour ce titre, en quelques mots. Pour une série : la saison en cours. */
function texteDispo(d, s) {
  if (d.etat === 'ok' && s?.type === 'serie') return [`Saison ${s.saison} en ${res(d.resolution)}`, d.francais && 'VF'].filter(Boolean).join(' · ')
  if (d.etat === 'ok') return [d.leger1080 ? `1080p dès ${taille(d.leger1080)}` : `Jusqu’en ${res(d.resolution)}`, d.francais && 'VF'].filter(Boolean).join(' · ')
  return { attente: 'Vérification…', absent: 'Pas sur tes sources', inconnu: 'Vérification impossible', cinema: 'Au cinéma', avenir: 'Pas encore sorti' }[d.etat] ?? ''
}
const classeDispo = (d) => (d.etat === 'ok' ? 'dispo' : d.etat === 'attente' ? 'attente' : 'absent')

function CarteSuggestion({ s, notes, ouvrir, ajouter, ajoute }) {
  const dispo = s.dispo.etat === 'ok'
  const n = noteDe(s, notes)
  return (
    <article className={`carte suggestion ${dispo ? 'disponible' : ['absent', 'inconnu'].includes(s.dispo.etat) ? 'indisponible' : ''}`}>
      <div className="carte-cadre">
        <button type="button" className="carte-affiche" onClick={() => ouvrir(s)} aria-label={`${s.titre}${s.type === 'serie' ? ', série' : ''}, ${texteDispo(s.dispo, s)}. Ouvrir la fiche`}>
          {s.type === 'serie' && <span className="type-serie" aria-hidden="true">Série</span>}
          <Affiche film={s} />
          {n && (
            <span className="note" aria-hidden="true">
              {n.origine && <span className="note-origine">{n.origine} </span>}
              {surCinq(n.note)}
            </span>
          )}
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

/** Les listes du moment (films et séries), relues tant que des titres sont en cours de vérification. Sans Sonarr : les films seuls. */
function useListes() {
  const [liste, setListe] = useState(gardes.liste)
  const [erreur, setErreur] = useState('')
  const enCours = liste?.some((s) => s.dispo.etat === 'attente')
  /** Une liste gardée se montre tout de suite, puis se relit une fois. */
  const relue = useRef(false)
  useEffect(() => {
    let fini = false
    const lire = async () => {
      const [films, series] = await Promise.allSettled([api('GET', 'decouverte'), api('GET', 'decouverte/series')])
      if (fini) return
      relue.current = true
      if (films.status === 'rejected' && series.status === 'rejected') return setErreur(films.reason.message)
      setListe((gardes.liste = [...(films.status === 'fulfilled' ? films.value : []), ...(series.status === 'fulfilled' ? series.value : [])]))
      setErreur('')
    }
    if (liste === null || enCours || !relue.current) {
      const t = setTimeout(lire, relue.current && liste ? 4000 : 0)
      return () => {
        fini = true
        clearTimeout(t)
      }
    }
  }, [liste, enCours])
  return { liste, erreur, enCours }
}

/** Ta liste Letterboxd (Paramètres, Affichage), relue tant que Radarr reconnaît ses films ou que les sources les vérifient. */
function useTaListe() {
  const [liste, setListe] = useState(gardes.taListe)
  const attend = Boolean(liste && (liste.enCours || liste.titres.some((s) => s.dispo.etat === 'attente')))
  const relue = useRef(false)
  useEffect(() => {
    if (relue.current && !attend) return
    let fini = false
    const lire = async () => {
      try {
        const l = await api('GET', 'decouverte/liste')
        if (!fini) setListe((gardes.taListe = l))
      } catch {
        // sans elle, la page reste la même
        if (!fini) setListe((l) => l ?? { titres: [], enCours: 0 })
      }
      relue.current = true
    }
    const t = setTimeout(lire, relue.current ? 4000 : 0)
    return () => {
      fini = true
      clearTimeout(t)
    }
  }, [liste, attend])
  return liste
}

/** Tout ce que les sources ont. Séance l'explore en arrière-plan : on redemande jusqu'à ce qu'elle ait fini. */
function useSources() {
  const [etat, setEtat] = useState(() => gardes.sources ?? { titres: [], avancement: null, fini: false, recu: false })
  useEffect(() => {
    let fini = false
    let minuteur
    let version = gardes.sources?.version ?? ''
    const lire = async () => {
      try {
        const r = await api('GET', `decouverte/sources?v=${version}`)
        if (fini) return
        version = r.version
        setEtat((e) => (gardes.sources = { titres: r.titres ?? e.titres, avancement: r.avancement, fini: !r.avancement, recu: true, version }))
        if (r.avancement) minuteur = setTimeout(lire, 5000)
      } catch {
        if (fini) return
        setEtat((e) => ({ ...e, recu: true }))
        minuteur = setTimeout(lire, 15000)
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

/**
 * Les notes d'AlloCiné des cartes. Séance les prépare en arrière-plan, celles de l'écran d'abord : on redemande tant
 * qu'il en manque. ecran : ce qui est montré ; vue : ce qui le change.
 */
function useNotes(titres, ecran, vue, actif) {
  const [notes, setNotes] = useState(gardes.notes)
  const voulus = useMemo(() => aNoter(titres), [titres])
  const derniers = useRef(voulus)
  derniers.current = voulus
  const pret = actif && voulus.length > 0
  const nombre = voulus.length
  useEffect(() => {
    if (!pret) return
    let fini = false
    let minuteur
    const lire = async () => {
      try {
        const r = await api('POST', 'avis/notes', { titres: [...new Set([...ecran.current, ...derniers.current])] })
        if (fini) return
        setNotes((gardes.notes = r.notes))
        if (r.reste) minuteur = setTimeout(lire, 10000)
      } catch {
        // sans elles, les cartes gardent la note des listes
        if (!fini) setNotes((n) => n ?? {})
      }
    }
    minuteur = setTimeout(lire, 50)
    return () => {
      fini = true
      clearTimeout(minuteur)
    }
  }, [pret, nombre, vue, ecran])
  return notes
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
  const { prefs, ajouter, estAjoute, ouvrirTitre } = useSeance()
  const { liste, erreur, enCours } = useListes()
  const sources = useSources()
  const taListe = useTaListe()
  const typeVoulu = useParametre('type')
  const type = TYPES.some(([k]) => k === typeVoulu) ? typeVoulu : ''
  const genreVoulu = useParametre('genre')
  const rangeeVoulue = useParametre('liste')
  const rangee = rangeeVoulue === TA_LISTE || definitions().some((d) => d.cle === rangeeVoulue) ? rangeeVoulue : ''
  const triVoulu = useParametre('tri')
  const tri = TRIS.some(([k]) => k === triVoulu) ? triVoulu : TRIS[0][0]
  const maximum = Math.max(PAS, Number(useParametre('nombre')) || 0)
  const filtres = useRef(null)
  /** Déjà vue : tout est là d'emblée, sans refaire son entrée. */
  const [revenue] = useState(() => Boolean(gardes.liste && gardes.sources))

  const verifies = liste?.filter((s) => s.sorti && s.dispo.etat !== 'attente').length ?? 0
  const aVerifier = liste?.filter((s) => s.sorti).length ?? 0
  const reunis = useMemo(() => fusionner(liste ?? [], sources.titres), [liste, sources.titres])
  const ecran = useRef([])
  const vue = [type, genreVoulu, rangee, tri, maximum].join('|')
  const parAllocine = prefs.notes === 'allocine'
  const [patience, setPatience] = useState(true)
  useEffect(() => {
    const m = setTimeout(() => setPatience(false), PATIENCE)
    return () => clearTimeout(m)
  }, [])
  // Listes, sources et notes arrivent séparément : la page attend les trois, pour ne se dessiner qu'une fois.
  const reunie = Boolean(liste || erreur) && sources.recu
  const notes = useNotes(reunis, ecran, vue, parAllocine && (reunie || !patience))
  const [prete, setPrete] = useState(false)
  if (!prete && (!patience || (reunie && (notes || !parAllocine || !reunis.length)))) setPrete(true)
  // L'ordre suit les notes connues à l'arrivée : celles qui suivent changent les cartes, pas leur place.
  const ordre = useRef(null)
  if (prete && ordre.current?.vue !== vue) ordre.current = { vue, notes: notes ?? {} }
  const rangement = ordre.current?.notes
  const tout = useMemo(() => avecNotes(reunis, rangement ?? {}), [reunis, rangement])
  // Seulement ce que tes sources ont vraiment, et en VF si c'est ce que tu veux.
  const disponibles = useMemo(() => (prete ? tout.filter((s) => s.dispo.etat === 'ok' && (prefs.langue !== 'vf' || s.dispo.francais)) : []), [tout, prefs.langue, prete])
  const precision = prefs.langue === 'vf' ? ' en VF' : ''
  const duType = useMemo(() => disponibles.filter((s) => !type || (s.type ?? 'film') === type), [disponibles, type])
  const genres = useMemo(() => {
    const n = new Map()
    for (const s of duType) for (const g of genresDe(s)) n.set(g, (n.get(g) ?? 0) + 1)
    return [...n].filter(([g, total]) => total >= 5 || g === genreVoulu).sort((a, b) => b[1] - a[1]).map(([g]) => g)
  }, [duType, genreVoulu])
  const rangees = useMemo(() => composer(duType, 24, undefined, prefs.notes), [duType, prefs.notes])
  // Ta liste : ce que tes sources ont d'abord (en VF si tu la veux), puis ce qui se vérifie, puis le reste. Chaque film
  // garde la place qu'il avait en arrivant : une vérification qui aboutit change sa carte, pas son rang.
  const placesListe = useRef(null)
  const maListe = useMemo(() => {
    if (!prete || type === 'serie' || !taListe?.titres.length) return []
    const parCle = new Map(tout.map((s) => [cleDe(s), s]))
    // Les sources explorées ont peut-être déjà vu le film.
    const l = taListe.titres.map((s) => {
      const t = parCle.get(cleDe(s))
      return t?.dispo.etat === 'ok' && s.dispo.etat !== 'ok' ? { ...s, dispo: t.dispo } : s
    })
    const rang = (s) => (s.dispo.etat === 'ok' ? (prefs.langue === 'vf' && !s.dispo.francais ? 1 : 0) : s.dispo.etat === 'attente' ? 2 : 3)
    const places = (placesListe.current ??= new Map())
    l.forEach((s, i) => !places.has(cleDe(s)) && places.set(cleDe(s), rang(s) * 1e5 + i))
    return [...l].sort((a, b) => places.get(cleDe(a)) - places.get(cleDe(b)))
  }, [prete, type, taListe, tout, prefs.langue])

  // Un genre ou « Tout voir » : une grille, à la place des rangées.
  const grille = useMemo(() => {
    if (!genreVoulu && !rangee) return null
    if (rangee === TA_LISTE) return { titre: [TITRE_LISTE, genreVoulu && majuscule(S(genreVoulu))].filter(Boolean).join(' · '), titres: maListe.filter((s) => !genreVoulu || genresDe(s).includes(genreVoulu)), liste: true }
    const d = definitions(undefined, prefs.notes).find((x) => x.cle === rangee)
    const l = duType.filter((s) => (!d || d.prend(s)) && (!genreVoulu || genresDe(s).includes(genreVoulu)))
    return { titre: [d?.titre, genreVoulu && majuscule(S(genreVoulu))].filter(Boolean).join(' · '), titres: TRIS.find((t) => t[0] === tri)[2](l, prefs.notes) }
  }, [duType, genreVoulu, rangee, tri, prefs.notes, maListe])
  ecran.current = (grille ? grille.titres.slice(0, maximum) : [...maListe.slice(0, VUS * 2), ...rangees.flatMap((r) => r.titres.slice(0, VUS)), ...rangees.flatMap((r) => r.titres.slice(VUS))]).map(cleDe)

  /** Un autre filtre repart du début, sans laisser la page au milieu de la liste précédente. */
  const filtrer = (valeurs) => {
    changerAdresse({ nombre: '', ...valeurs }, { pousser: true })
    const f = filtres.current
    if (f && f.getBoundingClientRect().top < 0) f.scrollIntoView()
  }

  const carte = (s) => <CarteSuggestion key={cleDe(s)} s={notes?.[cleDe(s)] ? { ...s, allocine: notes[cleDe(s)] } : s} notes={prefs.notes} ouvrir={ouvrirTitre} ajouter={ajouter} ajoute={estAjoute(s)} />
  const cherche = enCours || (!sources.fini && sources.avancement)

  return (
    <div className={`decouvrir ${revenue ? 'revenue' : ''}`}>
      <header className="decouvrir-tete">
        <div className="decouvrir-lumiere" aria-hidden="true">
          {(disponibles.length ? disponibles : tout).filter((s) => s.affiche).slice(0, 5).map((s) => (
            <Affiche key={cleDe(s)} film={s} classe="lumiere-affiche" />
          ))}
        </div>
        <h1>Découvrir</h1>
        <div className="decouvrir-intro">
          <p className="texte-second">Les films et les séries dont on parle, et tout ce que tes sources ont{precision}.</p>
          {cherche && (
            <span className="verification">
              <span className="point-vivant" aria-hidden="true" />
              {sources.avancement ? texteAvancement(sources.avancement) : `Vérification sur tes sources : ${verifies} sur ${aVerifier}`}
            </span>
          )}
        </div>
      </header>

      <div className="decouvrir-filtres" ref={filtres}>
        <div className="segment" role="group" aria-label="Films ou séries">
          {TYPES.map(([k, nom]) => (
            <button key={k} type="button" aria-pressed={type === k} onClick={() => filtrer({ type: k, liste: '' })}>
              {nom}
            </button>
          ))}
        </div>
        <label className="preference decouvrir-genre">
          <span>Genre</span>
          <select value={genreVoulu} onChange={(e) => filtrer(e.target.value ? { genre: e.target.value } : { genre: '', liste: '' })}>
            <option value="">Tous les genres</option>
            {[...new Set([...genres, ...(genreVoulu ? [genreVoulu] : [])])].map((g) => (
              <option key={g} value={g}>
                {majuscule(S(g))}
              </option>
            ))}
          </select>
        </label>
        <Preferences {...prefs} />
      </div>

      {erreur && !liste && !disponibles.length ? (
        <p className="vide">{erreur}</p>
      ) : grille ? (
        <section className="decouvrir-grille" aria-label={grille.titre}>
          <div className="decouvrir-grille-tete">
            <button type="button" className="bouton discret petit" onClick={() => filtrer({ genre: '', liste: '' })}>
              <Icone nom="gauche" taille={16} />
              Retour
            </button>
            <h2>
              {grille.titre}
              <span className="compte">{grille.titres.length}</span>
            </h2>
            {!grille.liste && <label className="preference">
              <span>Trier</span>
              <select value={tri} onChange={(e) => filtrer({ tri: e.target.value === TRIS[0][0] ? '' : e.target.value })}>
                {TRIS.map(([k, nom]) => (
                  <option key={k} value={k}>{nom}</option>
                ))}
              </select>
            </label>}
          </div>
          {grille.titres.length ? <div className="grille">{grille.titres.slice(0, maximum).map(carte)}</div> : <p className="vide">Rien ici pour l’instant.</p>}
          {grille.titres.length > maximum && (
            <button type="button" className="bouton discret decouvrir-plus" onClick={() => changerAdresse({ nombre: String(maximum + PAS) })}>
              Voir plus ({grille.titres.length - maximum} restants)
            </button>
          )}
        </section>
      ) : (
        <div className="rangees">
          {maListe.length > 0 && (
            <Rangee
              titre={TITRE_LISTE}
              nombre={maListe.length}
              action={
                maListe.length > 24 && (
                  <button type="button" className="pastille tout-voir" aria-label={`Tout voir : ${TITRE_LISTE}`} onClick={() => filtrer({ liste: TA_LISTE })}>
                    Tout voir
                  </button>
                )
              }
            >
              {maListe.slice(0, 24).map(carte)}
            </Rangee>
          )}
          {rangees.map((r) => (
            <Rangee
              key={r.cle}
              titre={r.titre}
              nombre={r.total}
              action={
                r.total > r.titres.length && (
                  <button type="button" className="pastille tout-voir" aria-label={`Tout voir : ${r.titre}`} onClick={() => filtrer({ liste: r.cle })}>
                    Tout voir
                  </button>
                )
              }
            >
              {r.titres.map(carte)}
            </Rangee>
          ))}
          {!disponibles.length && (cherche || !prete ? (
            <div className="rangee-fantome" aria-hidden="true">
              {Array.from({ length: 7 }, (_, i) => <span key={i} className="affiche" style={{ '--i': i }} />)}
            </div>
          ) : (
            <p className="vide">Aucun de ces titres n’est sur tes sources{precision} pour l’instant.</p>
          ))}
        </div>
      )}

    </div>
  )
}
