import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { demarrer } from './faux.js'

const appel = async (base, methode, chemin, corps) => {
  const r = await fetch(`${base}/api/${chemin}`, { method: methode, headers: { 'X-Seance': '1' }, body: corps && JSON.stringify(corps) })
  return { statut: r.status, corps: await r.json() }
}

test('langues : réglage gardé, vérifié, et pris en compte dans l’état des films', async (t) => {
  const s = await demarrer()
  t.after(() => s.fermer())
  assert.deepEqual((await appel(s.base, 'GET', 'reglages/langues')).corps, { sousTitres: ['fre'], audio: [], originale: true, retirer: false })
  for (const mauvais of [{ sousTitres: [], audio: [] }, { sousTitres: ['xx'], audio: [] }, { sousTitres: ['fre'], audio: 'eng' }, {}])
    assert.equal((await appel(s.base, 'PUT', 'reglages/langues', mauvais)).statut, 400)
  const choix = { sousTitres: ['fre', 'eng'], audio: ['fre'], originale: true, retirer: true }
  assert.equal((await appel(s.base, 'PUT', 'reglages/langues', choix)).statut, 200)
  assert.deepEqual((await appel(s.base, 'GET', 'reglages/langues')).corps, choix)
  const film = (await appel(s.base, 'GET', 'etat')).corps.films.find((f) => f.id === 1)
  assert.deepEqual([film.sousTitres.etat, film.sousTitres.langues, film.sousTitres.manquantes, film.sousTitres.filtre], ['ok', ['fre'], ['eng'], true])
})

test('script des sous-titres : les réglages de Séance, pas ceux de l’application de bureau', async (t) => {
  const s = await demarrer()
  t.after(() => s.fermer())
  const dossier = join(s.config.media, 'script')
  mkdirSync(join(dossier, 'srtmerger', 'cli'), { recursive: true })
  copyFileSync(fileURLToPath(new URL('../outils/sous-titres.js', import.meta.url)), join(dossier, 'sous-titres.js'))
  writeFileSync(
    join(dossier, 'srtmerger', 'cli', 'index.js'),
    "require('node:fs').writeFileSync(__dirname + '/appel.json', JSON.stringify({ args: process.argv.slice(3, -2), appdata: process.env.APPDATA }))\nconsole.log(JSON.stringify({ added: [], missing: [], status: 'nothing' }))\n"
  )
  const lancer = async (id) => {
    await promisify(execFile)(process.execPath, [join(dossier, 'sous-titres.js'), join(dossier, 'film.mkv'), String(id), 'radarr'], {
      env: { ...process.env, SEANCE_OUTILS: dossier, SEANCE_RADARR: s.config.radarr, SEANCE_CONFIG_RADARR: s.config.configRadarr }
    })
    return JSON.parse(readFileSync(join(dossier, 'srtmerger', 'cli', 'appel.json'), 'utf8'))
  }

  const sans = await lancer(2)
  assert.deepEqual(sans.args, ['--langs', 'fre'])
  assert.equal(sans.appdata, join(dossier, 'srtmerger-donnees'))

  writeFileSync(join(dossier, 'langues.json'), JSON.stringify({ sousTitres: ['fre', 'eng'], audio: ['fre'], originale: true, retirer: true }))
  // Film 2 : version originale anglaise.
  assert.deepEqual((await lancer(2)).args, ['--langs', 'fre,eng', '--keep-audio', 'fre,eng', '--keep-subs', 'fre,eng'])
  // Langue originale introuvable : aucune piste audio retirée.
  assert.deepEqual((await lancer(12345)).args, ['--langs', 'fre,eng', '--keep-subs', 'fre,eng'])
})

test('script des sous-titres : cherche sous le titre d’origine, puis rend au film son nom court', async (t) => {
  const s = await demarrer()
  t.after(() => s.fermer())
  Object.assign(s.d.films.find((f) => f.id === 2), { originalTitle: 'The Mule: Part 1', year: 2018, movieFile: { quality: { quality: { name: 'Bluray-1080p' } } } })
  const dossier = join(s.config.media, 'script-noms')
  const films = join(dossier, 'La Mule (2018)')
  mkdirSync(join(dossier, 'srtmerger', 'cli'), { recursive: true })
  mkdirSync(films)
  copyFileSync(fileURLToPath(new URL('../outils/sous-titres.js', import.meta.url)), join(dossier, 'sous-titres.js'))
  const cli = (statut) =>
    writeFileSync(
      join(dossier, 'srtmerger', 'cli', 'index.js'),
      `const fs = require('node:fs')
const v = process.argv[2]
fs.writeFileSync(__dirname + '/vu.txt', require('node:path').basename(v))
if ('${statut}' !== 'merged') { console.log(JSON.stringify({ added: [], missing: ['fre'], status: '${statut}' })); process.exit() }
const output = v.replace(/mp4$/, 'mkv')
fs.rmSync(v)
fs.writeFileSync(output, 'avec sous-titres')
console.log(JSON.stringify({ added: [], missing: [], status: 'merged', output }))`
    )
  const film = join(films, 'La Mule (2018).mp4')
  const lancer = () =>
    promisify(execFile)(process.execPath, [join(dossier, 'sous-titres.js'), film, '2', 'radarr'], {
      env: { ...process.env, SEANCE_OUTILS: dossier, SEANCE_RADARR: s.config.radarr, SEANCE_CONFIG_RADARR: s.config.configRadarr }
    })
  writeFileSync(film, 'original')

  cli('not-found')
  await lancer()
  assert.equal(readFileSync(join(dossier, 'srtmerger', 'cli', 'vu.txt'), 'utf8'), 'The Mule Part 1 (2018) Bluray-1080p.mp4')
  assert.deepEqual(readdirSync(films), ['La Mule (2018).mp4'])
  assert.equal(readFileSync(film, 'utf8'), 'original')

  cli('merged')
  await lancer()
  assert.deepEqual(readdirSync(films), ['La Mule (2018).mkv'])
  assert.equal(readFileSync(join(films, 'La Mule (2018).mkv'), 'utf8'), 'avec sous-titres')
  assert.ok(!existsSync(film))
  const suivi = readFileSync(join(dossier, 'sous-titres.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  assert.equal(suivi.at(-1).fichier, join(films, 'La Mule (2018).mkv'))
})
