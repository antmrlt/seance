// Faux Radarr, Sonarr, Prowlarr, TVmaze et qBittorrent. `node test/faux.js` ouvre Séance dessus pour regarder l'interface.
import { createServer } from 'node:http'
import { appendFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { creerAcces } from '../serveur/acces.js'
import { creerApplication } from '../serveur/application.js'
import { creerArr } from '../serveur/arr.js'
import { creerImports } from '../serveur/docker/imports.js'
import { creerCompte } from '../serveur/compte/compte.js'
import { creerServeur } from '../serveur/http.js'
import { creerQb } from '../serveur/qbittorrent.js'
import { systemeFaux } from './faux-systeme.js'

const H = (c) => c.repeat(40)
const Go = 1024 ** 3
const affiche = (couleur) => ({ images: [{ coverType: 'poster', remoteUrl: `https://image.tmdb.org/t/p/original/${couleur}.jpg` }] })
const f = (id, title, year, plus) => ({ id, tmdbId: 1000 + id, imdbId: `tt000${1000 + id}`, title, year, overview: `Résumé de ${title}.`, runtime: 96, added: `2026-12-${10 + id}T10:00:00Z`, isAvailable: true, hasFile: false, originalLanguage: { name: 'English' }, genres: ['Horror', 'Drama'], rootFolderPath: 'C:\\Media\\films\\', ...affiche('x'), ...plus })
const version = (title, quality, size, languages, plus) => ({ guid: `guid-${title}`, indexerId: 1, title, quality: { quality: { name: quality } }, size: size * Go, languages: languages.map((name) => ({ name })), indexer: 'Bibliothèque libre', protocol: 'torrent', seeders: 12, rejected: false, ...plus })
const posterTvdb = { images: [{ coverType: 'poster', remoteUrl: 'https://artworks.thetvdb.com/banners/posters/1.jpg' }] }
const saison = (n, monitored, fichiers, voulus, total = voulus) => ({ seasonNumber: n, monitored, statistics: { episodeFileCount: fichiers, episodeCount: voulus, totalEpisodeCount: total, sizeOnDisk: fichiers * Go } })
const serieF = (id, title, year, seasons, plus) => {
  const s = seasons.filter((x) => x.seasonNumber > 0)
  const somme = (k) => s.reduce((a, x) => a + (x.monitored || k === 'episodeFileCount' ? x.statistics[k] : 0), 0)
  return { id, tvdbId: 500 + id, title, year, overview: `Résumé de ${title}.`, runtime: 52, added: `2026-12-${10 + id}T12:00:00Z`, monitored: true, status: 'continuing', genres: ['Drama'], path: `C:\\Media\\series\\${title}`, previousAiring: '2026-01-01T00:00:00Z', seasons, statistics: { episodeFileCount: somme('episodeFileCount'), episodeCount: somme('episodeCount'), sizeOnDisk: somme('episodeFileCount') * Go }, ...posterTvdb, ...plus }
}
const fichier = (nom, subtitles) => ({ hasFile: true, movieFile: { path: `C:\\Media\\films\\${nom}\\${nom}.mkv`, relativePath: `${nom}.mkv`, size: 4.2 * Go, quality: { quality: { name: 'Bluray-1080p' } }, mediaInfo: { subtitles } } })

/** Les catégories d'un modèle de Prowlarr : [parente, sous-catégories…]. */
const categories = (...groupes) => ({ categories: groupes.map(([id, ...sous]) => ({ id, name: `Cat ${id}`, subCategories: sous.map((s) => ({ id: s, name: `Cat ${s}`, subCategories: [] })) })) })
const modele = (name, definitionName, privacy, language, cats, plus) => ({ name, definitionName, privacy, language, description: `Catalogue ${name}`, protocol: 'torrent', indexerUrls: ['https://exemple.test/'], capabilities: categories(...cats), fields: [], ...plus })

export function donnees() {
  return {
    cartes: [{ name: 'Wi-Fi', value: 'ieee80211_1' }, { name: 'ProtonVPN', value: 'ppp_7' }],
    carteLiee: '',
    films: [
      f(1, 'Night of the Living Dead', 1968, { ...fichier('Night', 'fre'), ...affiche('cnVAhFo8S8tVQL91RKmK53ZoXUD') }),
      f(2, 'Nosferatu', 1922, fichier('Nosferatu', '')),
      f(3, 'Le Voyage dans la Lune', 1902, {}),
      f(4, 'Metropolis', 1927, {}),
      f(5, 'Un film à venir', 2027, { isAvailable: false }),
      f(6, 'The General', 1926, {})
    ],
    file: [
      { id: 11, movieId: 4, downloadId: H('A'), title: 'Metropolis.1927.1080p', size: 8 * Go, sizeleft: 5 * Go, timeleft: '00:12:30', status: 'downloading', trackedDownloadState: 'downloading' },
      { id: 12, movieId: 6, downloadId: H('B'), title: 'The.General.1926.1080p', size: 4 * Go, sizeleft: 0, status: 'completed', trackedDownloadState: 'importBlocked', statusMessages: [{ title: 'x', messages: ['Aucun fichier vidéo reconnu.'] }] }
    ],
    torrents: [
      { hash: H('a'), name: 'Metropolis.1927.1080p', progress: 0.42, dlspeed: 5.4 * 1024 ** 2, eta: 900, state: 'downloading', size: 8 * Go, ratio: 0 },
      { hash: H('b'), name: 'The.General', progress: 1, dlspeed: 0, eta: 8640000, state: 'uploading', size: 4 * Go, ratio: 0.1 },
      { hash: H('c'), name: 'Night.1968', progress: 1, dlspeed: 0, eta: 8640000, state: 'pausedUP', size: 4.2 * Go, ratio: 1.2 },
      { hash: H('d'), name: 'Jamais importé', progress: 1, dlspeed: 0, eta: 8640000, state: 'uploading', size: 1 * Go, ratio: 0 },
      { hash: H('e'), name: 'Le.Bureau.des.Legendes.S02', progress: 0.6, dlspeed: 2 * 1024 ** 2, eta: 1200, state: 'downloading', size: 20 * Go, ratio: 0, category: 'sonarr' }
    ],
    historique: [{ downloadId: H('C') }],
    /** Ce que répond le test d'une source, par nom : { erreur, attendre }. Sans rien : elle fonctionne. */
    essais: { 'Site bloqué': { erreur: 'Unable to access bloque.test, blocked by CloudFlare Protection.' } },
    sources: [{ id: 1, name: 'Bibliothèque libre', definitionName: 'bibliotheque', enable: true, privacy: 'public', fields: [] }],
    schema: [
      {
        name: 'Site libre', definitionName: 'libre', privacy: 'public', language: 'fr-FR', description: 'Films du domaine public', protocol: 'torrent', indexerUrls: ['https://exemple.test/'],
        capabilities: categories([2000, 2040], [5000]),
        fields: [
          { name: 'definitionFile', type: 'textbox', value: 'libre' },
          { name: 'baseUrl', label: 'Adresse', type: 'select', value: null },
          { name: 'cle', label: 'Clé', type: 'password', value: null },
          { name: 'tri', label: 'Tri', type: 'select', value: 1, selectOptions: [{ value: 0, name: 'Date' }, { value: 1, name: 'Taille' }] },
          { name: 'secret', label: 'Avancé', type: 'textbox', advanced: true, value: 'garde' },
          { name: 'info', label: 'Note', type: 'info', value: '<b>Lis</b> <script>x</script>' }
        ]
      },
      modele('Bibliothèque libre', 'bibliotheque', 'public', 'en-US', [[2000], [7000, 7020]]),
      modele('Cercle fermé', 'cercle', 'private', 'en-GB', [[2000], [5000, 5070, 5080]]),
      modele('Club ouvert', 'club', 'semiPrivate', 'fr-FR', [[5000, 5070], [100001]]),
      modele('Dépêches Usenet', 'Newznab', 'private', 'en-US', [[2000]], { protocol: 'usenet' }),
      modele('Flux au choix', 'Torznab', 'private', 'en-US', [], { indexerUrls: [''], fields: [{ name: 'baseUrl', label: 'Adresse', type: 'textbox', value: 'https://flux.test' }] }),
      modele('Autre flux au choix', 'Torznab', 'private', 'en-US', []),
      modele('Site bloqué', 'bloque', 'public', 'fr-FR', [[2000]])
    ],
    decouverte: [
      { tmdbId: 2001, title: 'Nosferatu', year: 1922, status: 'released', isTrending: true, ratings: { tmdb: { value: 7.8 } }, genres: ['Horror'], ...affiche('x') },
      { tmdbId: 2002, title: 'Rien du tout', year: 2025, status: 'released', isPopular: true, genres: ['Drama'], ...affiche('x') },
      { tmdbId: 2003, title: 'Bientôt', year: 2027, status: 'announced', isTrending: true },
      { tmdbId: 1001, title: 'Déjà là', year: 1968, status: 'released', isRecommendation: true }
    ],
    series: [
      serieF(1, 'Twin Peaks', 1990, [saison(0, false, 0, 0), saison(1, true, 8, 8), saison(2, true, 22, 22)]),
      serieF(2, 'Le Bureau des légendes', 2015, [saison(1, true, 10, 10), saison(2, true, 0, 10)]),
      serieF(3, 'Arrêtée', 2020, [saison(1, false, 0, 0, 8)], { monitored: false })
    ],
    fileSeries: [5, 6, 7].map((n, i) => ({ id: 30 + i, seriesId: 2, episodeId: 200 + n, downloadId: H('E'), title: 'Le.Bureau.des.Legendes.S02.1080p', size: 20 * Go, sizeleft: 10 * Go, timeleft: '01:00:00', status: 'downloading', trackedDownloadState: 'downloading', episode: { seasonNumber: 2, episodeNumber: n } })),
    programme: [
      { season: 1, number: 3, _embedded: { show: { id: 1, name: 'Severance', type: 'Scripted', weight: 99, premiered: '2022-02-18', rating: { average: 8.4 }, genres: ['Drama', 'Science-Fiction'], summary: '<p>Des <b>employés</b>.</p>', externals: { thetvdb: 371980 }, image: { original: 'https://static.tvmaze.com/uploads/1.jpg' } } } },
      { season: 2, number: 1, _embedded: { show: { id: 1, name: 'Severance', type: 'Scripted', weight: 99, premiered: '2022-02-18', externals: { thetvdb: 371980 } } } },
      { season: 4, number: 1, show: { id: 2, name: 'Rien du tout', type: 'Scripted', weight: 80, externals: { thetvdb: 999 } } },
      { season: 1, number: 1, show: { id: 3, name: 'Talk', type: 'Talk Show', weight: 100, externals: { thetvdb: 998 } } },
      { season: 1, number: 1, show: { id: 4, name: 'Twin Peaks', type: 'Scripted', weight: 90, externals: { thetvdb: 501 } } }
    ],
    // La découverte par les sources : ce que certaines recherches larges renvoient (catégorie:recherche → [nom, Go, pairs]) et les fiches qui vont avec.
    flux: {
      '2000:MULTi': [['Paprika.2006.MULTi.1080p.BluRay', 8, 30], ['Paprika 2006 720p', 3, 10], ['Stalker.1979.1080p', 4, 12], ['Film.introuvable.2024.1080p', 2, 5], ['Pas.Encore.Sorti.2026.1080p', 2, 40], ['Paprika.2006.HDCAM', 1, 99]],
      '2000:FRENCH': [['[ www.Site.cc ] Le.Samourai.1967.FRENCH.1080p', 5, 9]],
      '5000:MULTi': [['Dark.S01.MULTi.1080p', 20, 30], ['Dark.S03.1080p.WEB', 12, 15], ['Twin.Peaks.S01.MULTi.1080p', 10, 10]]
    },
    fichesFilms: [
      f(0, 'Paprika', 2006, { tmdbId: 4977, status: 'released', genres: ['Animation', 'Science Fiction'], ratings: { tmdb: { value: 7.7, votes: 3000 } } }),
      f(0, 'Stalker', 1979, { tmdbId: 1398, status: 'released', genres: ['Drama'], ratings: { tmdb: { value: 8.1, votes: 2000 } } }),
      f(0, 'Le Samouraï', 1967, { tmdbId: 5511, status: 'released', genres: ['Crime'], ratings: { tmdb: { value: 7.9, votes: 900 } } }),
      f(0, 'Pas encore sorti', 2026, { tmdbId: 6000, status: 'inCinemas' })
    ],
    fichesSeries: [{ tvdbId: 334824, title: 'Dark', year: 2017, status: 'ended', genres: ['Drama', 'Science Fiction'], ratings: { value: 8.7, votes: 40000 }, seasons: [{ seasonNumber: 1 }, { seasonNumber: 3 }], ...posterTvdb }],
    appels: [],
    avis: [],
    sid: 0
  }
}

const ecouter = (gestion) =>
  new Promise((ok) => {
    const s = createServer(async (req, res) => {
      let corps = ''
      for await (const m of req) corps += m
      const [statut, valeur, entetes] = await gestion(req, new URL(req.url, 'http://x'), corps)
      res.writeHead(statut, entetes).end(typeof valeur === 'string' ? valeur : JSON.stringify(valeur))
    }).listen(0, '127.0.0.1', () => ok(s))
  })
const adresse = (s) => `http://127.0.0.1:${s.address().port}`
/** Les fiches dont le titre ouvre la recherche (« Le Samourai 1967 » trouve « Le Samouraï »). */
const sansAccents = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const fiches = (l, terme) => l.filter((x) => sansAccents(terme).startsWith(sansAccents(x.title)))

/**
 * systeme: false pour une application sans gestion des programmes. compte : les réglages de creerCompte, pour demander
 * la connexion comme en vrai (avec un calcul allégé) ; sans, l'application est ouverte. domaine : la porte d'Internet en plus.
 * docker : { jellyfin } pour faire comme en conteneur, avec de vrais fichiers et la surveillance des imports.
 */
export async function demarrer({ patience, port = 0, coffre, systeme = true, annonce = null, portCourt = null, compte: reglages = null, domaine = null, docker = null } = {}) {
  const d = donnees()
  const media = mkdtempSync(join(tmpdir(), 'seance-'))
  mkdirSync(join(media, 'outils'))
  writeFileSync(join(media, 'cle.xml'), '<Config><ApiKey>cle-secrete</ApiKey></Config>')
  const arr = (routes) => async (req, url, corps) => {
    if (req.headers['x-api-key'] !== 'cle-secrete') return [401, { message: 'Unauthorized' }]
    const chemin = url.pathname.replace(/^\/api\/v\d\//, '')
    // Communs aux trois : Séance vérifie qu'ils répondent et qu'ils sont réservés à ce PC.
    if (req.method === 'GET' && chemin === 'system/status') return [200, { version: '1.0' }]
    if (req.method === 'GET' && chemin === 'config/host') return [200, { id: 1, bindAddress: '127.0.0.1', authenticationMethod: 'forms' }]
    if (req.method !== 'GET') d.appels.push({ methode: req.method, chemin: chemin + url.search, corps: corps ? JSON.parse(corps) : null })
    if (req.method === 'POST' && chemin === 'command') d.surCommande?.(JSON.parse(corps))
    const r = await routes(req.method, chemin, url, corps && JSON.parse(corps))
    return r === undefined ? [404, { message: 'NotFound' }] : Array.isArray(r) && r.statut ? [r.statut, r.corps] : [200, r]
  }
  const radarr = await ecouter(arr((m, c, url, corps) => {
    // Comme le vrai : ici « imdbId » est un nombre, pas « tt… ».
    if (m === 'POST' && c === 'release/push' && !Number.isInteger(corps.imdbId)) return Object.assign([], { statut: 400, corps: { '$.imdbId': { errors: [] } } })
    if (m === 'POST' && c === 'release/push') return [{ rejected: /CAM/.test(corps.title), rejections: ['Version filmée en salle.'] }]
    if (m !== 'GET') return { id: d.surFilm?.(m, c, corps) ?? 99 }
    if (c === 'config/naming') return { id: 1, renameMovies: true, standardMovieFormat: '{Movie Title} ({Release Year}) {Quality Full}', movieFolderFormat: '{Movie Title} ({Release Year})' }
    if (c === 'config/ui') return { id: 1, movieInfoLanguage: 1, uiLanguage: 1 }
    if (c === 'notification') return [{ id: 1, name: 'srtmerger', fields: [{ name: 'path', value: join(media, 'outils', 'sous-titres.cmd') }] }]
    if (c === 'downloadclient') return [{ id: 1, name: 'qBittorrent', enable: true, fields: [{ name: 'host' }, { name: 'port' }, { name: 'username' }, { name: 'password' }] }]
    if (/^command\/\d+$/.test(c)) return { id: 99, status: 'completed' }
    if (c === 'importlist/movie') return d.decouverte
    if (c === 'movie') return d.films
    if (c === 'queue') return { records: d.file.map((q) => ({ ...q, movie: d.films.find((x) => x.id === q.movieId) })) }
    if (c === 'history') return { records: d.historique }
    if (c === 'history/movie') return d.rangements ?? []
    if (c === 'manualimport') return [{ path: 'C:\\dl\\bonus.mkv', size: 1, quality: { q: 1 }, languages: [], releaseGroup: 'X' }, { path: 'C:\\dl\\film.mkv', size: 9, quality: { q: 1 }, languages: [], releaseGroup: 'X' }]
    if (c === 'release') return [
      version('Nosferatu.1922.720p', 'WEBDL-720p', 4.1, ['English'], { quality: { quality: { name: 'WEBDL-720p', resolution: 720 } } }),
      version('Nosferatu.1922.1080p.x265', 'WEBRip-1080p', 1.6, ['English'], { quality: { quality: { name: 'WEBRip-1080p', resolution: 1080 } } }),
      version('Nosferatu.1922.REMUX.2160p', 'Remux-2160p', 38, ['English'], { rejected: true, rejections: ['Trop volumineux pour le profil choisi.'] }),
      version('Nosferatu.1922.MULTi.1080p', 'Bluray-1080p', 9.8, ['French', 'English'])
    ]
    if (c === 'qualityprofile') return [{ id: 1, name: 'Any', language: { id: -1 } }, { id: 4, name: 'HD-1080p', language: { id: -2 } }, { id: 7, name: 'HD-1080p · toutes langues', language: { id: -1 } }]
    if (c === 'rootfolder') return [{ path: 'D:\\Autre' }, { path: join(media, 'films') + '\\' }]
    if (c === 'movie/lookup' && fiches(d.fichesFilms, url.searchParams.get('term')).length) return fiches(d.fichesFilms, url.searchParams.get('term'))
    if (c === 'movie/lookup') return /rien/.test(url.searchParams.get('term')) ? [] : [f(0, 'Nosferatu', 1922, { tmdbId: 1002 }), f(0, 'Nosferatu le vampire', 1979, { tmdbId: 5, overview: '<img src=x onerror=alert(1)>' })]
    if (c === 'movie/lookup/tmdb') return f(0, 'Nosferatu le vampire', 1979, { tmdbId: 5 })
    const id = /^movie\/(\d+)$/.exec(c)
    return id ? (d.films.find((x) => x.id === +id[1]) ?? (+id[1] === 99 ? f(99, 'Nosferatu le vampire', 1979, { tmdbId: 5 }) : undefined)) : undefined
  }))
  const sonarr = await ecouter(arr((m, c, url, corps) => {
    if (d.sonarrEteint) return Object.assign([], { statut: 503, corps: { message: 'down' } })
    if (m === 'POST' && c === 'release/push') return [{ rejected: /CAM/.test(corps.title), rejections: ['Quality is not wanted in profile'] }]
    if (m === 'POST' && c === 'customformat') return { id: 5, ...corps }
    if (m === 'POST' && c === 'qualityprofile') return { id: 9, ...corps }
    if (m === 'POST' && c === 'series') return (d.surSerie?.(corps), { id: 77, ...corps })
    // Regarder un épisode : ce que fait Sonarr d'une version prise (la mettre dans sa file, la passer à qBittorrent).
    if (m === 'POST' && c === 'release') return d.surPriseSerie?.(corps) ?? {}
    // Retirer de la file : comme le vrai, la version n'y est plus.
    if (m === 'DELETE' && /^queue\/\d+$/.test(c)) return void (d.fileSeries = d.fileSeries.filter((q) => q.id !== Number(c.split('/')[1]))) ?? {}
    if (m === 'PUT' && c === 'episode/monitor') d.surSuivi?.(corps)
    if (m === 'DELETE' && /^episodefile\/\d+$/.test(c) && d.fichiersEpisodes) for (const [k, f] of Object.entries(d.fichiersEpisodes)) if (f.id === Number(c.split('/')[1])) delete d.fichiersEpisodes[k]
    if (m !== 'GET') return {}
    if (c === 'series') return d.series
    if (c === 'command') return d.commandes?.shift() ?? []
    if (c === 'config/naming') return { id: 1, renameEpisodes: true, seriesFolderFormat: '{Series Title}', seasonFolderFormat: 'Season {season}', specialsFolderFormat: 'Specials' }
    if (c === 'notification') return [{ id: 1, name: 'srtmerger', fields: [{ name: 'path', value: join(media, 'outils', 'sous-titres.cmd') }] }]
    if (c === 'downloadclient') return [{ id: 1, name: 'qBittorrent', enable: true, fields: [{ name: 'host' }, { name: 'port' }, { name: 'username' }, { name: 'password' }] }]
    if (c === 'queue') return { records: d.fileSeries.map((q) => ({ ...q, series: d.series.find((x) => x.id === q.seriesId) })) }
    if (c === 'history') return { records: d.historiqueSeries ?? [] }
    if (c === 'history/series') return d.rangementsSeries ?? []
    if (c === 'episodefile') return Object.values(d.fichiersEpisodes ?? {}).filter((x) => x.seriesId === +url.searchParams.get('seriesId'))
    const un = /^episode\/(\d+)$/.exec(c)
    if (un) {
      const e = d.fichiersEpisodes?.[un[1]]
      return e && { id: +un[1], seriesId: e.seriesId, hasFile: true, episodeFile: e }
    }
    if (c === 'rootfolder') return [{ path: join(media, 'series') + '\\' }]
    if (c === 'qualityprofile') return [{ id: 1, name: 'Any', formatItems: [], minFormatScore: 0, cutoffFormatScore: 0 }, { id: 4, name: 'HD-1080p', formatItems: [{ format: 3, name: 'x265', score: 10 }], minFormatScore: 0, cutoffFormatScore: 0 }]
    if (c === 'customformat') return [{ id: 3, name: 'x265' }]
    if (c === 'manualimport') return [{ path: 'C:\\dl\\e1.mkv', quality: { q: 1 }, languages: [], releaseGroup: 'X', episodes: [{ id: 101 }] }, { path: 'C:\\dl\\extrait.mkv', episodes: [] }]
    if (c === 'customformat/schema') return [{ implementation: 'LanguageSpecification', fields: [{ name: 'value', value: 0 }, { name: 'exceptLanguage', value: false }] }]
    if (c === 'series/lookup') {
      const t = url.searchParams.get('term')
      if (fiches(d.fichesSeries, t).length) return fiches(d.fichesSeries, t)
      const severance = { tvdbId: 371980, title: 'Severance', year: 2022, status: 'continuing', seasons: [{ seasonNumber: 0 }, { seasonNumber: 1, statistics: { totalEpisodeCount: 9 } }, { seasonNumber: 2, statistics: { totalEpisodeCount: 10 } }], ...posterTvdb }
      if (t === 'tvdb:501') return [{ ...d.series[0] }]
      if (/^tvdb:/.test(t)) return [severance]
      return /rien/.test(t) ? [] : [severance, { ...d.series[0] }, { title: 'Sans identifiant' }]
    }
    if (c === 'episode') {
      const id = +url.searchParams.get('seriesId')
      if (id === 77 && !d.episodesCharges) return (d.episodesCharges = true) && []
      if (d.episodesSerie) return d.episodesSerie(id)
      return [1, 2].flatMap((sn) => [1, 2, 3].map((n) => ({ id: sn * 100 + n, seasonNumber: sn, episodeNumber: n, title: `Épisode ${n}`, airDateUtc: sn === 2 && n === 3 ? '2099-01-01T00:00:00Z' : '2020-01-01T00:00:00Z', hasFile: sn === 1 || Boolean(d.fichiersEpisodes?.[sn * 100 + n]), episodeFileId: sn * 100 + n, monitored: !(sn === 2 && n === 1) })))
    }
    if (c === 'release') return d.releasesSonarr?.(url) ?? [
      { guid: 'g-pack', indexerId: 3, title: 'Severance.S01.1080p.WEB-DL', quality: { quality: { name: 'WEBDL-1080p', resolution: 1080 } }, size: 9 * Go, seasonNumber: 1, fullSeason: true, languages: [{ name: 'English' }], indexer: 'Libre (Prowlarr)', protocol: 'torrent', seeders: 20, rejected: false },
      { guid: 'g-petit', indexerId: 3, title: 'Severance.S01.1080p.x265', quality: { quality: { name: 'WEBRip-1080p', resolution: 1080 } }, size: 3 * Go, seasonNumber: 1, fullSeason: true, languages: [{ name: 'English' }], indexer: 'Libre', protocol: 'torrent', seeders: 9, rejected: false },
      { guid: 'g-ep', indexerId: 3, title: 'Severance.S01E03.1080p', quality: { quality: { name: 'WEBDL-1080p', resolution: 1080 } }, size: 1.1 * Go, seasonNumber: 1, episodeNumbers: [3], fullSeason: false, languages: [], indexer: 'Libre', protocol: 'torrent', seeders: 12, rejected: false }
    ]
    const id = /^series\/(\d+)$/.exec(c)
    return id ? (d.series.find((x) => x.id === +id[1]) ?? (+id[1] === 77 ? serieF(77, 'Severance', 2022, [saison(1, true, 0, 9)]) : undefined)) : undefined
  }))
  const tvmaze = await ecouter((req, url) => [200, url.pathname.startsWith('/schedule') ? d.programme : []])
  // Wikidata et AlloCiné. Seuls les films 1002 et 1003 y sont ; les autres titres n'y sont pas.
  const avis = await ecouter((req, url) => {
    d.avis.push(url.pathname)
    if (d.avisEnPanne) return [503, 'Indisponible']
    if (url.pathname === '/sparql') {
      const q = url.searchParams.get('query')
      const ids = [...q.matchAll(/"(\d+)"/g)].map((m) => m[1]).filter((i) => q.includes('P4835') || ['1002', '1003'].includes(i))
      return [200, { results: { bindings: ids.map((i) => ({ i: { value: i }, n: { value: '77' } })) } }]
    }
    const item = (qui, note) => `<div class="rating-item"><span class="x rating-title"> ${qui} </span><span class="stareval-note">${note}</span><span class="stareval-review light"> 1200 notes, 7 critiques</span></div>`
    if (url.pathname.startsWith('/film/')) return [200, `${item('Presse', '4,1')}${item('Spectateurs', '4,5')}<span class="stareval-note">1,0</span>`]
    if (url.pathname.startsWith('/series/')) return [200, item('Spectateurs', '4,7')]
    return [200, 'Rien ici']
  })
  // Le service de fiches de Radarr et celui de Sonarr.
  const details = await ecouter((req, url) => {
    const photo = (n) => `https://image.tmdb.org/t/p/h632/${n}.jpg`
    if (d.detailsEnPanne) return [500, 'Panne']
    if (url.pathname.startsWith('/series/')) return [200, { images: [{ coverType: 'Fanart', url: 'https://artworks.thetvdb.com/banners/fond.jpg' }], actors: [{ name: 'Adam Scott', character: 'Mark', image: 'https://ailleurs.test/x.jpg' }], episodes: [[0, 1], [2, 1], [1, 2], [1, 1]].map(([seasonNumber, episodeNumber]) => ({ seasonNumber, episodeNumber, title: `Titre ${episodeNumber}`, airDateUtc: '2020-01-01T00:00:00Z', runtime: 45, overview: 'Un résumé.', image: `https://${seasonNumber === 2 ? 'ailleurs.test' : 'artworks.thetvdb.com'}/e.jpg` })) }]
    return [200, {
      Images: [{ CoverType: 'Fanart', Url: 'https://image.tmdb.org/t/p/original/24Ov8wnusgnzXwjV1eDm0Lzo5da.jpg' }], YoutubeTrailerId: 'U2Qp5pL3ovA', Translations: [{ Language: 'fr-FR', Overview: 'Un comte s’installe à Wisborg, et la ville change.' }],
      Credits: { Crew: [{ Job: 'Director', Name: 'F. W. Murnau' }, { Job: 'Producer', Name: 'Un autre' }], Cast: Array.from({ length: 20 }, (_, i) => ({ Name: `Acteur ${i + 1}`, Character: `Rôle ${i + 1}`, Images: i ? [] : [{ CoverType: 'Headshot', Url: photo('a') }] })) }
    }]
  })
  const prowlarr = await ecouter(arr(async (m, c, url, corps) => {
    if (m === 'POST' && c === 'indexer' && corps.fields.some((x) => x.name === 'cle' && !x.value)) return Object.assign([], { statut: 400, corps: [{ errorMessage: 'Clé refusée.' }] })
    if (m === 'POST' && c === 'indexer/test' && d.essais[corps.name]) {
      const { erreur, attendre } = d.essais[corps.name]
      await attendre
      return erreur ? Object.assign([], { statut: 400, corps: [{ errorMessage: erreur }] }) : {}
    }
    if (m !== 'GET') return {}
    if (c === 'indexer') return d.sources
    if (c === 'indexer/schema') return d.schema
    if (c === 'indexerstatus') return []
    if (c === 'appprofile') return [{ id: 1 }]
    if (c === 'applications') return [{ name: 'Radarr' }, { name: 'Sonarr' }]
    if (c === 'search') {
      const q = url.searchParams.get('query')
      if (/Rien/.test(q)) return []
      const flux = d.flux[`${url.searchParams.get('categories')}:${q}`]
      if (flux) return flux.map(([title, size, seeders]) => ({ guid: `magnet:?xt=${title}`, title, size: size * Go, seeders, indexer: 'Bibliothèque libre', indexerId: 1, protocol: 'torrent' }))
      const r = (title, size, seeders, plus) => ({ guid: `magnet:?xt=${title}`, title, size: size * Go, seeders, indexer: 'Bibliothèque libre', indexerId: 1, protocol: 'torrent', downloadUrl: 'http://127.0.0.1:9696/1/download?apikey=cle-secrete', ...plus })
      if (url.searchParams.get('categories') === '5000') return [r('Severance.S01.1080p.WEB-DL', 12, 30), r('Severance S01E03 1080p', 1.2, 20), r('Severance.S02E01.720p', 0.8, 9), r('Other.Show.S01.1080p', 5, 50), r('Severance.S01.CAM', 1, 40)]
      return [r('Nosferatu.1922.MULTi.1080p.BluRay', 9.8, 40), r('Nosferatu 1922 1080p WEB-DL', 2.1, 12), r('Nosferatu.1922.HDCAM', 0.7, 50), r('Nosferatu.the.Vampyre.1979.720p', 3, 8), r('Nosferatu.1922.REMUX.2160p', 38, 4)]
    }
    return /^indexer\/\d+$/.test(c) ? d.sources[0] : undefined
  }))
  const qbittorrent = await ecouter((req, url, corps) => {
    const c = url.pathname.replace('/api/v2/', '')
    const p = new URLSearchParams(corps)
    if (c === 'auth/login') {
      d.appels.push({ chemin: c })
      return p.get('password') === 'bon' ? [200, 'Ok.', { 'Set-Cookie': `SID=s${++d.sid}; HttpOnly; path=/` }] : [200, 'Fails.']
    }
    if (!d.sid || req.headers.cookie !== `SID=s${d.sid}`) return [403, 'Forbidden']
    if (req.method === 'POST') d.appels.push({ chemin: c, corps: Object.fromEntries(p) })
    const parHash = d.torrents.find((t) => t.hash === (url.searchParams.get('hashes') ?? url.searchParams.get('hash') ?? p.get('hashes') ?? p.get('hash')))
    if (c === 'torrents/info' && url.searchParams.has('hashes')) return [200, parHash ? [parHash] : []]
    if (c === 'torrents/info') return [200, d.torrents.filter((t) => (t.category ?? 'radarr') === url.searchParams.get('category'))]
    // Regarder pendant le téléchargement : les fichiers du torrent et ses morceaux.
    if (c === 'torrents/files') return [200, parHash?.fichiers ?? []]
    if (c === 'torrents/properties') return [200, { piece_size: parHash?.taillePiece ?? 1024 ** 2, save_path: parHash?.save_path }]
    if (c === 'torrents/pieceStates') return [200, parHash?.morceaux ?? []]
    if (c === 'torrents/toggleSequentialDownload' && parHash) parHash.seq_dl = !parHash.seq_dl
    if (c === 'torrents/toggleFirstLastPiecePrio' && parHash) parHash.f_l_piece_prio = !parHash.f_l_piece_prio
    if (c === 'torrents/filePrio')
      for (const i of p.get('id').split('|')) {
        const f = d.torrents.find((t) => t.hash === p.get('hash'))?.fichiers?.find((x) => x.index === Number(i))
        if (f) f.priority = Number(p.get('priority'))
      }
    if (c === 'torrents/reannounce') d.surRelance?.(parHash)
    if (c === 'torrents/delete') d.torrents = d.torrents.filter((t) => !p.get('hashes').split('|').includes(t.hash))
    if (c === 'transfer/info') return [200, { dl_info_speed: 5.4 * 1024 ** 2, dl_rate_limit: 0 }]
    if (c === 'app/networkInterfaceList') return [200, d.cartes]
    if (c === 'app/preferences') return [200, { current_network_interface: d.carteLiee }]
    if (c === 'app/setPreferences') return (d.carteLiee = JSON.parse(p.get('json')).current_network_interface ?? d.carteLiee), [200, 'Ok.']
    if (['torrents/pause', 'torrents/resume'].includes(c) && d.version5) return [404, 'Not Found']
    return [200, 'v']
  })
  const cle = join(media, 'cle.xml')
  const config = { patienceEnvoi: patience, patienceMenage: patience, donnees: join(media, 'donnees'), dossierLecture: join(media, 'lectures'), media, films: join(media, 'films'), series: join(media, 'series'), outils: join(media, 'outils'), radarr: adresse(radarr), sonarr: adresse(sonarr), prowlarr: adresse(prowlarr), tvmaze: adresse(tvmaze), details: { films: `${adresse(details)}/films`, series: `${adresse(details)}/series` }, avis: { pause: 0, allocine: adresse(avis), wikidata: adresse(avis) }, configRadarr: cle, configSonarr: cle, configProwlarr: cle, categorie: 'radarr', categorieSeries: 'sonarr', langueSousTitres: 'fre', qbittorrentExe: 'absent.exe', pauseFlux: 0 }
  let garde = null
  const memoire = coffre ?? { lire: async () => garde, ecrire: async (v) => (garde = v) }
  const qb = creerQb(adresse(qbittorrent), memoire)
  const programmes = systeme ? systemeFaux({ config: { ...config, qbittorrent: adresse(qbittorrent) }, qb, cle }) : null
  // Le pare-feu et le réseau sont faux, et le port du téléphone reste sur ce PC.
  const pareFeu = { ouverte: false, async regleOuverte() { return this.ouverte }, async ouvrir() { this.ouverte = true }, async profils() { return [{ ip: '192.168.1.20', public: false }] } }
  const portTelephone = await new Promise((ok) => { const s = createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)) }) })
  const acces = creerAcces({ donnees: join(media, 'acces'), port: portTelephone, annonce, portCourt, reseau: pareFeu, ecoute: '127.0.0.1' })
  const enConteneur = docker && commeDocker({ d, config, media, docker, sources: { radarr: adresse(radarr), sonarr: adresse(sonarr) }, cle })
  const application = creerApplication(config, qb, programmes?.systeme, acces, enConteneur?.imports)
  const compte = reglages && creerCompte({ donnees: join(media, 'compte'), cout: 1024, ...reglages })
  await acces.demarrer(application, compte || null)
  const seance = creerServeur(application, compte ? { compte } : { sansCompte: true })
  await new Promise((ok) => seance.listen(port, '127.0.0.1', ok))
  const internet = domaine && creerServeur(application, { compte, domaine })
  if (internet) await new Promise((ok) => internet.listen(0, '127.0.0.1', ok))
  return { ...enConteneur, d, config, application, programmes, pareFeu, qbittorrent: adresse(qbittorrent), telephone: `http://127.0.0.1:${portTelephone}`, base: adresse(seance), compte, internet: internet && adresse(internet), fermer: () => acces.fermer() || [seance, ...(internet ? [internet] : []), radarr, sonarr, prowlarr, tvmaze, avis, details, qbittorrent].forEach((s) => { s.closeAllConnections(); s.close() }) }
}

/**
 * La démonstration d'un conteneur : les fichiers existent, Séance suit les imports et « lance » les sous-titres.
 * arriverFilm et arriverEpisode font ce que feraient Radarr et Sonarr en rangeant un téléchargement.
 */
function commeDocker({ d, config, media, docker, sources, cle }) {
  config.docker = { jellyfin: Boolean(docker.jellyfin), pages: {} }
  const journal = join(config.outils, 'sous-titres.jsonl')
  const video = (...chemin) => {
    const f = join(media, ...chemin)
    mkdirSync(dirname(f), { recursive: true })
    writeFileSync(f, `video ${chemin.at(-1)}`)
    return f
  }
  const ancien = new Date(Date.now() - 30 * 86400_000).toISOString()
  for (const film of d.films.filter((x) => x.movieFile)) {
    film.movieFile.path = video('films', film.movieFile.relativePath)
    film.movieFile.dateAdded = ancien
  }
  d.fichiersEpisodes = Object.fromEntries([101, 102, 103].map((id) => [id, { id, seriesId: 2, path: video('series', `e${id}.mkv`), dateAdded: ancien }]))
  d.historiqueSeries = []
  let import_ = 0
  const depuis = (age) => new Date(Date.now() - age).toISOString()

  function arriverFilm(id, { age = 0 } = {}) {
    const film = d.films.find((x) => x.id === id)
    const path = video('films', `${film.title}.mkv`)
    Object.assign(film, { hasFile: true, movieFile: { path, relativePath: `${film.title}.mkv`, size: 1e9, quality: { quality: { name: 'Bluray-1080p' } }, mediaInfo: { subtitles: '' }, dateAdded: depuis(age) } })
    d.historique.push({ id: ++import_, movieId: id, date: new Date().toISOString(), data: { importedPath: path } })
    return path
  }
  function arriverEpisode(serieId, saison, numero, { age = 0 } = {}) {
    const id = saison * 100 + numero
    const path = video('series', `e${id}.mkv`)
    d.fichiersEpisodes[id] = { id, seriesId: serieId, path, dateAdded: depuis(age) }
    d.historiqueSeries.push({ id: ++import_, seriesId: serieId, episodeId: id, date: new Date().toISOString(), data: { importedPath: path } })
    return path
  }

  // Le script des sous-titres, sans rien chercher : il écrit dans le journal comme le vrai.
  const script = { duree: 0 }
  const lancer = async (fichier, id, app) => {
    const ligne = (etat) => appendFileSync(journal, `${JSON.stringify({ date: new Date().toISOString(), [app === 'radarr' ? 'filmId' : 'serieId']: id, fichier, etat })}\n`)
    ligne('debut')
    await new Promise((ok) => setTimeout(ok, script.duree))
    ligne('merged')
  }
  const imports = creerImports({
    donnees: join(media, 'imports'),
    sources: { radarr: creerArr('Radarr', `${sources.radarr}/api/v3`, cle), sonarr: creerArr('Sonarr', `${sources.sonarr}/api/v3`, cle) },
    lancer,
    journaliser: () => {}
  })
  return { imports, script, arriverFilm, arriverEpisode }
}

if (process.argv[1] === import.meta.filename) {
  // DOCKER=1 : comme en conteneur sans Jellyfin (JELLYFIN=1 pour l'avoir). « Relancer la recherche » fait alors arriver le fichier.
  const docker = process.env.DOCKER === '1' ? { jellyfin: process.env.JELLYFIN === '1' } : null
  // COMPTES=1 : avec de vrais comptes. Un film ajouté arrive en quelques secondes ; envoyé, il est supprimé 20 secondes après.
  const comptes = process.env.COMPTES === '1'
  const s = await demarrer({ port: Number(process.env.PORT) || 7901, docker, ...(comptes && { compte: { appareilPossible: Boolean(docker) }, patience: 20_000 }) })
  if (docker) {
    s.script.duree = 5000
    s.imports.surveiller(3000)
    const bientot = (faire) => setTimeout(faire, 4000)
    s.d.surCommande = (c) => {
      if (c.name === 'MoviesSearch') for (const id of c.movieIds) bientot(() => s.arriverFilm(id))
      if (c.name === 'SeasonSearch') bientot(() => [1, 2].forEach((n) => s.arriverEpisode(c.seriesId, c.seasonNumber, n)))
    }
  }
  if (comptes) {
    let dernier = 98
    s.d.surFilm = (m, c, corps) => {
      if (m === 'POST' && c === 'movie') {
        const id = ++dernier
        s.d.films.push({ ...corps, id, added: new Date().toISOString(), isAvailable: true, hasFile: false })
        if (docker) setTimeout(() => s.d.films.some((x) => x.id === id) && s.arriverFilm(id), 5000)
        return id
      }
      const retire = m === 'DELETE' && /^movie\/(\d+)/.exec(c)
      if (retire) s.d.films.splice(s.d.films.findIndex((x) => x.id === +retire[1]), 1)
    }
    await s.application.traiter('POST', 'qbittorrent/connexion', { utilisateur: 'admin', motDePasse: 'bon' })
    s.application.demandes.surveiller(5000)
    s.application.menage.surveiller(5000)
  }
  writeFileSync(s.application.journal, `${JSON.stringify({ date: new Date().toISOString(), filmId: 1, etat: 'merged', source: 'OpenSubtitles', synchro: 0.86 })}\n${JSON.stringify({ date: new Date().toISOString(), filmId: 2, etat: 'not-found' })}\n`)
  console.log(`Démonstration : ${s.base} (mot de passe qBittorrent : bon ; accès téléphone, à activer : ${s.telephone})`)
}
