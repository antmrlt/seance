// Regarder comme sur un service de streaming : ce qui n'est venu que pour être regardé est retiré à la fin de la lecture.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { after, before, test } from 'node:test'
import { creerEphemeres } from '../serveur/ephemere.js'
import { demarrer } from './faux.js'

const Mo = 1024 ** 2
const Go = 1024 ** 3
let s
before(async () => {
  s = await demarrer()
  s.config.graceEphemere = 0
  s.config.spawnLecture = (exe, args) => {
    const p = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stderr: new PassThrough(), kill: () => setImmediate(() => p.emit('close', null)) })
    setImmediate(() => {
      if (args[0] === '-version') return p.emit('close', 0)
      if (/ffprobe/.test(exe)) {
        p.stdout.end(JSON.stringify({ streams: [{ index: 0, codec_type: 'video', codec_name: 'h264', pix_fmt: 'yuv420p', height: 1080 }, { index: 1, codec_type: 'audio', codec_name: 'aac', channels: 2 }], format: { duration: '6000', bit_rate: '4000000' } }))
        return p.emit('close', 0)
      }
      writeFileSync(args.at(-1), `#EXTM3U\n${'#EXTINF:4.0,\ns00000.ts\n'.repeat(4)}`)
    })
    return p
  }
  await s.application.traiter('POST', 'qbittorrent/connexion', { utilisateur: 'admin', motDePasse: 'bon' })
  mkdirSync(dossier(), { recursive: true })
  // Radarr : un film ajouté entre dans sa liste ; une version prise arrive dans sa file et dans qBittorrent.
  s.d.surFilm = (m, c, corps) => {
    if (m === 'POST' && c === 'movie') return void s.d.films.push({ ...corps, id: 99, title: 'Nosferatu le vampire', hasFile: false, monitored: true })
    const un = /^movie\/(\d+)$/.exec(c)
    if (m === 'PUT' && un) Object.assign(s.d.films.find((f) => f.id === +un[1]), { monitored: corps.monitored })
    if (m === 'DELETE' && un) s.d.films = s.d.films.filter((f) => f.id !== +un[1])
    if (m === 'DELETE' && /^queue\/\d+/.test(c)) s.d.file = s.d.file.filter((q) => q.id !== Number(c.split(/[/?]/)[1]))
    if (m === 'POST' && c === 'release') {
      const id = s.d.filmPris
      const hash = String(id).padStart(2, '0').repeat(20)
      telechargement(hash, `film${id}.mkv`)
      s.d.file.push({ id: 700 + id, movieId: id, downloadId: hash.toUpperCase(), title: corps.guid.replace(/^guid-/, ''), size: 4 * Mo, sizeleft: Mo, status: 'downloading' })
    }
  }
})
after(() => {
  s.application.ephemeres.fermer()
  s.fermer()
})

const dossier = () => join(s.config.media, 'downloads')
/** Un torrent qui arrive, son début déjà là. */
function telechargement(hash, nom, categorie = 'radarr') {
  writeFileSync(join(dossier(), nom), Buffer.alloc(2 * Mo, 1))
  s.d.torrents.push({ hash, name: nom, progress: 0.5, dlspeed: Mo, state: 'downloading', category: categorie, size: 2 * Mo, save_path: dossier(), taillePiece: Mo, num_seeds: 9, fichiers: [{ index: 0, name: nom, size: 2 * Mo, priority: 1 }], morceaux: [2, 0] })
}
const api = async (methode, chemin, corps) => {
  const r = await fetch(`${s.base}/api/${chemin}`, { method: methode, headers: { 'X-Seance': '1' }, body: corps && JSON.stringify(corps) })
  return { statut: r.status, corps: await r.json() }
}
async function lancer(chemin, corps = {}) {
  const r = await api('POST', chemin, corps)
  assert.equal(r.statut, 200, JSON.stringify(r.corps))
  for (let i = 0; i < 1000; i++) {
    const e = (await api('GET', `lecture/${r.corps.lecture}`)).corps
    if (e.segments || e.etat === 'erreur') return { id: r.corps.lecture, e }
    await new Promise((ok) => setTimeout(ok, 20))
  }
  throw new Error('trop long')
}
/** Ferme la lecture et laisse passer le retrait. */
async function fermer(id) {
  await api('DELETE', `lecture/${id}`)
  await new Promise((ok) => setTimeout(ok, 80))
  await s.application.ephemeres.passe()
}
const depuis = (n) => s.d.appels.slice(n).filter((a) => a.methode)
const retraits = (n) => depuis(n).filter((a) => a.methode === 'DELETE').map((a) => a.chemin)

test('éphémère : un film ajouté pour être regardé part entièrement à la fermeture du lecteur', async () => {
  s.d.filmPris = 99
  const n = s.d.appels.length
  const { id, e } = await lancer('versions/regarder', { tmdbId: 5, profil: 4, langue: 'vo' })
  assert.equal(e.etat, 'preparation', e.erreur)
  assert.equal(e.ephemere, true, 'le lecteur sait que le film partira')
  assert.equal(e.garde, false)
  await fermer(id)
  const r = retraits(n)
  assert.ok(r.includes('queue/799?removeFromClient=true&blocklist=false'), 'retiré de la file avec son torrent et ses données, sans liste noire')
  assert.ok(r.includes('movie/99?deleteFiles=true&addImportExclusion=false'), 'le film ajouté pour ça quitte la liste')
  assert.equal(s.d.films.some((f) => f.id === 99), false)
  assert.deepEqual(s.application.ephemeres.elements(), {})
})

test('éphémère : un film de la liste, pas voulu : sa version part, même déjà rangée, et il n’est plus suivi', async () => {
  s.d.filmPris = 3
  const n = s.d.appels.length
  const { id, e } = await lancer('films/3/regarder')
  assert.equal(e.ephemere, true)
  assert.equal(s.d.films.find((f) => f.id === 3).monitored, true, 'suivi le temps de la lecture')
  // Radarr a fini et rangé le fichier pendant la lecture : il n'est plus dans sa file.
  s.d.file = s.d.file.filter((q) => q.movieId !== 3)
  Object.assign(s.d.films.find((f) => f.id === 3), { hasFile: true, movieFile: { id: 333, path: join(s.config.films, 'Voyage.mkv'), relativePath: 'Voyage.mkv' } })
  await fermer(id)
  const r = retraits(n)
  assert.ok(r.includes('moviefile/333'), 'le fichier rangé part')
  assert.ok(!r.some((c) => c.startsWith('movie/3?')), 'le film était déjà dans la liste : il y reste')
  assert.ok(s.d.appels.slice(n).some((a) => a.chemin === 'torrents/delete' && a.corps.hashes === '03'.repeat(20)), 'le torrent resté dans qBittorrent aussi')
  assert.equal(s.d.films.find((f) => f.id === 3).monitored, false, 'plus suivi : Radarr ne le reprendra pas')
  Object.assign(s.d.films.find((f) => f.id === 3), { hasFile: false, movieFile: undefined })
})

test('éphémère : « Garder » le laisse dans la bibliothèque', async () => {
  s.d.filmPris = 5
  const n = s.d.appels.length
  const { id } = await lancer('films/5/regarder')
  assert.equal((await api('POST', `lecture/${id}/garder`)).statut, 200)
  const e = (await api('GET', `lecture/${id}`)).corps
  assert.equal(e.garde, true)
  assert.equal(e.ephemere, false)
  await fermer(id)
  assert.deepEqual(retraits(n), [])
  assert.equal(s.d.films.find((f) => f.id === 5).monitored, true)
  assert.equal((await api('POST', `lecture/${id}/garder`)).statut, 404, 'une lecture finie ne se garde plus')
})

test('éphémère : un téléchargement déjà en route, ou un film déjà là, n’est jamais retiré', async () => {
  // Metropolis est déjà dans la file (lancé par quelqu'un) ; Night of the Living Dead est déjà rangé.
  writeFileSync(join(dossier(), 'Metropolis.mkv'), Buffer.alloc(2 * Mo, 1))
  Object.assign(s.d.torrents[0], { save_path: dossier(), num_seeds: 3, taillePiece: Mo, fichiers: [{ index: 0, name: 'Metropolis.mkv', size: 2 * Mo }], morceaux: [2, 0] })
  const chemin = join(s.config.films, 'Night', 'Night.mkv')
  mkdirSync(join(chemin, '..'), { recursive: true })
  writeFileSync(chemin, 'film')
  s.d.films[0].movieFile.path = chemin
  const n = s.d.appels.length
  for (const film of [4, 1]) {
    const { id, e } = await lancer(`films/${film}/regarder`)
    assert.equal(e.etat, 'preparation', e.erreur)
    assert.equal(e.ephemere, false)
    await fermer(id)
  }
  assert.deepEqual(retraits(n), [])
  assert.ok(!s.d.appels.slice(n).some((a) => a.chemin.startsWith('movie/') || a.chemin === 'torrents/delete'))
})

// ---------- les épisodes ----------
const Hep = (n) => String(n).repeat(40).slice(0, 40)
function serieSeverance() {
  const suivis = new Set()
  s.d.series = s.d.series.filter((x) => x.id !== 77)
  s.d.surSerie = (corps) => s.d.series.push({ ...corps, id: 77 })
  s.d.surSuivi = ({ episodeIds, monitored }) => episodeIds.forEach((i) => (monitored ? suivis.add(i) : suivis.delete(i)))
  s.d.episodesSerie = (id) => (id === 77 ? [1, 2].flatMap((sn) => [1, 2, 3].map((n) => ({ id: sn * 100 + n, seasonNumber: sn, episodeNumber: n, title: `Épisode ${n}`, airDateUtc: '2020-01-01T00:00:00Z', hasFile: false, monitored: suivis.has(sn * 100 + n) }))) : [])
  s.d.releasesSonarr = (url) => {
    const e = Number(url.searchParams.get('episodeId'))
    return e ? [{ guid: `g-${e}`, indexerId: 3, title: `Severance.S01E0${e % 100}.1080p.WEB.x264`, size: 1.1 * Go, seasonNumber: 1, episodeNumbers: [e % 100], fullSeason: false, protocol: 'torrent', seeders: 30, rejected: false }] : []
  }
  s.d.surPriseSerie = (corps) => {
    const e = Number(corps.guid.slice(2))
    telechargement(Hep(e % 10), `Severance.S01E0${e % 100}.mkv`, 'sonarr')
    s.d.fileSeries.push({ id: 800 + e, seriesId: 77, episodeId: e, downloadId: Hep(e % 10).toUpperCase(), title: `Severance.S01E0${e % 100}.1080p.WEB.x264`, size: Go, sizeleft: Go, status: 'downloading', episode: { seasonNumber: 1, episodeNumber: e % 100 } })
    return {}
  }
  return suivis
}

test('éphémère : une série ajoutée pour un épisode, et l’épisode suivant préparé mais pas regardé : tout part', async () => {
  const suivis = serieSeverance()
  const n = s.d.appels.length
  const { id, e } = await lancer('versions/regarder-serie', { tvdbId: 371980, profil: 4, langue: 'vo', episodes: [{ saison: 1, numero: 1 }] })
  assert.equal(e.etat, 'preparation', e.erreur)
  assert.equal(e.ephemere, true)
  assert.equal(e.suivant.id, 102)
  assert.deepEqual((await api('POST', 'series/77/episodes/102/precharger')).corps, { etat: 'envoye' })
  assert.deepEqual([...suivis].sort(), [101, 102])
  await fermer(id)
  const r = retraits(n)
  assert.ok(r.includes('queue/901?removeFromClient=true&blocklist=false'), 'l’épisode regardé')
  assert.ok(r.includes('queue/902?removeFromClient=true&blocklist=false'), 'l’épisode suivant préparé, jamais regardé')
  assert.deepEqual([...suivis], [], 'plus rien n’est suivi')
  assert.ok(r.includes('series/77?deleteFiles=false&addImportListExclusion=false'), 'la série ajoutée pour ça quitte la liste')
  assert.deepEqual(s.application.ephemeres.elements(), {})
})

test('éphémère : « Garder » puis l’épisode suivant préparé est regardé : il reste aussi', async () => {
  serieSeverance()
  const n = s.d.appels.length
  const premier = await lancer('versions/regarder-serie', { tvdbId: 371980, profil: 4, langue: 'vo', episodes: [{ saison: 1, numero: 1 }] })
  assert.deepEqual((await api('POST', 'series/77/episodes/102/precharger')).corps, { etat: 'envoye' })
  await api('POST', `lecture/${premier.id}/garder`)
  // Le suivant se lance depuis le lecteur : il reprend la version préparée, sans en prendre une autre. Le délai avant
  // retrait laisse à la nouvelle lecture le temps de la reprendre.
  s.config.graceEphemere = 5000
  const suivant = await lancer('series/77/episodes/102/regarder')
  s.config.graceEphemere = 0
  assert.equal(suivant.e.etat, 'preparation', suivant.e.erreur)
  assert.equal(suivant.e.garde, true)
  await fermer(premier.id)
  await fermer(suivant.id)
  assert.deepEqual(retraits(n), [])
  assert.equal(depuis(n).filter((a) => a.chemin === 'release').length, 2)
  assert.deepEqual(s.application.ephemeres.elements(), {})
})

test('éphémère : après un redémarrage, les restes notés partent après un délai ; rien d’autre', async () => {
  const d = mkdtempSync(join(tmpdir(), 'seance-ephemere-'))
  const noteAvant = { 'f:12': { type: 'film', titre: 12, compte: null, lecture: 'ancienne', versions: ['Film.2020.1080p'], hashes: ['ab'.repeat(20)], suivi: true, ajoute: true, precharge: false, apres: null } }
  writeFileSync(join(d, 'ephemeres.json'), JSON.stringify({ elements: noteAvant }))
  const retires = []
  const e = creerEphemeres({ dossier: d, retirer: async (x) => (retires.push(x), true), demarrage: 60, intervalle: 10_000 })
  try {
    await e.passe()
    assert.deepEqual(retires, [], 'pas tout de suite : le temps que tout redémarre')
    await new Promise((ok) => setTimeout(ok, 80))
    await e.passe()
    assert.equal(retires.length, 1)
    assert.equal(retires[0].cle, 'f:12')
    assert.deepEqual(retires[0].hashes, ['ab'.repeat(20)])
    assert.deepEqual(JSON.parse(readFileSync(join(d, 'ephemeres.json'), 'utf8')).elements, {})
    // Une lecture neuve qui le reprend avant le délai l'empêche de partir.
    e.noter('l1', { cle: 'f:13', type: 'film', titre: 13, versions: ['Autre'], suivi: true })
    e.finir('l1')
    e.adopter('l2', { cle: 'f:13' })
    await new Promise((ok) => setTimeout(ok, 30))
    await e.passe()
    assert.equal(retires.length, 1)
    assert.equal(e.etat('l2').ephemere, true)
    // Deux lectures (deux comptes) sur le même film : il ne part qu'une fois les deux finies.
    const vite = creerEphemeres({ retirer: async (x) => (retires.push(x), true), grace: () => 0, intervalle: 10_000 })
    vite.noter('a', { cle: 'f:14', type: 'film', titre: 14, versions: ['Film14'], suivi: true })
    assert.equal(vite.adopter('b', { hash: '', cle: 'f:14' }), 'adopte')
    vite.finir('a')
    await vite.passe()
    assert.equal(retires.length, 1, 'l’autre lecture regarde encore')
    vite.finir('b')
    await vite.passe()
    assert.equal(retires.at(-1).cle, 'f:14')
    vite.fermer()
  } finally {
    e.fermer()
  }
})
