// « Regarder maintenant » : le choix de la version, ce qui est déjà téléchargé, le relais et la vie d'une lecture (ffmpeg simulé).
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { test } from 'node:test'
import { verifierDroit } from '../serveur/droits.js'
import { argumentsFfmpeg, choisirAudio, choisirVersion, creerLectures, creerRelais, DEBUT_BLOQUE, lireListe, octetsPrets, plagePieces, pretALire, resumer, sourceFichier, sourceTorrent } from '../serveur/lecture.js'

const Go = 1024 ** 3
const Mo = 1024 ** 2
const v = (title, seeders, size = 8 * Go, plus) => ({ guid: title, indexerId: 1, title, size, seeders, protocol: 'torrent', rejected: false, ...plus })
const attendre = async (condition, ms = 3000) => {
  const fin = Date.now() + ms
  while (!(await condition())) {
    if (Date.now() > fin) throw new Error('trop long')
    await new Promise((ok) => setTimeout(ok, 10))
  }
}

test('lecture : la version la mieux partagée en 1080p H.264, ni 4K ni HEVC ni débit démesuré', () => {
  const liste = [
    v('Film.2020.2160p.UHD.BluRay.x265.HDR', 80, 30 * Go),
    v('Film.2020.1080p.WEB.H265', 60, 3 * Go),
    v('Film.2020.1080p.BluRay.x264', 1, 10 * Go),
    v('Film.2020.1080p.WEB-DL.x264', 45, 6 * Go),
    v('Film.2020.720p.WEB.x264', 40, 2 * Go),
    v('Film.2020.1080p.BluRay.REMUX.AVC', 90, 35 * Go),
    v('Film.2020.1080p.HDCAM.x264', 200, 2 * Go),
    v('Film.2020.1080p.KORSUB.x264', 300, 4 * Go),
    v('Film.2020.1080p.Refusee.x264', 300, 4 * Go, { rejected: true })
  ]
  assert.equal(choisirVersion(liste, 120).title, 'Film.2020.1080p.WEB-DL.x264')
  // Peu de sources en 1080p : le 720p bien partagé passe devant.
  assert.equal(choisirVersion([v('Film.1080p.x264', 3, 6 * Go), v('Film.720p.x264', 40, 2 * Go)], 120).title, 'Film.720p.x264')
  // Rien d'autre que du HEVC : on le prend quand même (il sera converti).
  assert.equal(choisirVersion([v('Film.1080p.x265', 20, 2 * Go)], 120).title, 'Film.1080p.x265')
  assert.equal(choisirVersion([v('Film.1080p.x264', 1), v('Film.720p', 0)]), null)
  assert.equal(choisirVersion([v('Film.1080p.x264', 50, 4 * Go, { protocol: 'usenet' })]), null)
})

test('lecture : seuls les octets dont les morceaux sont là se lisent', () => {
  // Fichier de 10 Mo qui commence à 1,5 Mo dans un torrent à morceaux de 1 Mo.
  const info = { decalage: 1.5 * Mo, taille: 10 * Mo, taillePiece: Mo }
  assert.deepEqual(plagePieces(0, Mo - 1, info), [1, 2])
  const etats = Array(12).fill(0)
  assert.equal(octetsPrets(etats, info, 0), 0)
  etats[1] = 2
  // Le morceau 1 couvre les octets 1-2 Mo du torrent : un demi-mégaoctet du fichier.
  assert.equal(octetsPrets(etats, info, 0), 0.5 * Mo)
  etats[2] = 2
  etats[3] = 1
  assert.equal(octetsPrets(etats, info, 0), 1.5 * Mo)
  assert.equal(octetsPrets(etats, info, Mo), 0.5 * Mo)
  assert.equal(octetsPrets(etats, info, 2 * Mo), 0, 'un morceau en cours ne compte pas')
  etats.fill(2)
  assert.equal(octetsPrets(etats, info, 0), 10 * Mo, 'jamais au-delà du fichier')
  assert.equal(octetsPrets(etats, info, 10 * Mo), 0)
})

test('lecture : on lance quand l’avance suffit jusqu’à la fin', () => {
  const film = { duree: 6000, debit: 1_000_000 }
  assert.equal(pretALire({ ...film, preparees: 8, avance: 1e12 }).pret, false, 'quelques segments d’abord')
  assert.equal(pretALire({ ...film, preparees: 20, vitesse: 2_000_000, avance: 25_000_000 }).pret, true, 'plus rapide que la lecture')
  const lent = pretALire({ ...film, preparees: 20, vitesse: 500_000, avance: 100_000_000 })
  // Il manque 6000 × 0,5 Mo × 1,1 = 3,3 Go ; il y en a 0,1 : (3,3 − 0,1) / 0,5 = 6400 s.
  assert.equal(lent.pret, false)
  assert.ok(Math.abs(lent.attente - 6400) <= 1, String(lent.attente))
  assert.equal(pretALire({ ...film, preparees: 20, vitesse: 500_000, avance: 3_310_000_000 }).pret, true)
  assert.equal(pretALire({ ...film, preparees: 20, complet: true }).pret, true)
  assert.equal(pretALire({ ...film, preparees: 2, termine: true }).pret, true, 'une vidéo courte déjà finie')
})

const sonde = (video, audio = [{ index: 1, codec_type: 'audio', codec_name: 'aac', channels: 2 }], plus = []) => ({ streams: [{ index: 0, codec_type: 'video', ...video }, ...audio, ...plus], format: { duration: '6000', size: '6000000000', bit_rate: '8000000' } })

test('lecture : H.264 et AAC recopiés, le reste converti en 1080p au plus (720p pour un téléphone)', () => {
  const h264 = resumer(sonde({ codec_name: 'h264', pix_fmt: 'yuv420p', height: 1080 }))
  assert.equal(h264.debit, 1_000_000)
  const copie = argumentsFfmpeg(h264, { entree: 'http://relais/x', dossier: 'd', hauteur: 720 })
  assert.equal(copie.conversion, false)
  assert.deepEqual(copie.args.slice(copie.args.indexOf('-c:v'), copie.args.indexOf('-c:v') + 2), ['-c:v', 'copy'])
  assert.ok(copie.args.includes('-c:a') && copie.args[copie.args.indexOf('-c:a') + 1] === 'copy')
  assert.ok(copie.args.includes('event') && copie.args.at(-1).endsWith('index.m3u8'))

  const hevc = resumer(sonde({ codec_name: 'hevc', pix_fmt: 'yuv420p10le', height: 2160 }, [{ index: 1, codec_type: 'audio', codec_name: 'eac3', channels: 6, tags: { language: 'eng' }, disposition: { default: 1 } }, { index: 2, codec_type: 'audio', codec_name: 'ac3', channels: 6, tags: { language: 'fre' } }], [{ index: 3, codec_type: 'subtitle', codec_name: 'subrip', tags: { language: 'fre' } }, { index: 4, codec_type: 'subtitle', codec_name: 'hdmv_pgs_subtitle' }]))
  const conv = argumentsFfmpeg(hevc, { entree: 'f.mkv', dossier: 'd', hauteur: 720, langue: 'fr', debut: 600 })
  assert.equal(conv.conversion, true)
  assert.ok(conv.args.includes('libx264') && conv.args.includes("scale=-2:'min(720,ih)':flags=bilinear"))
  assert.deepEqual(conv.args.slice(conv.args.indexOf('-ss'), conv.args.indexOf('-ss') + 2), ['-ss', '600'])
  assert.ok(conv.args.includes('0:2'), 'la piste française')
  assert.ok(conv.args.includes('aac') && conv.args.includes('-ac'))
  assert.ok(argumentsFfmpeg(hevc, { entree: 'f', dossier: 'd', hauteur: 4000 }).args.includes("scale=-2:'min(1080,ih)':flags=bilinear"), 'jamais plus de 1080p')
  assert.equal(choisirAudio(hevc.pistes, '').index, 1, 'sinon la piste par défaut')
  assert.deepEqual(hevc.sousTitres, [{ index: 3, langue: 'fre', titre: '' }], 'seuls les sous-titres texte')
  assert.throws(() => resumer({ streams: [{ codec_type: 'audio' }] }), /pas de vidéo/)
  assert.deepEqual(lireListe('#EXTM3U\n#EXTINF:4.0,\ns00000.ts\n#EXTINF:3.5,\ns00001.ts\n'), { secondes: 7.5, segments: 2, termine: false })
  assert.equal(lireListe('#EXTINF:4,\n#EXT-X-ENDLIST').termine, true)
})

test('lecture : le relais attend les morceaux absents au lieu de donner des zéros', async () => {
  const d = mkdtempSync(join(tmpdir(), 'seance-relais-'))
  const chemin = join(d, 'film.mkv')
  const contenu = Buffer.from(Array.from({ length: 3 * Mo }, (_, i) => i % 251))
  writeFileSync(chemin, contenu)
  let disponible = Mo
  const source = { chemin, taille: contenu.length, complet: false, prets: async (depuis) => Math.max(0, disponible - depuis) }
  const relais = creerRelais({ attente: 20 })
  try {
    const { url, retirer } = await relais.ajouter(source)
    const debut = await fetch(url, { headers: { Range: 'bytes=0-99' } })
    assert.equal(debut.status, 206)
    assert.equal(debut.headers.get('content-range'), `bytes 0-99/${3 * Mo}`)
    assert.deepEqual(Buffer.from(await debut.arrayBuffer()), contenu.subarray(0, 100))
    // La fin n'est pas encore là : la réponse attend, puis arrive entière.
    let recu = null
    const fin = fetch(url, { headers: { Range: `bytes=${2 * Mo}-` } }).then(async (r) => (recu = Buffer.from(await r.arrayBuffer())))
    await new Promise((ok) => setTimeout(ok, 150))
    assert.equal(recu, null)
    disponible = 3 * Mo
    await fin
    assert.deepEqual(recu, contenu.subarray(2 * Mo))
    assert.equal((await fetch(url, { headers: { Range: `bytes=${4 * Mo}-` } })).status, 416)
    retirer()
    assert.equal((await fetch(url)).status, 404)
  } finally {
    relais.fermer()
  }
})

test('lecture : un torrent dit ses morceaux, puis n’est plus interrogé une fois fini', async () => {
  let appels = 0
  let fini = false
  const qb = {
    morceaux: async () => (appels++, fini ? [2, 2, 2] : [2, 0, 0]),
    torrent: async () => ({ progress: fini ? 1 : 0.3, dlspeed: 4 * Mo, num_seeds: 12, state: 'downloading' })
  }
  const s = sourceTorrent({ qb, hash: 'a'.repeat(40), chemin: join(tmpdir(), 'absent.mkv'), info: { decalage: 0, taille: 3 * Mo, taillePiece: Mo } })
  assert.equal(await s.prets(0), Mo)
  assert.deepEqual(await s.infos(), { vitesse: 4 * Mo, pairs: 12, progression: 0.3, bloque: false, attendu: null })
  assert.equal(s.complet, false)
  fini = true
  await new Promise((ok) => setTimeout(ok, 1050))
  assert.equal(await s.prets(Mo), 2 * Mo)
  assert.equal(s.complet, true)
  const avant = appels
  await new Promise((ok) => setTimeout(ok, 1050))
  await s.prets(0)
  assert.equal(appels, avant)
})

const attendreQue = async (condition, ms = 3000) => {
  for (const fin = Date.now() + ms; Date.now() < fin; await new Promise((ok) => setTimeout(ok, 5))) if (await condition()) return
  throw new Error('trop long')
}

test('lecture : le début manque alors que le reste arrive : qBittorrent est relancé, puis le début vient', async () => {
  // Comme sur le serveur : « 00000000220222… », des centaines de morceaux arrivent, jamais les huit premiers.
  let etats = [0, 0, 0, 0, 0, 0, 0, 0, 2, 2, 0, 2, 2, 2]
  const relances = []
  const qb = {
    morceaux: async () => etats,
    torrent: async () => ({ progress: 0.75, dlspeed: 19 * Mo, num_seeds: 40, state: 'downloading' }),
    relancer: async (hash, index) => {
      relances.push([hash, index])
      etats = etats.map((e, i) => (i === 13 ? 2 : e))
    }
  }
  const s = sourceTorrent({ qb, hash: 'b'.repeat(40), chemin: join(tmpdir(), 'absent.mkv'), info: { decalage: 0, taille: 14 * Mo, taillePiece: Mo }, index: 1, relance: { delai: 40, max: 3, fenetre: 8 * Mo }, frequence: 0 })
  assert.equal(await s.prets(0), 0)
  await s.manque(0)
  assert.deepEqual(relances, [], 'pas tout de suite')
  await attendreQue(async () => (await s.manque(0), relances.length === 1))
  assert.deepEqual(relances[0], ['b'.repeat(40), 1])
  const infos = await s.infos()
  assert.deepEqual(infos.attendu, { debut: true, presents: 0, total: 8, relances: 1 }, 'le lecteur peut dire où en est le début')
  // Après la relance, le début arrive : la lecture repart, plus rien n'est attendu.
  etats = etats.map(() => 2).fill(0, 13)
  await s.manque(0)
  assert.ok((await s.prets(0)) > 0)
  assert.equal((await s.infos()).attendu, null)
  assert.equal(s.erreur, '')
})

test('lecture : le début ne vient jamais malgré les relances : erreur au lieu d’attendre sans fin ; sans sources, pas de relance', async () => {
  let n = 0
  const relances = []
  const qb = {
    // Un morceau de plus à chaque lecture, jamais le premier.
    morceaux: async () => {
      const k = ++n
      return [0, ...Array.from({ length: 300 }, (_, i) => (i < k ? 2 : 0))]
    },
    torrent: async () => ({ progress: 0.5, dlspeed: 0, num_seeds: 3, state: 'downloading' }),
    relancer: async () => relances.push(Date.now())
  }
  const s = sourceTorrent({ qb, hash: 'c'.repeat(40), chemin: join(tmpdir(), 'absent.mkv'), info: { decalage: 0, taille: 301 * Mo, taillePiece: Mo }, relance: { delai: 20, max: 2 }, frequence: 0 })
  await attendreQue(async () => (await s.manque(0), s.erreur))
  assert.equal(s.erreur, DEBUT_BLOQUE)
  assert.equal(relances.length, 2)
  assert.ok(relances[1] - relances[0] >= 25, 'de plus en plus espacé')

  // Rien n'arrive nulle part : ce n'est pas qBittorrent qui se trompe, c'est qu'il n'a personne. On ne le relance pas.
  const muet = { morceaux: async () => [0, 0, 2], torrent: async () => ({ progress: 0.3, dlspeed: 0, num_seeds: 0, state: 'stalledDL' }), relancer: async () => relances.push(0) }
  const t = sourceTorrent({ qb: muet, hash: 'd'.repeat(40), chemin: join(tmpdir(), 'absent.mkv'), info: { decalage: 0, taille: 3 * Mo, taillePiece: Mo }, relance: { delai: 10, max: 1 }, frequence: 0 })
  for (let i = 0; i < 10; i++) {
    await t.manque(0)
    await new Promise((ok) => setTimeout(ok, 10))
  }
  assert.equal(relances.length, 2)
  assert.equal(t.erreur, '')
})

/** Un faux ffmpeg/ffprobe : ffprobe répond la sonde donnée, ffmpeg écrit une liste HLS et tourne jusqu'à ce qu'on l'arrête. */
function fauxProgrammes(sondes) {
  const lances = []
  const spawn = (exe, args) => {
    const p = new EventEmitter()
    p.stdout = new PassThrough()
    p.stderr = new PassThrough()
    p.tue = false
    p.kill = () => {
      p.tue = true
      setImmediate(() => p.emit('close', null))
    }
    lances.push({ exe, args, p })
    setImmediate(() => {
      if (args[0] === '-version') return p.emit('close', 0)
      if (exe === 'ffprobe') {
        p.stdout.end(JSON.stringify(sondes.shift()))
        return p.emit('close', 0)
      }
      writeFileSync(args.at(-1), '#EXTM3U\n#EXT-X-PLAYLIST-TYPE:EVENT\n#EXTINF:4.0,\ns00000.ts\n#EXTINF:4.0,\ns00001.ts\n#EXTINF:4.0,\ns00002.ts\n#EXTINF:4.0,\ns00003.ts\n')
      writeFileSync(join(args.at(-1), '..', 's00000.ts'), 'segment')
    })
    return p
  }
  return { spawn, lances, ffmpegs: () => lances.filter((l) => l.exe === 'ffmpeg' && l.args[0] !== '-version') }
}

test('lecture : une par compte, une conversion à la fois, tout est effacé en partant', async () => {
  const d = mkdtempSync(join(tmpdir(), 'seance-lectures-'))
  const video = join(d, 'film.mkv')
  writeFileSync(video, 'x'.repeat(1000))
  const h264 = sonde({ codec_name: 'h264', pix_fmt: 'yuv420p', height: 1080 })
  const hevc = sonde({ codec_name: 'hevc', pix_fmt: 'yuv420p10le', height: 2160 })
  const f = fauxProgrammes([h264, hevc, hevc, h264])
  const lectures = creerLectures({ dossier: join(d, 'lectures'), outils: () => ({ ffmpeg: 'ffmpeg', ffprobe: 'ffprobe' }), spawn: f.spawn, max: 3, conversions: 1, inactivite: 60_000 })
  const fichier = async () => sourceFichier(video, 1000)
  try {
    const a = await lectures.ouvrir('u1', fichier, { titre: 'Film', hauteur: 1080 })
    await attendre(async () => (await lectures.etat(a, 'u1')).segments === 4)
    const e = await lectures.etat(a, 'u1')
    assert.equal(e.etat, 'preparation')
    assert.equal(e.pret, true, 'fichier entier : prêt dès les premiers segments')
    assert.equal(e.conversion, false)
    assert.equal(e.preparees, 16)
    const { chemin, type } = await lectures.fichier(a, 's00000.ts', 'u1')
    assert.equal(readFileSync(chemin, 'utf8'), 'segment')
    assert.equal(type, 'video/mp2t')
    await assert.rejects(lectures.fichier(a, 's00000.ts', 'u2'), /Introuvable/, 'pas la lecture d’un autre')
    await assert.rejects(lectures.fichier(a, '../film.mkv', 'u1'), /Introuvable/)
    await assert.rejects(lectures.etat(a, 'u2'), /terminée/)

    // Le même compte relance : la première s'arrête et son dossier disparaît.
    const b = await lectures.ouvrir('u1', fichier, { hauteur: 720 })
    assert.ok(f.ffmpegs()[0].p.tue)
    await attendre(() => !existsSync(join(d, 'lectures', a)))
    await attendre(async () => (await lectures.etat(b, 'u1')).conversion)
    assert.ok(f.ffmpegs()[1].args.includes("scale=-2:'min(720,ih)':flags=bilinear"))

    // Une deuxième conversion en même temps : refusée, la lecture le dit.
    const c = await lectures.ouvrir('u2', fichier)
    await attendre(async () => (await lectures.etat(c, 'u2')).etat === 'erreur')
    assert.match((await lectures.etat(c, 'u2')).erreur, /convertit déjà/)
    lectures.fermer(c, 'u2')
    assert.deepEqual(lectures.compter(), { lectures: 1, conversions: 1 })

    // Trois au plus.
    const x = await lectures.ouvrir('u3', fichier)
    await lectures.ouvrir('u4', async () => new Promise(() => {}))
    await assert.rejects(lectures.ouvrir('u5', fichier), /Trop de lectures/)
    await attendre(async () => (await lectures.etat(x, 'u3')).segments > 0)

    // Sans nouvelles du lecteur, la lecture s'arrête d'elle-même.
    const lente = creerLectures({ dossier: join(d, 'autres'), outils: () => ({ ffmpeg: 'ffmpeg', ffprobe: 'ffprobe' }), spawn: fauxProgrammes([h264]).spawn, inactivite: 50 })
    const y = await lente.ouvrir('u1', fichier)
    await new Promise((ok) => setTimeout(ok, 80))
    lente.balayer()
    await assert.rejects(lente.etat(y, 'u1'), /terminée/)
    lente.toutFermer()
  } finally {
    lectures.toutFermer()
  }
  assert.ok(f.ffmpegs().every((l) => l.p.tue))
})

test('lecture : sans ffmpeg, rien ne se lance', async () => {
  const lectures = creerLectures({ dossier: join(tmpdir(), 'seance-sans'), outils: () => null })
  assert.equal(await lectures.disponible(), false)
  await assert.rejects(lectures.ouvrir('u1', async () => null), /ffmpeg est introuvable/)
  const casse = creerLectures({
    dossier: join(tmpdir(), 'seance-sans'),
    outils: () => ({ ffmpeg: 'absent', ffprobe: 'absent' }),
    spawn: () => {
      const p = new EventEmitter()
      setImmediate(() => p.emit('error', new Error('ENOENT')))
      return p
    }
  })
  assert.equal(await casse.disponible(), false)
  lectures.toutFermer()
  casse.toutFermer()
})

test('lecture : chaque compte peut regarder ; lancer un téléchargement reste à qui gère le film', async () => {
  const u = { id: 'x', admin: false, droit: 'serveur' }
  const outils = { gerable: () => false, titreDe: async () => 0 }
  for (const [m, r] of [['POST', 'films/3/regarder'], ['POST', 'versions/regarder'], ['GET', `lecture/${'a'.repeat(32)}`], ['DELETE', `lecture/${'a'.repeat(32)}`]]) await verifierDroit(u, m, r, null, outils)
  await assert.rejects(verifierDroit(u, 'POST', 'films/3/chercher', null, outils), /administrateur/)
})
