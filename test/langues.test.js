import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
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
