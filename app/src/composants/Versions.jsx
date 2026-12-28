import { useEffect, useMemo, useRef, useState } from 'react'
import { useSeance } from '../App.jsx'
import { S } from '../langue.js'
import { accord, api, entier, taille } from '../outils.js'
import { resolutionDe } from '../preferences.jsx'
import { BoutonIci } from './BoutonIci.jsx'
import { Icone } from './Icone.jsx'
import { peutIci } from '../livraisons.js'
import { Dialogue, useDernier } from './Dialogue.jsx'

const Mo = 1024 ** 2
const MINIMUM = { 2160: 2000 * Mo, 1080: 800 * Mo, 720: 400 * Mo }
const MINIMUM_EPISODE = { 2160: 800 * Mo, 1080: 250 * Mo, 720: 150 * Mo }
const estPack = (v) => /complète|^Saisons/.test(v.portee ?? '')
const RESOLUTIONS = [
  [2160, '2160p'],
  [1080, '1080p'],
  [720, '720p'],
  [0, 'Autres']
]
const LANGUES = [
  ['toutes', 'Toutes'],
  ['vf', 'VF'],
  ['vo', 'VO']
]
const classeDe = (r) => (r >= 2160 ? 2160 : r >= 1080 ? 1080 : r >= 720 ? 720 : 0)
const francais = (v) => v.langues.includes('French')
const enVo = (v) => !v.langues.length || v.langues.some((l) => l !== 'French')
const langueOk = (v, l) => l === 'toutes' || (l === 'vf' ? francais(v) : enVo(v))

/** Repère de langue court : ce qui compte pour choisir, pas la liste complète. */
export function repere(v) {
  if (francais(v)) return v.langues.length > 1 ? 'VF + VO' : 'VF'
  return v.langues.length ? 'VO' : ''
}
/** « 1080p VF + VO · 9,8 Go » */
export const libelle = (v) => `${[/^Épisode/.test(v.portee ?? '') && S(v.portee), v.resolution ? `${v.resolution}p` : v.qualite, repere(v)].filter(Boolean).join(' ')} · ${taille(v.taille)}`
/** Le nom de version, sans les points ni le bruit technique de fin. */
const lisible = (t) => t.replace(/\[[^\]]*\]$/, '').replace(/[._]/g, ' ').replace(/\s+/g, ' ').trim()
const solide = (v) => (v.pairs ?? 99) >= 3 && v.taille >= ((/^Épisode/.test(v.portee ?? '') ? MINIMUM_EPISODE : MINIMUM)[classeDe(v.resolution)] ?? 0)

/** La version que Séance prendrait : celle de Radarr, ou à défaut la meilleure selon tes préférences. */
function conseillee(liste, { leger, langue, resolution, verifie }) {
  if (verifie) {
    const ok = liste.filter((v) => !v.refus && v.verifiee && !v.actuelle && !v.incrustes)
    if (!ok.length) return null
    if (!leger) return ok.reduce((a, b) => (b.rang < a.rang ? b : a))
    return ok.filter(solide).sort((a, b) => a.taille - b.taille)[0] ?? null
  }
  let ok = liste.filter((v) => solide(v) && !v.actuelle && !v.incrustes && v.qualite !== 'Filmé en salle' && langueOk(v, langue === 'tous' ? 'toutes' : langue) && (!resolution || classeDe(v.resolution) === resolution))
  // Pour une saison : un pack complet plutôt qu'un épisode isolé.
  if (ok.some(estPack)) ok = ok.filter(estPack)
  return ok.sort(leger ? (a, b) => a.taille - b.taille : (a, b) => (b.pairs ?? 0) - (a.pairs ?? 0))[0] ?? null
}

/** Avant l'avis de Radarr : la 1080p d'abord, celle que veulent la plupart des profils. */
const PREFERENCE = { 1080: 0, 2160: 1, 720: 2, 0: 3 }
const TRIS = {
  conseil: ['Conseillé', (a, b) => (a.rang ?? 999) - (b.rang ?? 999) || PREFERENCE[classeDe(a.resolution)] - PREFERENCE[classeDe(b.resolution)] || (b.pairs ?? 0) - (a.pairs ?? 0)],
  leger: ['Le plus léger', (a, b) => a.taille - b.taille],
  partage: ['Le plus partagé', (a, b) => (b.pairs ?? 0) - (a.pairs ?? 0)]
}
/** Les versions déjà trouvées d'un titre pas encore ajouté : rouvrir sa fiche ne réinterroge pas les sources. */
const GARDE = 10 * 60_000
const trouvees = new Map()
/** Sur la fiche, la liste montre d'abord les premières. */
const PREMIERES = 8
const AUCUNE = { profil: '', profils: [], leger: false, langue: 'vo' }

/**
 * Voir et choisir une version d'un film, ou d'une saison de série. Chaque source répond dès qu'elle peut.
 * Pour un titre déjà dans ta liste, Radarr (ou Sonarr) juge aussi chaque version.
 * Pour un titre pas encore ajouté, rien n'est ajouté tant qu'on ne choisit pas.
 */
export function useVersions({ cible, prefs = AUCUNE, termine }) {
  const { agir, actualiser, confirmer } = useSeance()
  const { profil, profils, leger, langue } = prefs
  /** { id, numero } : seulement les versions de cet épisode. */
  const episode = cible?.episode
  const serie = cible?.type === 'serie'
  const [saison, setSaison] = useState(1)
  useEffect(() => {
    if (cible?.type === 'serie') setSaison(cible.saison ?? cible.saisons?.[0] ?? 1)
  }, [cible])
  const [parGuid, setParGuid] = useState(() => new Map())
  const [sources, setSources] = useState({ total: 0, repondu: 0, pret: false })
  const [radarr, setRadarr] = useState('attente')
  const [erreur, setErreur] = useState('')
  const [envoi, setEnvoi] = useState('')
  const [resolution, setResolution] = useState('toutes')
  const [filtreLangue, setFiltreLangue] = useState('toutes')
  const [tri, setTri] = useState('conseil')
  const courant = useRef(null)
  const vue = useDernier(cible)

  useEffect(() => {
    // Une seule série de demandes par ouverture et par saison (le mode strict de React rejoue les effets).
    if (!cible) return void (courant.current = null)
    if (cible.type === 'serie' && saison !== (cible.saison ?? cible.saisons?.[0] ?? 1) && !courant.current) return
    const demande = { cible, saison }
    if (courant.current?.cible === cible && courant.current?.saison === saison) return
    courant.current = demande
    const fini = () => courant.current !== demande
    const deja = cible.type === 'serie' ? cible.serieId : cible.filmId
    setParGuid(new Map())
    setSources({ total: 0, repondu: 0, pret: false })
    setRadarr(deja ? 'attente' : 'sans')
    setErreur('')
    setResolution('toutes')
    setFiltreLangue(langue === 'vf' ? 'vf' : langue === 'vo' ? 'vo' : 'toutes')
    setTri(leger ? 'leger' : 'conseil')
    const fusionner = (liste, deRadarr) =>
      !fini() &&
      setParGuid((m) => {
        const n = new Map(m)
        for (const v of liste) {
          const avant = n.get(v.guid)
          n.set(v.guid, deRadarr ? { ...avant, ...v, source: avant?.source ?? v.source, langues: v.langues.length ? v.langues : (avant?.langues ?? []) } : (avant ?? v))
        }
        return n
      })

    const cle = `${cible.type === 'serie' ? `s${cible.tvdbId}.${saison}.${cible.episode?.numero ?? ''}` : `f${cible.tmdbId}`}`
    const gardees = !deja && trouvees.get(cle)
    if (gardees && Date.now() - gardees.date < GARDE) {
      fusionner(gardees.liste, false)
      setSources({ total: 0, repondu: 0, pret: true })
      return
    }
    // Les sources, une par une : les premières versions s'affichent en une ou deux secondes.
    ;(async () => {
      try {
        const actives = (await api('GET', 'sources')).filter((s) => s.active && !(s.enPanneJusqua && Date.parse(s.enPanneJusqua) > Date.now()))
        if (fini()) return
        setSources({ total: actives.length, repondu: 0, pret: true })
        const titres = [cible.titre, cible.titreOriginal].filter((t, i, l) => t && /^[\p{Script=Latin}\d\s\p{P}\p{S}]+$/u.test(t) && l.indexOf(t) === i)
        const params = new URLSearchParams([...titres.map((t) => ['titre', t]), cible.type === 'serie' ? ['saison', String(saison)] : ['annee', String(cible.annee || '')], ...(cible.episode ? [['episode', String(cible.episode.numero)]] : [])])
        const route = cible.type === 'serie' ? 'versions/apercu-serie' : 'versions/apercu'
        const toutes = []
        let pannes = 0
        await Promise.all(
          actives.map(async (s) => {
            try {
              const l = await api('GET', `${route}?${params}&source=${s.id}`)
              toutes.push(...l)
              fusionner(l, false)
            } catch {
              pannes++
              // une source en panne n'empêche pas les autres
            }
            if (!fini()) setSources((x) => ({ ...x, repondu: x.repondu + 1 }))
          })
        )
        if (!deja && toutes.length && !pannes) trouvees.set(cle, { date: Date.now(), liste: toutes })
      } catch {
        if (!fini()) setSources({ total: 0, repondu: 0, pret: true })
      }
    })()

    // Titre déjà dans ta liste : Radarr (ou Sonarr) juge les versions en même temps.
    if (deja)
      (async () => {
        try {
          fusionner(await api('GET', cible.type === 'serie' ? `series/${deja}/versions?saison=${saison}${cible.episode ? `&episode=${cible.episode.id}` : ''}` : `films/${deja}/versions`), true)
          if (!fini()) setRadarr('ok')
        } catch (e) {
          if (fini()) return
          setErreur(e.message)
          setRadarr('erreur')
        }
      })()
  }, [cible, saison, leger, langue])

  const liste = useMemo(() => [...parGuid.values()], [parGuid])
  const sourcesFinies = sources.pret && sources.repondu >= sources.total
  const conseil = radarr === 'ok' || (radarr === 'sans' && sourcesFinies) ? conseillee(liste, { leger, langue, resolution: resolutionDe(profils.find((p) => String(p.id) === String(profil))?.nom), verifie: radarr === 'ok' }) : null
  const filtrees = liste.filter((v) => langueOk(v, filtreLangue))
  const nombres = Object.fromEntries(RESOLUTIONS.map(([r]) => [r, filtrees.filter((v) => !v.refus && classeDe(v.resolution) === r).length]))
  const visibles = filtrees.filter((v) => resolution === 'toutes' || classeDe(v.resolution) === resolution)
  const acceptees = visibles.filter((v) => !v.refus).sort(TRIS[tri][1])
  if (conseil && tri !== 'partage' && acceptees.includes(conseil)) acceptees.splice(acceptees.indexOf(conseil), 1), acceptees.unshift(conseil)
  const refusees = visibles.filter((v) => v.refus).sort(TRIS[tri][1])
  const enAttente = !sourcesFinies || radarr === 'attente'

  const deja = serie ? cible?.serieId : cible?.filmId
  const logiciel = serie ? 'Sonarr' : 'Radarr'
  // Un fichier est déjà là (le film, ou des épisodes de cette saison) : choisir une version le remplace.
  const remplace = episode ? Boolean(episode.aFichier) : serie ? Boolean(cible?.saisonsPleines?.includes(saison)) : Boolean(cible?.aFichier)
  /** ici : envoyé sur cet appareil dès que c'est prêt, puis supprimé du serveur. */
  const choisir = async (v, ici = false) => {
    const ou = ici ? { ici: true } : {}
    if (remplace && !(await confirmer('Remplacer ta version ?', `Séance télécharge celle-ci, puis remplace ${episode ? 'l’épisode que tu as' : serie ? 'les épisodes que tu as' : 'ton fichier actuel'}. L’ancien sera supprimé quand le nouveau sera prêt.`, 'Remplacer'))) return
    setEnvoi(v.guid)
    const envoyer = () => {
      if (serie) return deja ? api('POST', `series/${deja}/versions`, { guid: v.guid, indexerId: v.indexerId, saison, episode: episode?.id, ...ou }) : api('POST', 'versions/choisir-serie', { tvdbId: cible.tvdbId, profil, langue, saison, guid: v.guid, ...ou })
      return deja ? api('POST', `films/${deja}/versions`, { guid: v.guid, indexerId: v.indexerId }) : api('POST', 'versions/choisir', { tmdbId: cible.tmdbId, profil, langue, guid: v.guid, ...ou })
    }
    const ok = await agir(envoyer, ici ? `${cible.titre} arrivera ici dès que c’est prêt, puis disparaîtra du serveur.` : deja ? 'Version choisie.' : `${cible.titre} ${serie ? 'ajoutée' : 'ajouté'} avec cette version.`)
    setEnvoi('')
    if (ok) {
      void actualiser()
      courant.current = null
      termine?.()
    }
  }

  return {
    vue, serie, logiciel, saison, setSaison, sources, radarr, erreur, envoi, enAttente, leger, conseil, choisir,
    liste, acceptees, refusees, nombres, resolution, setResolution, filtreLangue, setFiltreLangue, tri, setTri
  }
}

/** Ce que « Ajouter » prendra. La ligne est toujours là : la version change, les boutons ne bougent pas. */
export const VersionPrise = ({ v }) => <p className="version-prise">{v ? `Version : ${libelle(v)}` : 'Version : au choix de Séance'}</p>

/**
 * La liste et ses filtres. Dans une fenêtre, toucher une version la prend. Sur la fiche (page), on la choisit
 * d'abord : { prise, prendre, verbe, bouton }, `bouton` montrant l'action sur la ligne choisie.
 */
export function PanneauVersions({ versions, page = null }) {
  const { etat } = useSeance()
  const { vue, logiciel, saison, setSaison, sources, radarr, erreur, envoi, enAttente, leger, conseil, choisir, liste, acceptees, refusees, nombres, resolution, setResolution, filtreLangue, setFiltreLangue, tri, setTri } = versions
  const [toutes, setToutes] = useState(false)
  const montrees = page && !toutes ? acceptees.slice(0, PREMIERES) : acceptees

  const ligne = (v, i) => (
    <li key={v.guid} className={page?.prise === v ? `prise ${page.bouton ? 'ouverte' : ''}` : ''} style={{ '--i': Math.min(i, 12) }}>
      <button type="button" className={`version ${v.refus ? 'refusee' : ''} ${v === conseil ? 'conseillee' : ''}`} aria-pressed={page ? page.prise === v : undefined} onClick={() => (page ? page.prendre(v) : choisir(v))} disabled={Boolean(envoi)}>
        <span className="version-qualite">
          <strong>{S(v.qualite) || 'Qualité inconnue'}</strong>
          {v.portee && <span className={`version-portee ${estPack(v) ? 'pack' : ''}`}>{S(v.portee)}</span>}
          {repere(v) && <span className={`version-langue ${francais(v) ? 'vf' : ''}`}>{repere(v)}</span>}
          {v.actuelle && <span className="version-portee">Celle que tu as</span>}
          {v.incrustes && <span className="version-incrustes" title="Le nom de la version annonce des sous-titres écrits dans l’image : ils ne s’enlèvent pas.">Sous-titres incrustés</span>}
          {v === conseil && <span className="version-conseil">{leger ? 'La plus légère' : 'Conseillée'}</span>}
          {radarr === 'ok' && !v.verifiee && <span className="version-langue" title={`Trouvée par une source mais absente de la recherche de ${logiciel} : il la jugera à l’envoi.`}>Non vérifiée</span>}
        </span>
        <span className="version-taille">{taille(v.taille)}</span>
        <span className="version-pairs">{v.pairs === null ? '' : accord(v.pairs, 'source', 'sources', entier(v.pairs))}</span>
        {page ? <span className="version-rond" aria-hidden="true" /> : <span className="version-choisir">{envoi === v.guid ? 'Envoi…' : 'Choisir'}</span>}
        <span className="version-titre">
          {page?.bouton && page.prise === v && (
            <span className="version-rappel">
              {taille(v.taille)}
              {v.pairs !== null && ` · ${accord(v.pairs, 'source', 'sources', entier(v.pairs))}`}
              {' · '}
            </span>
          )}
          {lisible(v.titre)}
          {v.source && <span className="texte-tertiaire"> · {v.source}</span>}
        </span>
        {v.refus && <span className="version-refus">{S(v.refus)}</span>}
      </button>
      {/* Les boutons prennent la place de la taille, qui passe sous le titre : la ligne ne bouge pas. */}
      {page && (
        <div className="version-actions" ref={(el) => el && (el.inert = !(page.bouton && page.prise === v))}>
          <div className="paire">
              <button type="button" className="bouton ambre petit" onClick={() => choisir(v)} disabled={Boolean(envoi) || v.actuelle}>
                <Icone nom={page.ici ? 'plus' : 'coche'} taille={16} />
                {envoi === v.guid ? 'Envoi…' : page.verbe}
              </button>
              {page.ici && <BoutonIci petit prendre={() => choisir(v, true)} disabled={Boolean(envoi)} />}
          </div>
        </div>
      )}
    </li>
  )

  const etatRadarr = { attente: ` · ${logiciel} vérifie chaque version selon tes réglages…`, ok: ' · vérifiées selon tes réglages', sans: ` · ${logiciel} vérifiera celle que tu choisis`, erreur: '' }[radarr]
  return (
    <div className={page ? `versions-page ${page.ici && peutIci(etat) ? 'deux' : ''}` : 'dialogue-colonne'}>
      {!page && vue?.type === 'serie' && !vue.episode && vue.saisons?.length > 1 && (
        <div className="filtres versions-saisons" role="group" aria-label="Saison">
          {vue.saisons.map((n) => (
            <button key={n} type="button" className="pastille" aria-pressed={saison === n} onClick={() => setSaison(n)} disabled={Boolean(envoi)}>
              Saison {n}
            </button>
          ))}
        </div>
      )}
      <div className="versions-etat" role="status">
        <span className={`fil-attente ${enAttente || envoi ? '' : 'fini'}`} aria-hidden="true" />
        <p className="texte-second">
          {envoi && !(vue?.filmId || vue?.serieId)
            ? `${logiciel} prépare le téléchargement de cette version. Ça peut prendre une demi-minute.`
            : `${sources.pret && sources.repondu < sources.total ? `${accord(sources.repondu, 'source', 'sources')} sur ${sources.total} ont répondu` : accord(liste.length, 'version', 'versions')}${etatRadarr}`}
        </p>
        {erreur && <p className="souci">{erreur}</p>}
      </div>

      <div className="versions-filtres">
        <div className="filtre-groupe">
          <span className="filtre-nom" id="vf-langue">Langue</span>
        <div className="filtres" role="group" aria-labelledby="vf-langue">
          {LANGUES.map(([k, nom]) => (
            <button key={k} type="button" className="pastille" aria-pressed={filtreLangue === k} onClick={() => setFiltreLangue(k)}>
              {nom}
            </button>
          ))}
        </div>
        </div>
        <label className="tri filtre-groupe">
          <span className="filtre-nom">Trier</span>
          <select value={tri} onChange={(e) => setTri(e.target.value)}>
            {Object.entries(TRIS).map(([k, [nom]]) => (
              <option key={k} value={k}>
                {nom}
              </option>
            ))}
          </select>
        </label>
        {liste.length > 0 && (
          <div className="filtre-groupe resolutions">
          <span className="filtre-nom" id="vf-resolution">Résolution</span>
          <div className="filtres" role="group" aria-labelledby="vf-resolution">
            <button type="button" className="pastille" aria-pressed={resolution === 'toutes'} onClick={() => setResolution('toutes')}>
              Toutes
            </button>
            {RESOLUTIONS.filter(([r]) => nombres[r] > 0).map(([r, nom]) => (
              <button key={r} type="button" className="pastille" aria-pressed={resolution === r} onClick={() => setResolution(r)}>
                {nom} <span className="compte">{nombres[r]}</span>
              </button>
            ))}
          </div>
          </div>
        )}
      </div>

      <div className={page ? '' : 'versions-corps dialogue-defile'}>
        {!enAttente && !liste.length && !erreur && <p className="texte-second">Aucune version trouvée pour l’instant sur tes sources.</p>}
        {liste.length > 0 && !acceptees.length && !refusees.length && <p className="texte-second">Aucune version avec ces filtres.</p>}
        {acceptees.length > 0 && <ul className="versions">{montrees.map(ligne)}</ul>}
        {montrees.length < acceptees.length && (
          <button type="button" className="bouton discret versions-plus" onClick={() => setToutes(true)}>
            Voir les {acceptees.length} versions
          </button>
        )}
        {refusees.length > 0 && (
          <details className="versions-refusees" open={!page && !acceptees.length}>
            <summary>
              Refusées par tes réglages <span className="compte">{refusees.length}</span>
            </summary>
            <ul className="versions">{refusees.map(ligne)}</ul>
          </details>
        )}
      </div>
      <p className="versions-pied texte-second">{vue?.filmId || vue?.serieId ? 'Fermer ne change rien.' : 'Rien n’est ajouté ni téléchargé tant que tu ne choisis pas une version.'}</p>
    </div>
  )
}

/** Les versions dans une fenêtre : d'une saison d'une série déjà suivie, ou d'un épisode. */
export function Versions({ cible, fermer, prefs = AUCUNE }) {
  const versions = useVersions({ cible, prefs, termine: () => fermer(true) })
  const { vue } = versions
  const titre = vue ? (vue.episode ? `${vue.titre} : saison ${vue.saison}, épisode ${vue.episode.numero}` : vue.type === 'serie' ? `Versions de ${vue.titre}` : `Versions de ${vue.titre}${vue.annee ? ` (${vue.annee})` : ''}`) : ''
  return (
    <Dialogue ouvert={Boolean(cible)} fermer={() => fermer(false)} titre={titre} classe="dialogue-versions">
      <PanneauVersions versions={versions} />
    </Dialogue>
  )
}
