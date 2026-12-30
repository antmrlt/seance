// Les séries, par Sonarr : chercher, ajouter des saisons, choisir une version, découvrir.
// Sonarr absent ou éteint : ses routes répondent « Sonarr ne répond pas » et le reste de Séance marche.
import { resolve } from 'node:path'
import { Erreur } from './arr.js'
import { apercu, correspond, couvre, disponibilite, MINIMUM_EPISODE, motif, plusLegere, portee, resolutionDe, suggestionSerie, textePortee, trouvaille, versions } from './modele.js'

const pause = (ms) => new Promise((ok) => setTimeout(ok, ms))
const JUMEAU = ' · '
const FRANCAIS = 2
const FORMAT_VF = 'Français (Séance)'
/** Langue voulue → nom du profil jumeau, score du format « français », score minimal exigé. */
const LANGUES = { vf: ['VF', 1000, 1000], vo: ['VO', -10000, 0] }
const resolution = (nom) => (/2160|ultra|4k/i.test(nom) ? 2160 : /1080/.test(nom) ? 1080 : /720/.test(nom) ? 720 : 0)
const N = (n) => String(n).padStart(2, '0')
const portePlus = (r) => ({ portee: r.fullSeason ? `Saison ${r.seasonNumber} complète` : r.episodeNumbers?.length ? textePortee({ saisons: [r.seasonNumber], episodes: r.episodeNumbers.length > 1 ? [r.episodeNumbers[0], r.episodeNumbers.at(-1)] : r.episodeNumbers }) : textePortee(portee(r.title)) })

export function creerSeries({ config, sonarr, radarr, prowlarr, memo, garder, apercus, planifier, dispoDe, lancer, remplacements }) {
  const liste = memo(4000, () => sonarr('GET', 'series'))
  const file = async () => (await sonarr('GET', 'queue?pageSize=200&includeSeries=true&includeEpisode=true')).records
  const importes = memo(15000, async () => {
    const h = await sonarr('GET', 'history?eventType=3&pageSize=500&sortKey=date&sortDirection=descending')
    return new Set(h.records.map((r) => (r.downloadId ?? '').toLowerCase()).filter(Boolean))
  })

  /** Les versions jugées par Sonarr pour une saison, ou pour un épisode (son id), gardées 10 minutes. */
  const releases = new Map()
  const releasesDe = (id, saison, frais = false, episode = 0) => {
    const cle = `${id}:${saison}:${episode}`
    const e = releases.get(cle)
    if (!frais && e && Date.now() - e.date < 600_000) return e.promesse
    const promesse = sonarr('GET', episode ? `release?episodeId=${episode}` : `release?seriesId=${id}&seasonNumber=${saison}`, undefined, 120000)
    releases.set(cle, { date: Date.now(), promesse })
    promesse.catch(() => releases.get(cle)?.promesse === promesse && releases.delete(cle))
    return promesse
  }

  /** Juste après l'ajout, Sonarr charge encore la liste des épisodes : on l'attend (30 s au plus). */
  async function episodesDe(id, attendre = false) {
    for (let i = 0; ; i++) {
      const e = await sonarr('GET', `episode?seriesId=${id}`)
      if (e.length || !attendre || i >= 30) return e
      await pause(1000)
    }
  }

  /** Le format « français » de Séance, créé une fois. */
  async function formatFrancais() {
    const formats = await sonarr('GET', 'customformat')
    const deja = formats.find((f) => f.name === FORMAT_VF)
    if (deja) return [deja, formats]
    const modele = (await sonarr('GET', 'customformat/schema')).find((x) => x.implementation === 'LanguageSpecification')
    if (!modele) throw new Erreur('Sonarr ne sait pas filtrer par langue.', 400)
    const spec = { ...modele, name: 'Français', negate: false, required: true, fields: modele.fields.map((f) => (f.name === 'value' ? { ...f, value: FRANCAIS } : f)) }
    const cree = await sonarr('POST', 'customformat', { name: FORMAT_VF, includeCustomFormatWhenRenaming: false, specifications: [spec] })
    return [cree, [...formats, cree]]
  }

  /**
   * Le profil Sonarr du même nom que celui choisi (les deux logiciels ont les mêmes profils de base),
   * dans la langue voulue : « HD-1080p · VF » n'accepte que le français, « · VO » écarte le français seul.
   */
  async function profilPour(profilRadarr, langue) {
    const [pr, ps] = await Promise.all([radarr('GET', 'qualityprofile').catch(() => []), sonarr('GET', 'qualityprofile')])
    const nom = pr.find((p) => p.id === Number(profilRadarr))?.name.split(JUMEAU)[0] ?? 'HD-1080p'
    const bases = ps.filter((p) => !p.name.includes(JUMEAU))
    const base = bases.find((p) => p.name === nom) ?? bases.find((p) => resolution(p.name) === resolution(nom)) ?? bases.find((p) => p.name === 'HD-1080p') ?? bases[0]
    if (!base) throw new Erreur('Aucun profil de qualité dans Sonarr.', 400)
    const regle = LANGUES[langue]
    if (!regle) return base.id
    const jumeau = ps.find((p) => p.name === `${base.name}${JUMEAU}${regle[0]}`)
    if (jumeau) return jumeau.id
    const [vf, formats] = await formatFrancais()
    const { id: _, ...copie } = base
    const score = (f) => (f.id === vf.id ? regle[1] : (copie.formatItems?.find((i) => i.format === f.id)?.score ?? 0))
    return (
      await sonarr('POST', 'qualityprofile', {
        ...copie,
        name: `${base.name}${JUMEAU}${regle[0]}`,
        formatItems: formats.map((f) => ({ format: f.id, name: f.name, score: score(f) })),
        minFormatScore: regle[2],
        cutoffFormatScore: Math.max(copie.cutoffFormatScore ?? 0, regle[2])
      })
    ).id
  }

  const chercherSerie = async (tvdbId) => {
    const [m] = await sonarr('GET', `series/lookup?term=${encodeURIComponent(`tvdb:${Number(tvdbId)}`)}`, undefined, 30000)
    if (!m) throw new Erreur('Série introuvable.', 404)
    return m
  }

  /** Sonarr finit de charger une série qu'on vient d'ajouter (une minute au plus) : avant, il remettrait à zéro les épisodes demandés. */
  async function serieChargee(id) {
    for (let i = 0; i < 60; i++) {
      const commandes = await sonarr('GET', 'command').catch(() => [])
      const deElle = (c) => c.body?.seriesId === id || c.body?.seriesIds?.includes(id)
      if (!commandes.some((c) => /^(Refresh|Rescan)Series$/.test(c.name) && /^(queued|started)$/.test(c.status) && deElle(c))) break
      await pause(1000)
    }
    return episodesDe(id, true)
  }

  /**
   * Seules les saisons choisies sont suivies ; les nouveaux épisodes et les nouvelles saisons le seront aussi.
   * aLaPiece : seulement quelques épisodes, demandés ensuite ; rien d'autre n'est suivi.
   */
  async function ajouter({ tvdbId, profil, langue, saisons, recherche, aLaPiece = false }) {
    const m = await chercherSerie(tvdbId)
    if (m.id) return { id: m.id, nouveau: false }
    const voulues = new Set((Array.isArray(saisons) && !aLaPiece ? saisons : []).map(Number))
    if (!aLaPiece && !voulues.size && (m.seasons ?? []).some((s) => s.seasonNumber > 0)) throw new Erreur('Choisis au moins une saison.', 400)
    const dossiers = await sonarr('GET', 'rootfolder')
    if (!dossiers.length) throw new Erreur('Aucun dossier de séries n’est réglé dans Sonarr.', 400)
    const voulu = resolve(config.series).toLowerCase()
    const dossier = dossiers.find((d) => resolve(d.path).toLowerCase() === voulu) ?? dossiers[0]
    const r = await sonarr('POST', 'series', {
      ...m,
      qualityProfileId: await profilPour(profil, langue),
      rootFolderPath: dossier.path,
      seasonFolder: true,
      monitored: true,
      monitorNewItems: aLaPiece ? 'none' : 'all',
      seasons: (m.seasons ?? []).map((s) => ({ ...s, monitored: s.seasonNumber > 0 && voulues.has(s.seasonNumber) })),
      addOptions: { ignoreEpisodesWithFiles: true, searchForMissingEpisodes: recherche }
    })
    liste.oublier()
    return { id: r.id, nouveau: true }
  }

  /** Mode « le plus léger » : le pack de saison le plus petit qui reste crédible ; sinon Sonarr cherche lui-même. */
  async function chercherSaison(id, saison, leger) {
    if (leger) {
      try {
        const eps = (await episodesDe(id, true)).filter((e) => e.seasonNumber === saison).length || 1
        const choix = plusLegere((await releasesDe(id, saison, true)).filter((r) => r.fullSeason), (r) => (MINIMUM_EPISODE[resolutionDe(r)] ?? 0) * eps)
        if (choix) return void (await sonarr('POST', 'release', { guid: choix.guid, indexerId: choix.indexerId }, 60000))
      } catch {
        // Sonarr cherchera lui-même
      }
    }
    await sonarr('POST', 'command', { name: 'SeasonSearch', seriesId: id, seasonNumber: saison })
  }

  /** Une saison suivie ou non. Suivre une saison reprend aussi ses épisodes arrêtés un par un, puis la cherche. */
  async function suivreSaison(id, saison, oui) {
    const s = await sonarr('GET', `series/${id}`)
    // Une série prise à l'épisode : sa première saison suivie fait aussi suivre celles qui sortiront.
    const premiere = oui && !s.seasons.some((x) => x.seasonNumber > 0 && x.monitored)
    await sonarr('PUT', `series/${id}`, { ...s, monitored: s.monitored || oui, ...(premiere ? { monitorNewItems: 'all' } : {}), seasons: s.seasons.map((x) => (x.seasonNumber === saison ? { ...x, monitored: oui } : x)) })
    if (oui) {
      const ids = (await episodesDe(id)).filter((e) => e.seasonNumber === saison).map((e) => e.id)
      if (ids.length) await sonarr('PUT', 'episode/monitor', { episodeIds: ids, monitored: true })
    }
    liste.oublier()
  }

  /** Des épisodes demandés un par un, sans suivre leur saison. */
  async function suivreEpisodes(id, ids, oui = true) {
    if (oui) {
      const s = await sonarr('GET', `series/${id}`)
      if (!s.monitored) await sonarr('PUT', `series/${id}`, { ...s, monitored: true })
    }
    await sonarr('PUT', 'episode/monitor', { episodeIds: ids, monitored: oui })
    liste.oublier()
  }

  async function chercherEpisodes(id, ids, leger) {
    const reste = []
    for (const e of ids) {
      try {
        const seuls = leger ? (await sonarr('GET', `release?episodeId=${e}`, undefined, 120000)).filter((r) => !r.fullSeason && (r.episodeNumbers?.length ?? 1) === 1) : []
        const choix = plusLegere(seuls, (r) => MINIMUM_EPISODE[resolutionDe(r)] ?? 0)
        if (choix) await sonarr('POST', 'release', { guid: choix.guid, indexerId: choix.indexerId }, 60000)
        else reste.push(e)
      } catch {
        reste.push(e) // Sonarr cherchera lui-même
      }
    }
    if (reste.length) await sonarr('POST', 'command', { name: 'EpisodeSearch', episodeIds: reste })
  }

  async function episodeDe(id, episode) {
    const e = (await episodesDe(id)).find((x) => x.id === episode)
    if (!e) throw new Erreur('Épisode introuvable.', 404)
    return e
  }

  /** Les numéros d'épisodes qu'apporte une version ; vide pour une saison entière, ou si on ne sait pas. */
  async function numerosDe(id, saison, guid, episode) {
    const r = apercus.get(guid) ?? (await releasesDe(id, saison, false, episode).catch(() => [])).find((x) => x.guid === guid)
    if (!r || r.fullSeason) return []
    if (r.episodeNumbers?.length) return r.episodeNumbers
    const [debut, fin = debut] = portee(r.title)?.episodes ?? []
    return debut === undefined ? [] : Array.from({ length: fin - debut + 1 }, (_, i) => debut + i)
  }

  /** Avant de prendre une version : suit la saison, ou seulement les épisodes qu'elle apporte. Renvoie les épisodes concernés. */
  async function suivreVersion(id, saison, numeros) {
    const eps = (await episodesDe(id)).filter((e) => e.seasonNumber === saison && (!numeros.length || numeros.includes(e.episodeNumber)))
    if (numeros.length && eps.length) await suivreEpisodes(id, eps.map((e) => e.id))
    else await suivreSaison(id, saison, true)
    return eps
  }

  async function prendre(id, saison, guid, indexerId, episode = 0) {
    const connue = Number.isInteger(indexerId) ? { indexerId } : (await releasesDe(id, saison, false, episode).catch(() => [])).find((r) => r.guid === guid)
    if (connue) await sonarr('POST', 'release', { guid, indexerId: connue.indexerId }, 60000)
    else {
      const b = apercus.get(guid)
      if (!b) throw new Erreur('Cette version n’est plus proposée. Rouvre la liste.', 400)
      const r = await sonarr('POST', 'release/push', { seriesId: id, title: b.title, downloadUrl: b.downloadUrl ?? b.magnetUrl, magnetUrl: b.magnetUrl, infoUrl: b.infoUrl, guid: b.guid, protocol: b.protocol, publishDate: b.publishDate, size: b.size, indexer: b.indexer, seeders: b.seeders, leechers: b.leechers }, 60000)
      const d = Array.isArray(r) ? r[0] : r
      if (d?.rejected) throw new Erreur(`Sonarr refuse cette version : ${motif(d.rejections?.[0])}`, 400)
    }
    releases.delete(`${id}:${saison}:0`)
    if (episode) releases.delete(`${id}:${saison}:${episode}`)
  }

  /** Le programme de TVmaze des derniers jours : les séries les plus suivies, gardées 6 heures. */
  const programme = memo(6 * 3600_000, async () => {
    const jours = Array.from({ length: 4 }, (_, i) => new Date(Date.now() - i * 86400_000).toISOString().slice(0, 10))
    const base = config.tvmaze ?? 'https://api.tvmaze.com'
    const adresses = jours.flatMap((j) => [`${base}/schedule/web?date=${j}`, `${base}/schedule?country=US&date=${j}`])
    const vues = new Map()
    for (const a of adresses) {
      const r = await fetch(a, { signal: AbortSignal.timeout(20000) })
      if (!r.ok) throw new Erreur('Le programme des séries est indisponible.')
      for (const e of await r.json()) {
        const show = e._embedded?.show ?? e.show
        if (!show?.externals?.thetvdb || !['Scripted', 'Animation', 'Documentary'].includes(show.type)) continue
        // Le même épisode peut apparaître sous une forme plus courte : on garde la plus complète.
        const deja = vues.get(show.id)
        vues.set(show.id, { show: { ...show, ...deja?.show }, saison: Math.max(e.season ?? 0, deja?.saison ?? 0) })
      }
    }
    return [...vues.values()].sort((a, b) => (b.show.weight ?? 0) - (a.show.weight ?? 0) || (b.show.rating?.average ?? 0) - (a.show.rating?.average ?? 0)).slice(0, 40)
  })

  const controle = (e) => async () => {
    const titre = e.show.name
    const r = await prowlarr('GET', `search?query=${encodeURIComponent(`${titre} S${N(e.saison)}`)}&type=search&categories=5000&limit=100`, undefined, 90000)
    return disponibilite(r.filter((x) => correspond(x.title, [titre], 0) && couvre(portee(x.title), e.saison)), MINIMUM_EPISODE[1080])
  }

  const routes = {
    'GET recherche/series': async (_, __, params) => {
      const q = (params.get('q') ?? '').trim()
      if (!q) return []
      return (await sonarr('GET', `series/lookup?term=${encodeURIComponent(q)}`, undefined, 30000)).filter((s) => s.tvdbId).slice(0, 20).map(trouvaille)
    },
    'GET series/lookup/:tvdbId': async ([tvdbId]) => trouvaille(await chercherSerie(tvdbId)),
    /**
     * saisons : les numéros voulus. taille: 'leger' prend le plus petit pack de chaque saison.
     * episodes : [{ saison, numero }], pour ne prendre que ceux-là.
     */
    'POST series': async (_, { tvdbId, profil, langue, saisons, episodes, taille, recherche }) => {
      const leger = taille === 'leger'
      if (episodes !== undefined) {
        if (!Array.isArray(episodes) || !episodes.length || episodes.some((e) => !Number.isInteger(e?.saison) || !Number.isInteger(e?.numero))) throw new Erreur('Choisis au moins un épisode.', 400)
        const { id, nouveau } = await ajouter({ tvdbId, profil, langue, recherche: false, aLaPiece: true })
        try {
          const ids = (await serieChargee(id)).filter((e) => episodes.some((v) => v.saison === e.seasonNumber && v.numero === e.episodeNumber)).map((e) => e.id)
          if (!ids.length) throw new Erreur('Épisode introuvable.', 404)
          await suivreEpisodes(id, ids)
          if (leger) void chercherEpisodes(id, ids, true).catch(() => {})
          else await chercherEpisodes(id, ids, false)
          return { id, episodes: ids }
        } catch (e) {
          if (nouveau) await sonarr('DELETE', `series/${id}?deleteFiles=false&addImportListExclusion=false`).catch(() => {})
          liste.oublier()
          throw e
        }
      }
      const r = await ajouter({ tvdbId, profil, langue, saisons, recherche: recherche !== false && !leger })
      if (recherche !== false && leger) for (const n of saisons ?? []) void chercherSaison(r.id, Number(n), true).catch(() => {})
      return { id: r.id }
    },
    'GET series/:id/episodes': async ([id]) => {
      const [eps, q] = await Promise.all([episodesDe(id), file().catch(() => [])])
      const enRoute = new Map(q.map((x) => [x.episodeId, x.size > 0 ? Math.max(0, Math.min(1, 1 - x.sizeleft / x.size)) : 0]))
      const maintenant = Date.now()
      return eps
        .filter((e) => e.seasonNumber > 0)
        .map((e) => {
          const diffuse = e.airDateUtc && Date.parse(e.airDateUtc) <= maintenant
          const etat = e.hasFile ? 'pret' : enRoute.has(e.id) ? 'route' : !diffuse ? 'avenir' : e.monitored ? 'manquant' : 'ignore'
          return { id: e.id, saison: e.seasonNumber, numero: e.episodeNumber, titre: e.title ?? '', date: e.airDateUtc ?? null, etat, ...(etat === 'route' ? { progression: enRoute.get(e.id) } : {}) }
        })
        .sort((a, b) => a.saison - b.saison || a.numero - b.numero)
    },
    'PUT series/:id/saisons/:n': async ([id, n], { suivie }) => {
      await suivreSaison(id, n, suivie === true)
      if (suivie === true) await chercherSaison(id, n, false)
    },
    'POST series/:id/saisons/:n/chercher': async ([id, n], { taille }) => {
      await suivreSaison(id, n, true)
      await chercherSaison(id, n, taille === 'leger')
    },
    /** Un seul épisode, sans suivre sa saison. */
    'POST series/:id/episodes/:e/chercher': async ([id, e], { taille }) => {
      await episodeDe(id, e)
      await suivreEpisodes(id, [e])
      await chercherEpisodes(id, [e], taille === 'leger')
    },
    /** Ne plus chercher un épisode qui manque. */
    'PUT series/:id/episodes/:e': async ([id, e], { suivi }) => {
      await episodeDe(id, e)
      await suivreEpisodes(id, [e], suivi === true)
    },
    /** Relancer : la série redevient suivie et Sonarr cherche tous les épisodes suivis qui manquent. */
    'POST series/:id/chercher': async ([id]) => {
      const s = await sonarr('GET', `series/${id}`)
      if (!s.monitored) await sonarr('PUT', `series/${id}`, { ...s, monitored: true })
      await sonarr('POST', 'command', { name: 'SeriesSearch', seriesId: id })
      liste.oublier()
    },
    /** Avec episode (son id) : seulement ses versions à lui, jamais un pack. */
    'GET series/:id/versions': async ([id], __, params) => {
      const saison = Number(params.get('saison')) || 1
      const episode = Number(params.get('episode')) || 0
      if (!episode) return versions(await releasesDe(id, saison), portePlus)
      await episodeDe(id, episode)
      return versions((await releasesDe(id, saison, false, episode)).filter((r) => !r.fullSeason), portePlus)
    },
    'POST series/:id/versions': async ([id], { guid, indexerId, saison, episode }) => {
      if (typeof guid !== 'string' || !guid) throw new Erreur('Version inconnue.', 400)
      if (indexerId !== undefined && !Number.isInteger(indexerId)) throw new Erreur('Version inconnue.', 400)
      const choisi = episode === undefined ? null : await episodeDe(id, episode)
      const n = choisi?.seasonNumber ?? (Number(saison) || 1)
      const numeros = await numerosDe(id, n, guid, choisi?.id)
      const dejaLa = (await suivreVersion(id, n, numeros.length || !choisi ? numeros : [choisi.episodeNumber])).some((e) => e.hasFile)
      await prendre(id, n, guid, indexerId, choisi?.id)
      if (dejaLa) remplacements?.noter({ type: 'serie', id, saison: n })
    },
    /** Choisir une version d'une série pas encore ajoutée : ajoutée avec cette saison (ou ces épisodes) seulement, et retirée si Sonarr refuse. */
    'POST versions/choisir-serie': async (_, { tvdbId, profil, langue, saison, guid }) => {
      if (typeof guid !== 'string' || !guid) throw new Erreur('Version inconnue.', 400)
      const n = Number(saison) || 1
      const numeros = apercus.has(guid) ? await numerosDe(0, n, guid) : []
      const { id, nouveau } = await ajouter({ tvdbId, profil, langue, saisons: [n], recherche: false, aLaPiece: numeros.length > 0 })
      try {
        if (numeros.length) await serieChargee(id)
        else await episodesDe(id, true)
        if (!nouveau || numeros.length) await suivreVersion(id, n, numeros)
        await prendre(id, n, guid)
      } catch (e) {
        if (nouveau) await sonarr('DELETE', `series/${id}?deleteFiles=false&addImportListExclusion=false`).catch(() => {})
        liste.oublier()
        throw e
      }
      return { id }
    },
    /** Une source à la fois, comme pour les films : « Titre S02 », puis seulement ce qui couvre cette saison (ou cet épisode : « Titre S02E03 »). */
    'GET versions/apercu-serie': async (_, __, params) => {
      const titres = params.getAll('titre').map((t) => t.trim()).filter(Boolean).slice(0, 2)
      const saison = Number(params.get('saison')) || 1
      const episode = Number(params.get('episode')) || 0
      const voulue = (p) => couvre(p, saison) && (!episode || (p.episodes.length > 0 && episode >= p.episodes[0] && episode <= p.episodes.at(-1)))
      const source = Number(params.get('source'))
      if (!titres.length || !Number.isInteger(source)) throw new Erreur('Recherche invalide.', 400)
      const vus = new Set()
      const trouves = []
      for (const r of await Promise.all(titres.map((t) => prowlarr('GET', `search?query=${encodeURIComponent(`${t} S${N(saison)}${episode ? `E${N(episode)}` : ''}`)}&type=search&categories=5000&indexerIds=${source}&limit=100`, undefined, 60000))))
        for (const x of r) if (x.guid && !vus.has(x.guid) && correspond(x.title, titres, 0) && voulue(portee(x.title))) vus.add(x.guid) && trouves.push(x)
      trouves.forEach(garder)
      return apercu(trouves, (r) => ({ portee: textePortee(portee(r.title)) }))
    },
    'DELETE series/:id': async ([id], __, params) => {
      await sonarr('DELETE', `series/${id}?deleteFiles=${params.get('fichiers') === 'oui'}&addImportListExclusion=false`)
      liste.oublier()
    },
    'POST series/:id/ouvrir': async ([id]) => {
      const s = await sonarr('GET', `series/${id}`)
      if (!s.statistics?.episodeFileCount) throw new Erreur('Cette série n’a pas encore d’épisode.', 400)
      lancer('explorer.exe', [`"${s.path}"`], { windowsVerbatimArguments: true })
    },
    /** Annuler arrête aussi ces épisodes : Sonarr ne repart pas en chercher d'autres. Le reste de la série continue. */
    'DELETE series/telechargements/:id': async ([id]) => {
      const q = await file()
      const choisi = q.find((x) => x.id === id)
      if (!choisi) return
      const groupe = q.filter((x) => (choisi.downloadId ? x.downloadId === choisi.downloadId : x.id === id))
      await sonarr('DELETE', 'queue/bulk?removeFromClient=true&blocklist=false', { ids: groupe.map((x) => x.id) })
      const eps = groupe.map((x) => x.episodeId).filter(Boolean)
      if (eps.length) await sonarr('PUT', 'episode/monitor', { episodeIds: eps, monitored: false })
      liste.oublier()
    },
    'GET decouverte/series': async () => {
      const connus = new Set((await liste()).map((s) => s.tvdbId))
      const l = (await programme()).filter((e) => !connus.has(e.show.externals.thetvdb))
      for (const e of l) planifier(`s:${e.show.externals.thetvdb}`, controle(e))
      return l.map((e) => suggestionSerie(e, dispoDe(`s:${e.show.externals.thetvdb}`)))
    }
  }

  async function fichier(id, episode) {
    const e = await sonarr('GET', `episode/${episode}`)
    if (e.seriesId !== id || !e.hasFile) throw new Erreur('Cet épisode n’a pas de fichier.', 404)
    return (e.episodeFile ?? (await sonarr('GET', `episodefile/${e.episodeFileId}`))).path
  }

  /** Pour « Regarder maintenant » : ce qu'il faut pour trouver un épisode, le suivre seul et prendre sa version. */
  const lecture = {
    episodesDe,
    releasesDe,
    suivreEpisodes,
    ajouter,
    serieChargee,
    /** Une version vient d'être prise : les listes de cette saison et de cet épisode sont à relire. */
    oublier(id, saison, episode) {
      releases.delete(`${id}:${saison}:0`)
      releases.delete(`${id}:${saison}:${episode}`)
      liste.oublier()
    },
    async retirer(id) {
      await sonarr('DELETE', `series/${id}?deleteFiles=false&addImportListExclusion=false`).catch(() => {})
      liste.oublier()
    }
  }

  return { routes, liste, file, importes, fichier, lecture }
}
