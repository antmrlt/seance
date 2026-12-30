// « Regarder maintenant » de bout en bout, sur les faux Radarr et qBittorrent, avec un faux ffmpeg.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { after, before, test } from 'node:test'
import { demarrer } from './faux.js'

const Mo = 1024 ** 2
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
const attendre = async (condition) => {
  for (let i = 0; i < 300; i++) {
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
  assert.deepEqual(e.torrent, { vitesse: 5.4 * Mo, pairs: 14, progression: 0.42, bloque: false })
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
