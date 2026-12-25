// Transforme les réponses de Radarr, Sonarr, Prowlarr et qBittorrent en ce que l'interface affiche. Sans entrée-sortie.

/** Affiches : TMDB pour les films, TheTVDB (Sonarr) et TVmaze pour les séries. Aucune autre adresse ne sort. */
const AUTRES_AFFICHES = /^https:\/\/(artworks\.thetvdb\.com|static\.tvmaze\.com)\//
export const affiche = (film, taille = 'w342') => {
  const url = film.remotePoster || film.images?.find((i) => i.coverType === 'poster')?.remoteUrl || ''
  if (/^https:\/\/image\.tmdb\.org\//.test(url)) return url.replace('/t/p/original/', `/t/p/${taille}/`)
  return AUTRES_AFFICHES.test(url) ? url : ''
}

const PAUSE = /^(paused|stopped)/i

/** Téléchargements en cours : la file de Radarr, précisée par qBittorrent quand il est connecté. */
export function telechargements(file, torrents) {
  const parHash = new Map((torrents ?? []).map((t) => [t.hash.toLowerCase(), t]))
  return file.map((q) => {
    const t = parHash.get((q.downloadId ?? '').toLowerCase())
    const progression = t ? t.progress : q.size > 0 ? 1 - q.sizeleft / q.size : 0
    const messages = (q.statusMessages ?? []).flatMap((m) => m.messages?.length ? m.messages : [m.title]).filter(Boolean)
    let etape = 'telechargement'
    if (/^import(ing|Pending)$/i.test(q.trackedDownloadState)) etape = 'rangement'
    if (/blocked|failed/i.test(q.trackedDownloadState) || q.status === 'failed') etape = 'bloque'
    return {
      id: q.id,
      hash: t?.hash ?? '',
      filmId: q.movieId ?? 0,
      titre: q.movie?.title ?? q.title,
      version: q.title,
      affiche: q.movie ? affiche(q.movie, 'w92') : '',
      progression: Math.max(0, Math.min(1, progression)),
      taille: q.size ?? 0,
      vitesse: t?.dlspeed ?? null,
      reste: t ? (t.eta > 0 && t.eta < 8640000 ? t.eta : null) : secondes(q.timeleft),
      enPause: t ? PAUSE.test(t.state) : q.status === 'paused',
      sansSource: t ? t.state === 'stalledDL' || t.state === 'metaDL' : q.status === 'warning',
      etape,
      message: etape === 'bloque' || q.status === 'warning' ? (q.errorMessage || messages.join(' ')) : ''
    }
  })
}

/** "1.02:03:04" ou "02:03:04" → secondes */
export function secondes(duree) {
  const m = /^(?:(\d+)\.)?(\d+):(\d+):(\d+)/.exec(duree ?? '')
  return m ? (+(m[1] ?? 0) * 24 + +m[2]) * 3600 + +m[3] * 60 + +m[4] : null
}

/** Dernière ligne du journal de sous-titres pour chaque film. */
export function dernierEtat(lignes) {
  const r = {}
  for (const l of lignes) {
    try {
      const e = JSON.parse(l)
      if (e.filmId) r[e.filmId] = e
    } catch {
      // ligne coupée
    }
  }
  return r
}

/** Les mêmes langues sous leur autre code. */
const CODE_PISTE = { fra: 'fre', deu: 'ger', nld: 'dut' }

export function film(m, enCours, sousTitres, langues) {
  const st = sousTitres[m.id]
  const integres = (m.movieFile?.mediaInfo?.subtitles ?? '').split('/').map((x) => CODE_PISTE[x.trim()] ?? x.trim())
  const presentes = langues.sousTitres.filter((l) => integres.includes(l))
  let etat = 'introuvable'
  if (enCours.has(m.id)) etat = 'telechargement'
  else if (m.hasFile) etat = 'pret'
  else if (m.monitored === false) etat = 'arrete'
  else if (!m.isAvailable) etat = 'attente'
  return {
    id: m.id,
    tmdbId: m.tmdbId,
    titre: m.title,
    annee: m.year,
    affiche: affiche(m),
    resume: m.overview ?? '',
    duree: m.runtime ?? 0,
    langue: m.originalLanguage?.name ?? '',
    titreOriginal: m.originalTitle ?? '',
    note: m.ratings?.tmdb?.value ?? null,
    genres: (m.genres ?? []).slice(0, 2),
    etat,
    ajoute: m.added,
    fichier: m.movieFile?.relativePath ?? '',
    qualite: m.movieFile?.quality?.quality?.name ?? '',
    taille: m.movieFile?.size ?? 0,
    sousTitres: !m.hasFile
      ? null
      : {
          etat: st?.etat === 'debut' && Date.now() - Date.parse(st.date) < 1800_000 ? 'encours' : presentes.length ? 'ok' : st && st.etat !== 'debut' ? st.etat : 'absent',
          langues: presentes,
          manquantes: langues.sousTitres.filter((l) => !presentes.includes(l)),
          // Des pistes sont à retirer : appliquer les réglages à ce film a un sens même sans sous-titre manquant.
          filtre: langues.audio.length > 0 || langues.retirer,
          source: st?.source ?? '',
          synchro: st?.synchro ?? null
        }
  }
}

const N = (n) => String(n).padStart(2, '0')

/** Les téléchargements de Sonarr : un pack de saison donne une ligne par épisode, regroupées ici en un seul. */
export function telechargementsSeries(file, torrents) {
  const groupes = new Map()
  for (const q of file) {
    const cle = (q.downloadId || `id${q.id}`).toLowerCase()
    if (!groupes.has(cle)) groupes.set(cle, [])
    groupes.get(cle).push(q)
  }
  return [...groupes.values()].map((g) => {
    const [t] = telechargements([g[0]], torrents)
    const s = g[0].series
    return { ...t, type: 'serie', filmId: 0, serieId: g[0].seriesId ?? 0, titre: s?.title ?? g[0].title, affiche: s ? affiche(s, 'w92') : '', episode: libelleEpisodes(g.map((q) => q.episode).filter(Boolean)) }
  })
}

/** « S02E05 », « S02E05-E06 », « Saison 2 » : ce qu'un téléchargement apporte. */
export function libelleEpisodes(eps) {
  if (!eps.length) return ''
  const saisons = [...new Set(eps.map((e) => e.seasonNumber))].sort((a, b) => a - b)
  if (saisons.length > 1) return `Saisons ${saisons[0]} à ${saisons.at(-1)}`
  const nums = eps.map((e) => e.episodeNumber).sort((a, b) => a - b)
  if (nums.length >= 3) return `Saison ${saisons[0]}`
  return `S${N(saisons[0])}E${nums.map(N).join('-E')}`
}

/** Ce qu'une version de série couvre, d'après son nom : une ou plusieurs saisons entières, ou des épisodes. */
export function portee(titre) {
  const t = ` ${String(titre ?? '').replace(/[._]/g, ' ')} `
  let m = /\bS(\d{1,2}) ?E(\d{1,3})(?:[ -]?E?(\d{1,3}))?\b/i.exec(t)
  if (m) return { saisons: [+m[1]], episodes: m[3] && +m[3] > +m[2] ? [+m[2], +m[3]] : [+m[2]] }
  m = /\b(\d{1,2})x(\d{2,3})\b/.exec(t)
  if (m) return { saisons: [+m[1]], episodes: [+m[2]] }
  m = /\bS(\d{1,2}) ?- ?S?(\d{1,2})\b/i.exec(t) ?? /\b(?:seasons?|saisons?) ?(\d{1,2}) ?(?:-|to|à) ?(\d{1,2})\b/i.exec(t)
  if (m && +m[2] > +m[1]) return { saisons: Array.from({ length: +m[2] - +m[1] + 1 }, (_, i) => +m[1] + i), episodes: [] }
  m = /\bS(\d{1,2})\b/i.exec(t) ?? /\b(?:season|saison) ?(\d{1,2})\b/i.exec(t)
  if (m) return { saisons: [+m[1]], episodes: [] }
  return null
}
export const couvre = (p, saison) => Boolean(p?.saisons.includes(saison))
export function textePortee(p) {
  if (!p) return ''
  if (p.episodes.length) return p.episodes.length > 1 ? `Épisodes ${p.episodes[0]} à ${p.episodes[1]}` : `Épisode ${p.episodes[0]}`
  return p.saisons.length > 1 ? `Saisons ${p.saisons[0]} à ${p.saisons.at(-1)}` : `Saison ${p.saisons[0]} complète`
}

/**
 * Une série de Sonarr. « voulus » : les épisodes suivis déjà diffusés (et ceux qui ont un fichier).
 * etat : telechargement | pret (tout ce qui est voulu est là) | introuvable (il en manque) | attente | arrete
 */
export function serie(s, enCours) {
  const st = s.statistics ?? {}
  const saisons = (s.seasons ?? [])
    .filter((x) => x.seasonNumber > 0)
    .map((x) => ({ numero: x.seasonNumber, suivie: x.monitored, fichiers: x.statistics?.episodeFileCount ?? 0, voulus: x.statistics?.episodeCount ?? 0, total: x.statistics?.totalEpisodeCount ?? 0, taille: x.statistics?.sizeOnDisk ?? 0 }))
  const fichiers = st.episodeFileCount ?? 0
  const voulus = st.episodeCount ?? 0
  let etat = 'introuvable'
  if (enCours.has(s.id)) etat = 'telechargement'
  else if (!s.monitored) etat = 'arrete'
  else if (voulus > 0 && fichiers >= voulus) etat = 'pret'
  else if (voulus === 0) etat = s.previousAiring || saisons.some((x) => x.fichiers) ? (saisons.some((x) => x.suivie) ? 'pret' : 'arrete') : 'attente'
  return {
    id: s.id,
    type: 'serie',
    tvdbId: s.tvdbId,
    titre: s.title,
    annee: s.year,
    affiche: affiche(s),
    resume: s.overview ?? '',
    duree: s.runtime ?? 0,
    langue: s.originalLanguage?.name ?? '',
    note: s.ratings?.value || null,
    genres: (s.genres ?? []).slice(0, 2),
    etat,
    ajoute: s.added,
    statut: s.status ?? '',
    saisons,
    fichiers,
    voulus,
    taille: st.sizeOnDisk ?? 0,
    prochain: s.nextAiring ?? null
  }
}

/** Un film trouvé par Radarr, avant ajout. */
export const filmTrouve = (m, filmId = 0) => ({
  tmdbId: m.tmdbId,
  titre: m.title,
  annee: m.year,
  affiche: affiche(m),
  resume: m.overview ?? '',
  duree: m.runtime ?? 0,
  langue: m.originalLanguage?.name ?? '',
  titreOriginal: m.originalTitle ?? '',
  note: m.ratings?.tmdb?.value ?? null,
  genres: (m.genres ?? []).slice(0, 2),
  sorti: m.isAvailable ?? m.status === 'released',
  filmId
})

/** Une série trouvée par Sonarr, avant ajout. */
export function trouvaille(s) {
  return {
    type: 'serie',
    tvdbId: s.tvdbId,
    titre: s.title,
    annee: s.year,
    affiche: affiche(s),
    resume: s.overview ?? '',
    duree: s.runtime ?? 0,
    langue: s.originalLanguage?.name ?? '',
    note: s.ratings?.value || null,
    genres: (s.genres ?? []).slice(0, 2),
    statut: s.status ?? '',
    saisons: (s.seasons ?? []).filter((x) => x.seasonNumber > 0).map((x) => ({ numero: x.seasonNumber, total: x.statistics?.totalEpisodeCount ?? 0 })),
    sorti: s.status !== 'upcoming',
    serieId: s.id ?? 0
  }
}

/** Une série du moment, d'après le programme de TVmaze. */
export function suggestionSerie(e, dispo) {
  const x = e.show
  return {
    type: 'serie',
    tvdbId: x.externals.thetvdb,
    titre: x.name,
    annee: Number(String(x.premiered ?? '').slice(0, 4)) || 0,
    affiche: AUTRES_AFFICHES.test(x.image?.original ?? '') ? x.image.original : '',
    resume: String(x.summary ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim(),
    duree: x.averageRuntime ?? x.runtime ?? 0,
    langue: x.language ?? '',
    genres: (x.genres ?? []).slice(0, 2),
    note: x.rating?.average ?? null,
    listes: [e.saison === 1 ? 'nouvelle' : 'moment'],
    saison: e.saison,
    sorti: true,
    dispo: dispo ?? { etat: 'attente' }
  }
}

/** Torrents finis que Radarr a déjà rangés : leurs fichiers ne servent plus qu'au partage. */
export function menage(torrents, file, importes) {
  const enFile = new Set(file.map((q) => (q.downloadId ?? '').toLowerCase()))
  return (torrents ?? [])
    .filter((t) => t.progress >= 1 && !enFile.has(t.hash.toLowerCase()) && importes.has(t.hash.toLowerCase()))
    .map((t) => ({ hash: t.hash, nom: t.name, taille: t.size, ratio: t.ratio }))
}

const Mo = 1024 ** 2
const RESOLUTIONS = [[/\b(2160p|4k|uhd)\b/i, 2160], [/\b1080p\b/i, 1080], [/\b720p\b/i, 720], [/\b(480p|576p|dvdrip|dvdscr|xvid)\b/i, 480]]
const ORIGINES = [[/\bremux\b/i, 'Remux'], [/\b(blu-?ray|bdrip|brrip|bdr)\b/i, 'BluRay'], [/\bweb-?dl\b/i, 'WEB-DL'], [/\bwebrip\b/i, 'WEBRip'], [/\bweb\b/i, 'WEB'], [/\bhdtv\b/i, 'HDTV'], [/\bdvd/i, 'DVD'], [/\b(hd-?cam|cam(rip)?|hd-?ts|telesync|ts)\b/i, 'Cam']]
/** Tailles en dessous desquelles une version est sûrement fausse ou très dégradée. */
const MINIMUM = { 2160: 2000 * Mo, 1080: 800 * Mo, 720: 400 * Mo }

/** Les autres langues qu'un nom de version annonce. */
const AUTRES = [[/\b(english|eng)\b/i, 'English'], [/\b(spanish|castellano|espa[nñ]ol|esp|latino)\b/i, 'Spanish'], [/\b(german|deutsch)\b/i, 'German'], [/\b(italian|ita)\b/i, 'Italian']]
/** Seulement après l'année, la saison ou la résolution : « The Good German » n'est pas en allemand. Les sous-titres ne comptent pas. */
function autresLangues(t) {
  const debut = [...t.matchAll(/(?<![a-z0-9])((19|20)\d\d|S\d{1,2}( ?E\d+)?|\d{3,4}p)(?![a-z0-9])/gi)].find((m) => m.index > 0)?.index
  if (debut === undefined) return []
  const l = '(english|eng|spanish|castellano|espa[nñ]ol|esp|german|deutsch|italian|ita)'
  const fin = t.slice(debut).replace(new RegExp(`\\b(${l}[ ,+-]*subs?|subs?( ${l})+)\\b`, 'gi'), ' ')
  return AUTRES.filter(([r]) => r.test(fin)).map(([, nom]) => nom)
}

/** Ce qu'un nom de version dit de lui-même : résolution, origine, langues. */
export function analyser(titre) {
  const t = String(titre ?? '').replace(/[._[\]()]/g, ' ')
  const resolution = RESOLUTIONS.find(([r]) => r.test(t))?.[1] ?? 0
  const origine = ORIGINES.find(([r]) => r.test(t))?.[1] ?? ''
  const langues = /\bmulti\b/i.test(t) ? ['French', 'English'] : /\b(truefrench|french|vff|vfq|vfi|vf2?)\b/i.test(t) ? ['French'] : []
  for (const l of autresLangues(t)) if (!langues.includes(l)) langues.push(l)
  const qualite = origine === 'Cam' ? 'Filmé en salle' : [resolution ? (resolution === 480 ? 'SD' : `${resolution}p`) : '', origine].filter(Boolean).join(' ')
  return { resolution, origine, langues, qualite, vostfr: /\bvostfr\b/i.test(t) }
}

const normal = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim()

/** Une version trouvée par Prowlarr parle-t-elle bien de ce film (titre complet, année à un an près) ? */
export function correspond(nom, titres, annee) {
  const t = ` ${normal(nom)} `
  if (!titres.map(normal).some((f) => f && t.includes(` ${f} `))) return false
  const annees = [...t.matchAll(/ (19\d\d|20\d\d)(?= )/g)].map((m) => +m[1])
  return !annee || !annees.length || annees.some((a) => Math.abs(a - annee) <= 1)
}

const LANGUES = { English: 'anglais', French: 'français', Italian: 'italien', Spanish: 'espagnol', German: 'allemand', Japanese: 'japonais', Korean: 'coréen', Russian: 'russe', Hindi: 'hindi', Portuguese: 'portugais', Chinese: 'chinois' }
const enFrancais = (l) => LANGUES[l] ?? l
const MOTIFS = [
  [/is not wanted in profile/i, () => 'Qualité exclue par ton profil'],
  [/(existing file|upgrade|cutoff)/i, () => 'Pas mieux que ton fichier actuel'],
  [/Original Language \((\w+)\) is wanted, but found (\w+)/i, (m) => `Ton profil veut la langue originale (${enFrancais(m[1])}), celle-ci est en ${enFrancais(m[2])}`],
  [/(larger|maximum).*size|size.*(larger|maximum)/i, () => 'Trop volumineuse pour ton profil'],
  [/(smaller|minimum).*size|size.*(smaller|minimum)/i, () => 'Trop petite pour être fiable'],
  [/seeders/i, () => 'Pas assez partagée'],
  [/(unknown movie|wrong movie|was not matched|matched to movie by)/i, () => 'Ne correspond pas à ce film'],
  [/blocklist/i, () => 'Déjà écartée après un échec']
]
/** Sous-titres incrustés dans l'image, quand le nom de la version l'annonce. Ils ne s'enlèvent pas. */
export const INCRUSTES = /(^|[ ._\-[(])(korsubs?|kor[ ._-]?subs?|korhub|hc|hcsubs?|hc[ ._-]subs?|hardsubs?|hardcoded)(?=[ ._\-\])]|$)/i
/** Un refus qui ne tient qu'au fichier qu'on a déjà : pas un refus quand on veut justement le remplacer. */
const FICHIER_ACTUEL = /(existing file|upgrade|cutoff)/i
const refusDe = (r) => {
  if (!r.rejected) return ''
  const tous = (r.rejections ?? []).map((x) => x?.reason ?? x)
  const vrais = tous.filter((x) => !FICHIER_ACTUEL.test(x))
  return tous.length && !vrais.length ? '' : motif(vrais[0])
}
const memeNom = (t) => (t ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
/** Deux écritures du même nom de version (points, espaces, crochets). */
export const memeVersion = (a, b) => Boolean(memeNom(a)) && memeNom(a) === memeNom(b)

/** Les motifs de refus de Radarr, en clair. Un motif inconnu reste tel quel. */
export function motif(texte) {
  for (const [r, f] of MOTIFS) {
    const m = r.exec(texte ?? '')
    if (m) return f(m)
  }
  return texte || 'Refusée par les réglages de qualité.'
}

/** Une version proposée par Radarr (ou Sonarr). `rang` garde son ordre de préférence. `plus` ajoute des champs. */
export function versions(releases, plus = () => ({})) {
  return releases
    .map((r, rang) => {
      const a = analyser(r.title)
      return {
        guid: r.guid,
        indexerId: r.indexerId,
        titre: r.title ?? '',
        qualite: r.quality?.quality?.name ?? a.qualite,
        resolution: r.quality?.quality?.resolution || a.resolution,
        taille: r.size ?? 0,
        langues: (r.languages ?? []).map((l) => l.name).filter((n) => n && n !== 'Unknown'),
        source: String(r.indexer ?? '').replace(/ \(Prowlarr\)$/, ''),
        pairs: r.protocol === 'torrent' ? (r.seeders ?? 0) : null,
        refus: refusDe(r),
        incrustes: INCRUSTES.test(r.title ?? ''),
        verifiee: true,
        rang,
        ...plus(r)
      }
    })
    .sort((a, b) => Boolean(a.refus) - Boolean(b.refus) || a.rang - b.rang)
    .slice(0, 150)
}

/** Les versions qu'une source a trouvées, avant que Radarr les ait jugées. Jamais l'adresse de téléchargement. */
export function apercu(resultats, plus = () => ({})) {
  return resultats.map((r) => {
    const a = analyser(r.title)
    return { incrustes: INCRUSTES.test(r.title ?? ''), guid: r.guid, titre: r.title ?? '', qualite: a.qualite, resolution: a.resolution, taille: r.size ?? 0, langues: a.langues, source: r.indexer ?? '', pairs: r.protocol === 'torrent' ? (r.seeders ?? 0) : null, refus: '', ...plus(r) }
  })
}

export const resolutionDe = (r) => r.quality?.quality?.resolution || analyser(r.title).resolution
/** Taille minimale crédible d'un épisode. */
export const MINIMUM_EPISODE = { 2160: 800 * Mo, 1080: 250 * Mo, 720: 150 * Mo }

/** La plus légère des versions acceptées, assez partagée et pas suspecte de petitesse. */
export function plusLegere(releases, minimum = (r) => MINIMUM[resolutionDe(r)] ?? 0) {
  return releases
    .filter((r) => !r.rejected && !INCRUSTES.test(r.title ?? '') && (r.protocol !== 'torrent' || (r.seeders ?? 0) >= 3))
    .filter((r) => (r.size ?? 0) >= minimum(r))
    .sort((a, b) => a.size - b.size)[0] ?? null
}

/** Les langues qu'on peut vouloir, en plus de la VF et de la VO. */
export const CHOIX = { en: 'English', es: 'Spanish', de: 'German' }
/** Une version sans langue annoncée est dans celle du film ; « MULTi », c'est le français et celle du film. */
const parle = (v, nom, originale) => (originale === nom && (!v.langues.length || v.multi)) || (v.langues.includes(nom) && !(v.multi && nom === 'English' && originale))

/** Ce que les sources ont pour un film : de quoi dire en une ligne s'il est téléchargeable. */
export function disponibilite(resultats, minimum1080 = MINIMUM[1080], originale = '') {
  const v = resultats.map((r) => ({ ...analyser(r.title), multi: /\bmulti\b/i.test(r.title ?? ''), taille: r.size ?? 0, pairs: r.seeders ?? 0 })).filter((x) => x.pairs >= 2 && x.origine !== 'Cam')
  if (!v.length) return { etat: 'absent' }
  const hd = v.filter((x) => x.resolution === 1080 && x.taille >= minimum1080)
  return {
    etat: 'ok',
    nombre: v.length,
    resolution: Math.max(...v.map((x) => x.resolution)),
    leger1080: hd.length ? Math.min(...hd.map((x) => x.taille)) : null,
    francais: v.some((x) => x.langues.includes('French')),
    langues: Object.keys(CHOIX).filter((l) => v.some((x) => parle(x, CHOIX[l], originale)))
  }
}

/** Un film proposé à la découverte. */
export function suggestion(m, dispo) {
  const sorti = m.status === 'released'
  return {
    tmdbId: m.tmdbId,
    titre: m.title,
    annee: m.year,
    affiche: affiche(m),
    resume: m.overview ?? '',
    duree: m.runtime ?? 0,
    langue: m.originalLanguage?.name ?? '',
    genres: (m.genres ?? []).slice(0, 2),
    note: m.ratings?.tmdb?.value ?? m.ratings?.imdb?.value ?? null,
    listes: [m.isTrending && 'tendance', m.isPopular && 'populaire', m.isRecommendation && 'pourToi'].filter(Boolean),
    sorti,
    dispo: !sorti ? { etat: m.status === 'inCinemas' ? 'cinema' : 'avenir' } : (dispo ?? { etat: 'attente' })
  }
}

/* Découverte par les sources : ce qu'un nom de version dit du titre, puis la fiche trouvée par Radarr ou Sonarr. */

const ENTITES = [[/&([a-z])(?:acute|grave|circ|uml|cedil|tilde);/gi, '$1'], [/&amp;/gi, '&'], [/&#0?39;|&apos;/gi, "'"]]
const ADRESSE = /^\s*(?:www[ .])?[\w-]+[ .](?:com|net|org|fm|tv|cc|ws|me|pw|re|to|ai|in|is|xyz|vip|bz|so|li)\b\s*[-–_:|\]]*\s*/i
const ETIQUETTE = /^\s*[[【{][^\]】}]*[\]】}]\s*[-–]?\s*/
const net = (s) => s.replace(/^[\s\-–:|]+|[\s([{\-–:|]+$/g, '').trim()

/** Le titre et l'année qu'annonce un nom de version (« Zootopia.2.2025.MULTi… »). null si on ne peut pas s'y fier. */
export function identite(titre, type) {
  let t = ENTITES.reduce((s, [r, v]) => s.replace(r, v), String(titre ?? ''))
  if (/\bxxx\b|\bporn/i.test(t)) return null
  for (let avant; avant !== t; ) {
    avant = t
    t = t.replace(ETIQUETTE, '').replace(/^\s*www\.\S+\s*[-–]*\s*/i, '').replace(ADRESSE, '')
  }
  t = t.replace(/[._]+/g, ' ').replace(/\s+/g, ' ')
  let nom = ''
  let annee = 0
  if (type === 'serie') {
    const m = /^(.*?)(?<![a-z0-9])(?:S\d{1,2}(?: ?E\d{1,4})?|S\d{1,2} ?- ?S?\d{1,2}|(?:saison|season) ?\d{1,2})(?![a-z0-9])/i.exec(t)
    if (!m) return null
    nom = net(m[1])
    const a = /^(.+?) \(?((?:19|20)\d\d)\)?$/.exec(nom)
    if (a) [nom, annee] = [net(a[1]), +a[2]]
  } else {
    if (/(?<![a-z0-9])S\d{1,2} ?(E\d+)?(?![a-z0-9])/i.test(t)) return null
    // La dernière année du nom : « 2001 A Space Odyssey 1968 », « 1917 2019 ».
    const a = [...t.matchAll(/(?<![a-z0-9])(19\d\d|20\d\d)(?![a-z0-9])/gi)].filter((m) => m.index > 0).at(-1)
    if (!a) return null
    nom = net(t.slice(0, a.index))
    annee = +a[1]
  }
  // Certains noms glissent un genre ou la langue avant l'année : « Phenomena Horror 1985 ».
  const court = nom.replace(/[\s([{\-–]+(horror|sci-?fi|mystery|thriller|truefrench|french|multi|dvdrip|repack|extended)\b.*$/i, '')
  const noms = [nom, ...nom.split(/\baka\b/i), court].map(net).filter((n, i, l) => cleNom(n) && l.indexOf(n) === i)
  return noms.length ? { noms, annee } : null
}

/** Deux écritures d'un même titre : sans accents, ponctuation, espaces ni article en tête. */
export const cleNom = (s) => normal(s).replace(/^(the|a|an|le|la|les|l) /, '').replace(/ /g, '')

/** Parmi les réponses de Radarr ou Sonarr, celle qui porte exactement ce titre (et cette année, à un an près). */
export function reconnaitre(resultats, noms, annee) {
  const votes = (r) => r.ratings?.tmdb?.votes ?? r.ratings?.votes ?? 0
  const voulus = new Set(noms.map(cleNom))
  const porte = (r) => [r.title, r.originalTitle, r.title?.replace(/ \((19|20)\d\d\)$/, ''), ...(r.alternateTitles ?? []).map((a) => a.title)].some((t) => t && voulus.has(cleNom(t)))
  const ecart = (r) => (annee && r.year ? Math.abs(r.year - annee) : 0)
  return resultats.filter((r) => ecart(r) <= 1 && porte(r)).sort((a, b) => ecart(a) - ecart(b) || votes(b) - votes(a))[0] ?? null
}

const resumeCourt = (s) => (s.length > 420 ? `${s.slice(0, 420).replace(/\s+\S*$/, '')}…` : s)

/** La fiche d'un film reconnu, gardée sur le disque. */
export function ficheFilm(m) {
  const { listes: _, dispo: __, ...f } = suggestion(m)
  return { ...f, resume: resumeCourt(f.resume), genres: (m.genres ?? []).slice(0, 4), votes: m.ratings?.tmdb?.votes ?? m.ratings?.imdb?.votes ?? 0 }
}

/** La fiche d'une série reconnue. Les talk-shows, jeux et journaux n'en font pas partie. */
export function ficheSerie(s) {
  if (!s.tvdbId || (s.genres ?? []).some((g) => /talk show|news|game show|reality/i.test(g))) return null
  const t = trouvaille(s)
  return { type: 'serie', tvdbId: t.tvdbId, titre: t.titre, annee: t.annee, affiche: t.affiche, resume: resumeCourt(t.resume), duree: t.duree, langue: t.langue, genres: (s.genres ?? []).slice(0, 4), note: s.ratings?.value || null, votes: s.ratings?.votes ?? 0, sorti: t.sorti }
}

/** La saison d'une série à proposer : la plus récente en français s'il y en a une, sinon la plus récente. */
export function dispoSerie(resultats, originale) {
  const parSaison = new Map()
  for (const r of resultats) for (const n of portee(r.title)?.saisons ?? []) if (n > 0 && n < 100) parSaison.set(n, [...(parSaison.get(n) ?? []), r])
  const saisons = [...parSaison].sort((a, b) => b[0] - a[0]).map(([saison, l]) => ({ saison, dispo: disponibilite(l, MINIMUM_EPISODE[1080], originale) })).filter((s) => s.dispo.etat === 'ok')
  return saisons.find((s) => s.dispo.francais) ?? saisons[0] ?? null
}

const TYPES = new Set(['textbox', 'password', 'number', 'checkbox', 'select', 'info', 'cardigannCaptcha'])

/** Champs à montrer pour ajouter une source : les réglages avancés gardent leur valeur par défaut. */
export function champs(schema) {
  return schema.fields
    .filter((f) => !f.advanced && f.hidden !== 'hidden' && TYPES.has(f.type) && f.name !== 'definitionFile' && !/^(torrentB|b)aseSettings\./.test(f.name))
    .map((f) => ({
      nom: f.name,
      libelle: f.label ?? f.name,
      aide: f.type === 'info' ? String(f.value ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() : (f.helpText ?? ''),
      type: f.type,
      valeur: f.type === 'password' ? '' : (f.value ?? (f.name === 'baseUrl' ? (schema.indexerUrls?.[0] ?? '') : null)),
      options: (f.name === 'baseUrl' && f.type === 'select' ? (schema.indexerUrls ?? []).map((u) => ({ value: u, name: u })) : (f.selectOptions ?? [])).map((o) => ({ valeur: o.value, nom: o.name }))
    }))
}
