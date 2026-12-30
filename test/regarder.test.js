// « Regarder maintenant » de bout en bout, sur les faux Radarr et qBittorrent, avec un faux ffmpeg.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { after, before, test } from 'node:test'
import { demarrer } from './faux.js'

const Mo = 1024 ** 2
const Go = 1024 ** 3
let s
const lances = []
before(async () => {
  s = await demarrer()
  // ffprobe répond un film H.264 de 100 minutes ; ffmpeg écrit quatre segments et tourne jusqu'à ce qu'on l'arrête.
  s.config.spawnLecture = (exe, args) => {
    const p = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stderr: new PassThrough(), kill: () => setImmediate(() => p.emit('close', null)) })
    lances.push({ exe, args, p })
    setImmediate(() => {
      if (args[0] === '-version') return p.emit('close', 0)
      if (/ffprobe/.test(exe)) {
        p.stdout.end(JSON.stringify({ streams: [{ index: 0, codec_type: 'video', codec_name: 'h264', pix_fmt: 'yuv420p', height: 1080 }, { index: 1, codec_type: 'audio', codec_name: 'aac', channels: 2 }], format: { duration: '6000', bit_rate: '4000000' } }))
        return p.emit('close', 0)
      }
      writeFileSync(args.at(-1), `#EXTM3U\n${'#EXTINF:4.0,\ns00000.ts\n'.repeat(4)}`)
      writeFileSync(join(args.at(-1), '..', 's00000.ts'), 'segment')
    })
    return p
  }
  await s.application.traiter('POST', 'qbittorrent/connexion', { utilisateur: 'admin', motDePasse: 'bon' })
})
after(() => s.fermer())

const api = async (methode, chemin, corps) => {
  const r = await fetch(`${s.base}/api/${chemin}`, { method: methode, headers: { 'X-Seance': '1' }, body: corps && JSON.stringify(corps) })
  return { statut: r.status, corps: await r.json() }
}
const attendre = async (condition, fois = 300) => {
  for (let i = 0; i < fois; i++) {
    const v = await condition()
    if (v) return v
    await new Promise((ok) => setTimeout(ok, 20))
  }
  throw new Error('trop long')
}

test('regarder : le torrent en cours passe dans l’ordre, la vidéo est lue par le relais, puis servie au navigateur', async () => {
  // Metropolis se télécharge (hash « a »…) : un petit fichier, puis la vidéo, dans un torrent à morceaux de 1 Mo.
  const dossier = join(s.config.media, 'downloads')
  mkdirSync(join(dossier, 'Metropolis'), { recursive: true })
  writeFileSync(join(dossier, 'Metropolis', 'Metropolis.mkv'), Buffer.alloc(4 * Mo, 7))
  Object.assign(s.d.torrents[0], {
    save_path: dossier,
    num_seeds: 14,
    taillePiece: Mo,
    fichiers: [{ index: 0, name: 'Metropolis/lisez-moi.txt', size: 100, piece_range: [0, 0] }, { index: 1, name: 'Metropolis/Metropolis.mkv', size: 4 * Mo, piece_range: [0, 4] }],
    morceaux: [2, 2, 0, 0, 2]
  })
  assert.equal((await api('GET', 'etat')).corps.regarder, true)
  const { statut, corps } = await api('POST', 'films/4/regarder', { hauteur: 720 })
  assert.equal(statut, 200)
  const id = corps.lecture
  const e = await attendre(async () => {
    const r = (await api('GET', `lecture/${id}`)).corps
    return r.segments && r
  })
  assert.equal(e.etat, 'preparation')
  assert.equal(e.version, 'Metropolis.1927.1080p')
  assert.deepEqual(e.torrent, { vitesse: 5.4 * Mo, pairs: 14, progression: 0.42, bloque: false, attendu: null })
  // 2 Mo moins 100 octets d'avance, à 500 000 octets par seconde de film : 4 secondes.
  assert.equal(e.avance, 4)
  assert.equal(e.pret, false, 'le téléchargement est plus rapide que la lecture, mais pas encore 20 secondes d’avance')
  const qb = s.d.appels.map((a) => a.chemin)
  assert.ok(qb.includes('torrents/toggleSequentialDownload') && qb.includes('torrents/toggleFirstLastPiecePrio'))
  const sonde = lances.find((l) => /ffprobe/.test(l.exe) && l.args[0] !== '-version')
  assert.match(sonde.args.at(-1), /^http:\/\/127\.0\.0\.1:\d+\/[0-9a-f]{32}$/, 'ffmpeg lit par le relais, pas le fichier')

  const segment = await fetch(`${s.base}/flux/${id}/s00000.ts`)
  assert.equal(segment.status, 200)
  assert.equal(segment.headers.get('content-type'), 'video/mp2t')
  assert.equal(segment.headers.get('content-disposition'), null)
  assert.equal(await segment.text(), 'segment')
  assert.equal((await fetch(`${s.base}/flux/${id}/index.m3u8`)).headers.get('content-type'), 'application/vnd.apple.mpegurl')
  assert.equal((await fetch(`${s.base}/flux/${id}/s00000.ts`, { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403)

  await api('DELETE', `lecture/${id}`)
  assert.equal((await api('GET', `lecture/${id}`)).statut, 404)
  assert.equal((await fetch(`${s.base}/flux/${id}/s00000.ts`)).status, 404)
})

test('regarder : un film déjà là se lit depuis son fichier, sans qBittorrent', async () => {
  const chemin = join(s.config.films, 'Night', 'Night.mkv')
  mkdirSync(join(s.config.films, 'Night'), { recursive: true })
  writeFileSync(chemin, 'film')
  s.d.films[0].movieFile.path = chemin
  const { corps } = await api('POST', 'films/1/regarder', {})
  const e = await attendre(async () => {
    const r = (await api('GET', `lecture/${corps.lecture}`)).corps
    return r.segments && r
  })
  assert.equal(e.pret, true)
  assert.equal(e.torrent, null)
  assert.equal(lances.filter((l) => /ffprobe/.test(l.exe)).at(-1).args.at(-1), chemin)
  await api('DELETE', `lecture/${corps.lecture}`)
})

// ---------- les séries ----------
const Hx = (c) => c.repeat(40)
const dossierDl = () => join(s.config.media, 'downloads')
const lectureLancee = async (chemin, corps = {}) => {
  const r = await api('POST', chemin, corps)
  assert.equal(r.statut, 200, JSON.stringify(r.corps))
  const e = await attendre(async () => {
    const x = (await api('GET', `lecture/${r.corps.lecture}`)).corps
    return (x.segments || x.etat === 'erreur') && x
  }, 1000)
  return { ...r.corps, e }
}

test('regarder un épisode : dans le pack déjà en route, son fichier passe en tête et seuls ses morceaux comptent', async () => {
  // Le Bureau des légendes, saison 2 en pack (hash « e »…) : l'épisode 2 est le deuxième fichier, après 2 Mo de l'épisode 1.
  mkdirSync(join(dossierDl(), 'Bureau.S02', 'Sample'), { recursive: true })
  writeFileSync(join(dossierDl(), 'Bureau.S02', 'Bureau.S02E02.mkv'), Buffer.alloc(3 * Mo, 7))
  const pack = s.d.torrents.find((t) => t.hash === Hx('e'))
  Object.assign(pack, {
    save_path: dossierDl(),
    num_seeds: 8,
    taillePiece: Mo,
    fichiers: [
      { index: 0, name: 'Bureau.S02/Bureau.S02E01.mkv', size: 2 * Mo, priority: 1 },
      { index: 1, name: 'Bureau.S02/Bureau.S02E02.mkv', size: 3 * Mo, priority: 1 },
      { index: 2, name: 'Bureau.S02/Sample/bureau.s02e02.sample.mkv', size: Mo, priority: 7 }
    ],
    morceaux: [0, 0, 2, 2, 0, 0]
  })
  s.d.fileSeries.push({ id: 40, seriesId: 2, episodeId: 202, downloadId: Hx('E'), title: 'Le.Bureau.des.Legendes.S02.1080p', size: 20 * Go, sizeleft: 10 * Go, status: 'downloading', trackedDownloadState: 'downloading', episode: { seasonNumber: 2, episodeNumber: 2 } })
  const { lecture, e } = await lectureLancee('series/2/episodes/202/regarder', { hauteur: 720 })
  assert.equal(e.etat, 'preparation', e.erreur)
  assert.equal(e.titre, 'Le Bureau des légendes S02E02')
  assert.equal(e.version, 'Le.Bureau.des.Legendes.S02.1080p')
  assert.equal(e.suivant, null, 'l’épisode 3 n’est pas encore diffusé')
  // Deux morceaux sur trois de l'épisode : la progression est la sienne, pas celle du pack.
  assert.equal(e.torrent.progression, 2 / 3)
  assert.equal(e.avance, 4, '2 Mo d’avance à 500 000 octets par seconde')
  const prio = s.d.appels.filter((a) => a.chemin === 'torrents/filePrio').map((a) => a.corps)
  assert.deepEqual(prio, [{ hash: Hx('e'), id: '1', priority: '7' }, { hash: Hx('e'), id: '2', priority: '1' }], 'l’épisode en tête, le reste en priorité normale (jamais ignoré)')
  const sonde = lances.filter((l) => /ffprobe/.test(l.exe) && l.args[0] !== '-version').at(-1)
  const relais = await fetch(sonde.args.at(-1), { headers: { Range: 'bytes=0-99' } })
  assert.equal(relais.status, 206)
  assert.equal(relais.headers.get('content-range'), `bytes 0-99/${3 * Mo}`)
  assert.equal(Buffer.from(await relais.arrayBuffer()).length, 100)
  await api('DELETE', `lecture/${lecture}`)
})

test('regarder un épisode déjà là : depuis son fichier, et l’épisode suivant est proposé', async () => {
  const chemin = join(s.config.series, 'Twin Peaks', 'Season 1', 'Twin.Peaks.S01E01.mkv')
  mkdirSync(join(chemin, '..'), { recursive: true })
  writeFileSync(chemin, 'episode')
  s.d.fichiersEpisodes = { 101: { seriesId: 1, path: chemin } }
  const { lecture, e } = await lectureLancee('series/1/episodes/101/regarder')
  assert.equal(e.pret, true)
  assert.equal(e.torrent, null)
  assert.deepEqual(e.suivant, { serie: 1, id: 102, saison: 1, numero: 2, titre: 'Épisode 2', serieTitre: 'Twin Peaks', pret: true })
  assert.equal(lances.filter((l) => /ffprobe/.test(l.exe)).at(-1).args.at(-1), chemin)
  await api('DELETE', `lecture/${lecture}`)
})

test('regarder un épisode qui manque : la version seule la mieux partagée est prise par Sonarr, puis lue', async () => {
  const appels = s.d.appels.length
  s.d.releasesSonarr = (url) =>
    url.searchParams.get('episodeId') === '201'
      ? [
          { guid: 'g-pack2', indexerId: 3, title: 'Le.Bureau.des.Legendes.S02.1080p.WEB.x264', size: 20 * Go, seasonNumber: 2, fullSeason: true, protocol: 'torrent', seeders: 50, rejected: false },
          { guid: 'g-e1', indexerId: 3, title: 'Le.Bureau.des.Legendes.S02E01.1080p.WEB.x264', size: 2 * Go, seasonNumber: 2, episodeNumbers: [1], fullSeason: false, protocol: 'torrent', seeders: 15, rejected: false },
          { guid: 'g-e1-faible', indexerId: 3, title: 'Le.Bureau.des.Legendes.S02E01.1080p.WEB.x264-AUTRE', size: 2 * Go, seasonNumber: 2, episodeNumbers: [1], fullSeason: false, protocol: 'torrent', seeders: 3, rejected: false }
        ]
      : []
  s.d.surPriseSerie = (corps) => {
    writeFileSync(join(dossierDl(), 'Bureau.S02E01.mkv'), Buffer.alloc(2 * Mo, 1))
    s.d.torrents.push({ hash: Hx('f'), name: 'Bureau.S02E01', progress: 0.5, dlspeed: Mo, state: 'downloading', category: 'sonarr', size: 2 * Mo, save_path: dossierDl(), taillePiece: Mo, num_seeds: 15, fichiers: [{ index: 0, name: 'Bureau.S02E01.mkv', size: 2 * Mo, priority: 1 }], morceaux: [2, 0] })
    s.d.fileSeries.push({ id: 41, seriesId: 2, episodeId: 201, downloadId: Hx('F'), title: corps.guid, size: 2 * Go, sizeleft: Go, status: 'downloading', trackedDownloadState: 'downloading', episode: { seasonNumber: 2, episodeNumber: 1 } })
    return {}
  }
  const { lecture, e } = await lectureLancee('series/2/episodes/201/regarder')
  assert.equal(e.etat, 'preparation', e.erreur)
  const nouveaux = s.d.appels.slice(appels)
  assert.deepEqual(nouveaux.find((a) => a.chemin === 'release')?.corps, { guid: 'g-e1', indexerId: 3 }, 'l’épisode seul bien partagé, pas le pack')
  assert.deepEqual(nouveaux.find((a) => a.chemin === 'episode/monitor')?.corps, { episodeIds: [201], monitored: true }, 'seul cet épisode devient suivi')
  assert.ok(!nouveaux.some((a) => a.chemin === 'torrents/filePrio'), 'un torrent d’un seul fichier ne change pas de priorité')
  assert.equal(e.suivant.id, 202)
  // Déjà en route : le préparer ne reprend rien.
  assert.deepEqual((await api('POST', 'series/2/episodes/201/precharger')).corps, { etat: 'route' })
  assert.equal(s.d.appels.filter((a) => a.chemin === 'release').length, 1)
  await api('DELETE', `lecture/${lecture}`)
})

test('regarder une série pas encore ajoutée : ajoutée pour cet épisode seul, retirée si aucune version ne convient', async () => {
  s.d.releasesSonarr = () => []
  const { id, e } = await lectureLancee('versions/regarder-serie', { tvdbId: 371980, profil: 4, langue: 'vo', episodes: [{ saison: 2, numero: 1 }] })
  assert.equal(id, 77)
  assert.equal(e.etat, 'erreur')
  assert.equal(e.erreur, 'Aucune version acceptée par ton profil n’est assez partagée pour regarder cet épisode tout de suite.')
  const ajout = s.d.appels.find((a) => a.methode === 'POST' && a.chemin === 'series')
  assert.equal(ajout.corps.monitorNewItems, 'none', 'rien d’autre n’est suivi')
  assert.ok(s.d.appels.some((a) => a.methode === 'DELETE' && a.chemin.startsWith('series/77?')), 'rien de pris : la série ne reste pas')
  assert.equal((await api('POST', 'versions/regarder-serie', { tvdbId: 371980, episodes: [] })).statut, 400)
})

test('regarder : une version que personne ne partage est abandonnée (liste noire) et la suivante est prise', async () => {
  s.config.patienceSources = 50
  mkdirSync(dossierDl(), { recursive: true })
  // Le téléchargement de l'épisode déjà en route (test précédent) a perdu toutes ses sources.
  Object.assign(s.d.torrents.find((x) => x.hash === Hx('f')), { state: 'metaDL', fichiers: [], num_seeds: 0, num_leechs: 0, dlspeed: 0 })
  const appels = s.d.appels.length
  s.d.releasesSonarr = (url) =>
    url.searchParams.get('episodeId') === '201'
      ? [
          { guid: 'g-mort', indexerId: 3, title: 'Le.Bureau.des.Legendes.S02E01.1080p.WEB.x264-MORT', size: 2 * Go, seasonNumber: 2, episodeNumbers: [1], fullSeason: false, protocol: 'torrent', seeders: 80, rejected: false },
          { guid: 'g-vivant', indexerId: 3, title: 'Le.Bureau.des.Legendes.S02E01.1080p.WEB.x264-VIVANT', size: 2 * Go, seasonNumber: 2, episodeNumbers: [1], fullSeason: false, protocol: 'torrent', seeders: 12, rejected: false }
        ]
      : []
  s.d.surPriseSerie = (corps) => {
    if (corps.guid === 'g-mort') {
      // Annoncée avec 80 sources, mais personne : qBittorrent attend ses informations sans jamais les recevoir.
      s.d.torrents.push({ hash: Hx('9'), name: 'MORT', progress: 0, dlspeed: 0, state: 'metaDL', category: 'sonarr', size: 0, save_path: dossierDl(), num_seeds: 0, num_leechs: 0, fichiers: [] })
      s.d.fileSeries.push({ id: 52, seriesId: 2, episodeId: 201, downloadId: Hx('9'), title: 'Le.Bureau.des.Legendes.S02E01.1080p.WEB.x264-MORT', size: 0, sizeleft: 0, status: 'queued', episode: { seasonNumber: 2, episodeNumber: 1 } })
    } else {
      writeFileSync(join(dossierDl(), 'Bureau.S02E01.VIVANT.mkv'), Buffer.alloc(2 * Mo, 1))
      s.d.torrents.push({ hash: Hx('8'), name: 'VIVANT', progress: 0.5, dlspeed: Mo, state: 'downloading', category: 'sonarr', size: 2 * Mo, save_path: dossierDl(), taillePiece: Mo, num_seeds: 12, fichiers: [{ index: 0, name: 'Bureau.S02E01.VIVANT.mkv', size: 2 * Mo, priority: 1 }], morceaux: [2, 0] })
      s.d.fileSeries.push({ id: 53, seriesId: 2, episodeId: 201, downloadId: Hx('8'), title: 'Le.Bureau.des.Legendes.S02E01.1080p.WEB.x264-VIVANT', size: 2 * Go, sizeleft: Go, status: 'downloading', episode: { seasonNumber: 2, episodeNumber: 1 } })
    }
    return {}
  }
  try {
    const { lecture, e } = await lectureLancee('series/2/episodes/201/regarder')
    assert.equal(e.etat, 'preparation', e.erreur)
    const nouveaux = s.d.appels.slice(appels)
    assert.deepEqual(nouveaux.filter((a) => a.chemin === 'release').map((a) => a.corps.guid), ['g-mort', 'g-vivant'])
    const retraits = nouveaux.filter((a) => a.methode === 'DELETE' && a.chemin.startsWith('queue/'))
    assert.deepEqual(retraits.map((a) => a.chemin.split('?')[0]), ['queue/41', 'queue/52'], 'celle déjà en route, puis la première prise')
    assert.ok(retraits.every((a) => /blocklist=true/.test(a.chemin) && /skipRedownload=true/.test(a.chemin)), 'liste noire, sans recherche automatique')
    await api('DELETE', `lecture/${lecture}`)
  } finally {
    delete s.config.patienceSources
  }
})

test('regarder : une version que qBittorrent refuse (il a déjà son torrent, mort) : le reste est retiré et la suivante est prise', async () => {
  s.config.patienceSources = 50
  // L'épisode du test précédent perd lui aussi ses sources ; un reste mort d'un ancien essai traîne dans qBittorrent.
  Object.assign(s.d.torrents.find((x) => x.hash === Hx('8')), { state: 'metaDL', fichiers: [], num_seeds: 0, num_leechs: 0, dlspeed: 0, progress: 0 })
  s.d.torrents.push({ hash: Hx('7'), name: 'Le.Bureau.des.Legendes.S02E01.1080p.WEB.x264-DOUBLE.mkv', progress: 0, dlspeed: 0, state: 'metaDL', category: 'sonarr', size: 0, num_seeds: 0, num_leechs: 0, fichiers: [] })
  const appels = s.d.appels.length
  s.d.releasesSonarr = (url) =>
    url.searchParams.get('episodeId') === '201'
      ? [
          { guid: 'g-double', indexerId: 3, title: 'Le.Bureau.des.Legendes.S02E01.1080p.WEB.x264-DOUBLE', size: 2 * Go, seasonNumber: 2, episodeNumbers: [1], fullSeason: false, protocol: 'torrent', seeders: 90, rejected: false },
          { guid: 'g-bon', indexerId: 3, title: 'Le.Bureau.des.Legendes.S02E01.1080p.WEB.x264-BON', size: 2 * Go, seasonNumber: 2, episodeNumbers: [1], fullSeason: false, protocol: 'torrent', seeders: 10, rejected: false }
        ]
      : []
  s.d.surPriseSerie = (corps) => {
    if (corps.guid === 'g-double') return Object.assign([], { statut: 500, corps: { message: 'Failed to connect to qBittorrent, check your settings.' } })
    writeFileSync(join(dossierDl(), 'Bureau.S02E01.BON.mkv'), Buffer.alloc(2 * Mo, 1))
    s.d.torrents.push({ hash: Hx('6'), name: 'BON', progress: 0.5, dlspeed: Mo, state: 'downloading', category: 'sonarr', size: 2 * Mo, save_path: dossierDl(), taillePiece: Mo, num_seeds: 10, fichiers: [{ index: 0, name: 'Bureau.S02E01.BON.mkv', size: 2 * Mo, priority: 1 }], morceaux: [2, 0] })
    s.d.fileSeries.push({ id: 54, seriesId: 2, episodeId: 201, downloadId: Hx('6'), title: 'Le.Bureau.des.Legendes.S02E01.1080p.WEB.x264-BON', size: 2 * Go, sizeleft: Go, status: 'downloading', episode: { seasonNumber: 2, episodeNumber: 1 } })
    return {}
  }
  try {
    const { lecture, e } = await lectureLancee('series/2/episodes/201/regarder')
    assert.equal(e.etat, 'preparation', e.erreur)
    assert.deepEqual(s.d.appels.slice(appels).filter((a) => a.chemin === 'release').map((a) => a.corps.guid), ['g-double', 'g-bon'])
    assert.ok(s.d.appels.slice(appels).some((a) => a.chemin === 'torrents/delete' && a.corps.hashes === Hx('7')), 'le reste mort est retiré de qBittorrent')
    await api('DELETE', `lecture/${lecture}`)
  } finally {
    delete s.config.patienceSources
  }
})

test('regarder : le début du fichier manque alors que le reste arrive : qBittorrent est relancé, puis la lecture part', async () => {
  // Le cas du serveur : 75 % reçus au hasard, « dans l'ordre » allumé trop tard, les premiers morceaux toujours absents.
  s.config.relanceDebut = 30
  mkdirSync(join(dossierDl(), 'Voyage'), { recursive: true })
  writeFileSync(join(dossierDl(), 'Voyage', 'Voyage.mkv'), Buffer.alloc(4 * Mo, 3))
  const t = { hash: '1b'.repeat(20), name: 'Le.Voyage.1902.1080p', progress: 0.75, dlspeed: 19 * Mo, state: 'downloading', size: 4 * Mo, save_path: dossierDl(), num_seeds: 40, taillePiece: Mo, seq_dl: false, f_l_piece_prio: false, fichiers: [{ index: 0, name: 'Voyage/Voyage.mkv', size: 4 * Mo, priority: 1 }], morceaux: [0, 0, 2, 2] }
  s.d.torrents.push(t)
  s.d.file.push({ id: 13, movieId: 3, downloadId: t.hash.toUpperCase(), title: 'Le.Voyage.1902.1080p', size: 4 * Mo, sizeleft: Mo, status: 'downloading', trackedDownloadState: 'downloading' })
  // Relancé, qBittorrent prend enfin le début.
  s.d.surRelance = (x) => x === t && (t.morceaux = [2, 2, 2, 0])
  const appels = s.d.appels.length
  try {
    const { lecture, e } = await lectureLancee('films/3/regarder')
    assert.equal(e.etat, 'preparation', e.erreur)
    const qb = s.d.appels.slice(appels).filter((a) => a.corps?.hashes === t.hash || a.corps?.hash === t.hash).map((a) => a.chemin.replace('torrents/', ''))
    assert.deepEqual(qb, [
      'toggleSequentialDownload', 'toggleFirstLastPiecePrio',
      'toggleSequentialDownload', 'toggleSequentialDownload', 'toggleFirstLastPiecePrio', 'toggleFirstLastPiecePrio', 'filePrio', 'reannounce'
    ], 'dans l’ordre dès l’arrivée du torrent, puis la relance : coupés et remis, le fichier en tête, nouvelle annonce')
    assert.equal(t.seq_dl, true)
    assert.equal(t.f_l_piece_prio, true)
    assert.equal(e.version, 'Le.Voyage.1902.1080p')
    await api('DELETE', `lecture/${lecture}`)
  } finally {
    delete s.config.relanceDebut
    delete s.d.surRelance
  }
})
