// La fenêtre « Audio et sous-titres » d'un film : lire les pistes, chercher, choisir, réécrire.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { promisify } from 'node:util'
import { film } from '../serveur/modele.js'
import { texteDe } from '../serveur/notifications.js'
import { demarrer } from './faux.js'

const jusqua = async (vrai) => {
  for (let i = 0; i < 200; i++) {
    const r = await vrai()
    if (r) return r
    await new Promise((ok) => setTimeout(ok, 50))
  }
  throw new Error('jamais arrivé')
}

test('pistes : lecture, recherche, ajout et refus des doublons', async (t) => {
  const s = await demarrer()
  t.after(s.fermer)
  mkdirSync(s.config.outils, { recursive: true })
  copyFileSync(new URL('./faux-soustitres.cjs', import.meta.url), join(s.config.outils, 'sous-titres.js'))
  const m = s.d.films.find((x) => x.movieFile)
  m.movieFile.path = join(s.config.films, 'Un film.mkv')
  const api = async (methode, chemin, corps) => {
    const r = await fetch(`${s.base}/api/${chemin}`, { method: methode, headers: { 'X-Seance': '1', 'Content-Type': 'application/json' }, body: corps && JSON.stringify(corps) })
    return { statut: r.status, corps: await r.json().catch(() => null) }
  }
  const { corps: lu } = await api('GET', `films/${m.id}/pistes`)
  assert.equal(lu.pistes.length, 6)
  assert.ok(lu.langues.includes('fre') && lu.langues.length > 20)
  const pistes = lu.pistes.map(({ index, defaut }) => ({ index, garder: true, defaut }))
  const mettre = (plus) => api('PUT', `films/${m.id}/pistes`, { taille: lu.taille, pistes, ajouts: [], ...plus })
  const contenu = Buffer.from('1\n00:00:01,000 --> 00:00:02,000\nBonjour\n').toString('base64')

  assert.match((await mettre()).corps.erreur, /Rien à changer/)
  assert.equal((await mettre({ taille: 1, ajouts: [{ langue: 'spa', contenu }] })).statut, 409)
  assert.match((await mettre({ ajouts: [{ langue: 'fre', contenu }] })).corps.erreur, /déjà des sous-titres/)
  assert.match((await mettre({ ajouts: [{ langue: 'spa', contenu }, { langue: 'spa', contenu }] })).corps.erreur, /déjà des sous-titres/)
  assert.match((await mettre({ pistes: pistes.map((p) => ({ ...p, garder: p.index > 3 })) })).corps.erreur, /au moins une piste audio/)
  assert.match((await mettre({ pistes: pistes.map((p) => ({ ...p, defaut: true })) })).corps.erreur, /Une seule piste/)
  assert.match((await mettre({ ajouts: [{ langue: 'spa', resultat: '../../secret' }] })).corps.erreur, /plus disponible/)
  assert.equal((await mettre({ pistes: [] })).statut, 400)
  assert.equal((await api('POST', `films/${m.id}/sous-titres/chercher`, { langue: '--appliquer' })).statut, 400)

  assert.equal((await api('POST', `films/${m.id}/sous-titres/chercher`, { langue: 'spa' })).corps.etat, 'encours')
  const r = await jusqua(async () => {
    const { corps } = await api('GET', `films/${m.id}/sous-titres/recherche`)
    return corps.etat !== 'encours' && corps
  })
  assert.equal(r.etat, 'fini')
  assert.equal(r.resultats[0].fichier, undefined, 'le chemin reste sur le serveur')

  // Des sous-titres anglais forcés ne comptent pas comme des sous-titres anglais ; le français d'origine est remplacé.
  const demande = { pistes: pistes.map((p) => ({ index: p.index, garder: ![3, 5].includes(p.index), defaut: p.index === 2 })), ajouts: [{ langue: 'spa', defaut: true, resultat: r.resultats[0].id }, { langue: 'eng', contenu }, { langue: 'fre', contenu }] }
  assert.equal((await mettre(demande)).statut, 200)
  const etat = await jusqua(() => { try { return JSON.parse(readFileSync(join(s.config.outils, 'pistes.json'), 'utf8')) } catch { return null } })
  assert.deepEqual(etat.demande.pistes.filter((p) => !p.garder).map((p) => p.index), [3, 5])
  assert.deepEqual(etat.demande.pistes.filter((p) => p.defaut).map((p) => p.index), [2])
  assert.deepEqual(etat.demande.ajouts.map((a) => [a.langue, a.defaut, a.decalage ?? null, a.synchroniser ?? false]), [['spa', true, 1.5, false], ['eng', false, null, true], ['fre', false, null, true]])
  assert.match(etat.demande.ajouts[1].texte, /Bonjour/)
  await jusqua(() => readdirSync(join(s.config.outils, 'demandes')).length === 0)
})

test('script : pistes lues, demande appliquée, le film gardé si quelque chose échoue', async (t) => {
  const d = mkdtempSync(join(tmpdir(), 'seance-pistes-'))
  t.after(() => rmSync(d, { recursive: true, force: true }))
  mkdirSync(join(d, 'srtmerger', 'cli'), { recursive: true })
  copyFileSync(new URL('../outils/sous-titres.js', import.meta.url), join(d, 'sous-titres.js'))
  writeFileSync(join(d, 'srtmerger', 'cli', 'index.js'), `
const fs = require('node:fs')
const s = (index, kind, language, plus) => ({ index, kind, language, codec: 'x', isDefault: false, isForced: false, ...plus })
module.exports = {
  setLocale() {}, normalizeLang: (l) => l, autoSubTitle: (l) => 'titre ' + l,
  probe: async (f) => ({ size: fs.statSync(f).size, streams: [s(0, 'video'), s(1, 'audio', 'eng', { isDefault: true, startTime: 0 }), s(2, 'audio', 'fre'), s(3, 'subtitle', 'eng', { title: 'English Forced' }), s(4, 'subtitle')] }),
  outputVideoStreams: (m) => m.streams.filter((x) => x.kind === 'video'),
  loadSubtitleFile: async (f) => ({ id: f }), getSubtitle: () => null,
  autoSync: async () => ({ confidence: 0.8, timing: { offset: 2, scale: 1 } }),
  merge: async (r) => { if (fs.existsSync(__dirname + '/panne')) throw new Error('disque plein'); fs.writeFileSync(__dirname + '/fait.json', JSON.stringify(r)) }
}`)
  const film_ = join(d, 'Film.mkv')
  writeFileSync(film_, 'video')
  const lancer = (...a) => promisify(execFile)(process.execPath, [join(d, 'sous-titres.js'), ...a], { env: { ...process.env, SEANCE_OUTILS: d } })
  const lu = JSON.parse((await lancer('--pistes', film_)).stdout)
  assert.equal(lu.taille, 5)
  assert.deepEqual(lu.pistes.map((p) => [p.index, p.type, p.langue, p.force]), [[1, 'audio', 'eng', false], [2, 'audio', 'fre', false], [3, 'sous-titre', 'eng', true], [4, 'sous-titre', '', false]])

  const demander = (plus) => {
    writeFileSync(join(d, 'a.srt'), 'x')
    writeFileSync(join(d, 'demande.json'), JSON.stringify({ taille: 5, pistes: [{ index: 1, garder: true, defaut: false }, { index: 2, garder: true, defaut: true }, { index: 3, garder: false, defaut: false }, { index: 4, garder: true, defaut: false }], ajouts: [{ langue: 'spa', defaut: true, fichier: join(d, 'a.srt'), jetable: true, synchroniser: true }], ...plus }))
    return lancer('--appliquer', film_, '0', 'radarr', join(d, 'demande.json'))
  }
  const suivi = () => readFileSync(join(d, 'sous-titres.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l).etat)
  await demander()
  const fait = JSON.parse(readFileSync(join(d, 'srtmerger', 'cli', 'fait.json'), 'utf8'))
  assert.deepEqual(fait.tracks.map((x) => x.streamIndex ?? x.language), [0, 1, 2, 4, 'spa'])
  assert.deepEqual(fait.tracks.filter((x) => x.isDefault).map((x) => x.streamIndex ?? x.language), [0, 2, 'spa'])
  assert.deepEqual(fait.tracks.at(-1).timing, { offset: 2, scale: 1 })
  assert.deepEqual(suivi(), ['debut', 'merged'])
  assert.ok(!existsSync(join(d, 'demande.json')) && !existsSync(join(d, 'a.srt')) && !existsSync(join(d, 'sous-titres.lock')))

  await demander({ taille: 6 })
  assert.equal(suivi().at(-1), 'error', 'un autre fichier a pris la place')
  writeFileSync(join(d, 'srtmerger', 'cli', 'panne'), '')
  await demander()
  assert.equal(suivi().at(-1), 'error')
  assert.equal(readFileSync(film_, 'utf8'), 'video')
})

test('script : un ajout réussi le reste, même si Radarr a fermé la connexion entre-temps ou ne répond plus', async (t) => {
  const d = mkdtempSync(join(tmpdir(), 'seance-lent-'))
  t.after(() => rmSync(d, { recursive: true, force: true }))
  mkdirSync(join(d, 'srtmerger', 'cli'), { recursive: true })
  copyFileSync(new URL('../outils/sous-titres.js', import.meta.url), join(d, 'sous-titres.js'))
  // Un ajout qui dure : le script est bloqué pendant que Radarr ferme la connexion.
  writeFileSync(join(d, 'srtmerger', 'cli', 'index.js'), `Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 900)
console.log(JSON.stringify({ status: 'merged', added: [{ language: 'fre', source: 'X', sync: 1, offset: 0 }], missing: [], output: process.argv[2] }))`)
  writeFileSync(join(d, 'config.xml'), '<ApiKey>cle</ApiKey>')
  const film = join(d, 'Film.mkv')
  writeFileSync(film, 'x')
  const recus = []
  let coupe = false
  const radarr = createServer((req, res) => {
    recus.push(`${req.method} ${req.url}`)
    if (coupe && req.method === 'POST') return req.socket.destroy()
    res.end('{}')
    if (req.method === 'GET') setTimeout(() => req.socket.destroy(), 250)
  })
  // Comme Radarr : la durée de vie de la connexion n'est pas annoncée.
  radarr.keepAliveTimeout = 0
  await new Promise((ok) => radarr.listen(0, '127.0.0.1', ok))
  t.after(() => radarr.close())
  const lancer = async () => {
    rmSync(join(d, 'sous-titres.jsonl'), { force: true })
    await promisify(execFile)(process.execPath, [join(d, 'sous-titres.js'), film, '7', 'radarr'], { env: { ...process.env, SEANCE_OUTILS: d, SEANCE_RADARR: `http://127.0.0.1:${radarr.address().port}`, SEANCE_CONFIG_RADARR: join(d, 'config.xml') } })
    return readFileSync(join(d, 'sous-titres.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l).etat)
  }
  assert.deepEqual(await lancer(), ['debut', 'merged'])
  assert.ok(recus.includes('POST /api/v3/command'), 'Radarr est prévenu')
  coupe = true
  assert.deepEqual(await lancer(), ['debut', 'merged'])
})

test('fiche et notification après un choix de pistes', () => {
  const m = { id: 1, title: 'x', hasFile: true, movieFile: { mediaInfo: { subtitles: 'fre/spa' } } }
  const langues = { sousTitres: ['fre', 'eng'], audio: [], originale: true, retirer: false }
  const f = film(m, new Set(), { 1: { etat: 'error', choix: true, date: new Date().toISOString() } }, langues)
  assert.equal(f.sousTitres.rate, true)
  assert.deepEqual([f.sousTitres.langues, f.sousTitres.autres], [['fre'], ['spa']])
  assert.match(texteDe({ etat: 'error', choix: true }), /resté comme avant/)
  assert.equal(texteDe({ etat: 'debut', choix: true }), '')
})
