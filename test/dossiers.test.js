import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { dedans } from '../serveur/dossiers.js'
import { filmsPourJellyfin, nomDeFilm, RANGEMENT_SERIES, seriesPourJellyfin } from '../serveur/noms.js'
import { demarrer } from './faux.js'

const outil = async (t) => {
  const s = await demarrer()
  t.after(() => s.fermer())
  const api = async (methode, chemin, corps) => {
    const r = await fetch(`${s.base}/api/${chemin}`, { method: methode, headers: { 'X-Seance': '1' }, body: corps && JSON.stringify(corps) })
    return { statut: r.status, corps: await r.json() }
  }
  // Ailleurs que dans le dossier des médias, comme un autre disque.
  const ailleurs = `${s.config.media}-autre`
  return { s, api, ailleurs, appels: (chemin) => s.d.appels.filter((a) => a.chemin === chemin) }
}

test('dossiers : le choix est vérifié, créé, gardé, et sert aux ajouts suivants', async (t) => {
  const { s, api, ailleurs, appels } = await outil(t)
  const avant = (await api('GET', 'dossiers')).corps
  assert.deepEqual([avant.films.chemin, avant.modifiable], [s.config.films, true])
  const racine = join(ailleurs, '/').slice(0, 3)
  for (const chemin of ['', 'films', 42, racine, s.config.series, join(s.config.series, 'x'), s.config.media, join(s.config.media, 'downloads', 'x'), s.config.donnees])
    assert.equal((await api('PUT', 'dossiers', { type: 'films', chemin })).statut, 400, String(chemin))
  assert.equal((await api('PUT', 'dossiers', { type: 'outils', chemin: ailleurs })).statut, 400)
  assert.equal(existsSync(join(s.config.donnees, 'config.json')), false, 'un refus ne change rien')

  mkdirSync(s.config.donnees, { recursive: true })
  writeFileSync(join(s.config.donnees, 'config.json'), '{"port":7900}')
  const neuf = join(ailleurs, 'Mes films')
  assert.deepEqual((await api('PUT', 'dossiers', { type: 'films', chemin: neuf })).corps, { deplaces: 0 })
  assert.deepEqual(readdirSync(neuf), [], 'créé, et rien n’y traîne')
  assert.deepEqual(appels('rootfolder')[0].corps, { path: neuf })
  assert.equal(appels('movie/editor').length, 0, 'sans le demander, rien ne bouge')
  const garde = JSON.parse(readFileSync(join(s.config.donnees, 'config.json'), 'utf8'))
  assert.deepEqual([garde.port, garde.films], [7900, neuf])
  assert.equal((await api('GET', 'dossiers')).corps.films.chemin, neuf)
})

test('dossiers : déplacer ce qui est là, mais pas ce qui est rangé ailleurs', async (t) => {
  const { s, api, ailleurs, appels } = await outil(t)
  s.d.films[0].path = join(s.config.films, 'Night')
  s.d.films[1].path = 'E:\\Perso\\Nosferatu'
  for (const f of s.d.films.slice(2)) f.path = join(s.config.films, f.title)
  assert.equal((await api('PUT', 'dossiers', { type: 'films', chemin: ailleurs, deplacer: true })).statut, 200)
  const ordre = appels('movie/editor')[0].corps
  assert.deepEqual(ordre, { movieIds: [1, 3, 4, 5, 6], rootFolderPath: ailleurs, moveFiles: true })
  for (const x of s.d.series) x.path = join(s.config.series, x.title)
  s.d.commandes = [[{ name: 'BulkMoveSeries', status: 'started' }]]
  assert.equal((await api('PUT', 'dossiers', { type: 'series', chemin: `${ailleurs}-s`, deplacer: true })).statut, 409, 'un à la fois')
  assert.equal((await api('PUT', 'dossiers', { type: 'series', chemin: `${ailleurs}-s`, deplacer: true })).statut, 200)
  assert.deepEqual(appels('series/editor')[0].corps.seriesIds, [1, 2, 3])
})

test('dossiers : une vidéo se télécharge du nouveau dossier et de l’ancien, jamais d’ailleurs', async (t) => {
  const { s, api, ailleurs } = await outil(t)
  const film = s.d.films[0]
  const poser = async (dossier) => {
    mkdirSync(dossier, { recursive: true })
    film.movieFile.path = join(dossier, 'f.mkv')
    writeFileSync(film.movieFile.path, 'video')
    return (await fetch(`${s.base}/fichier/films/1`)).status
  }
  assert.equal(await poser(ailleurs), 400)
  await api('PUT', 'dossiers', { type: 'films', chemin: ailleurs })
  assert.equal(await poser(ailleurs), 200)
  await api('PUT', 'dossiers', { type: 'films', chemin: `${ailleurs}-2` })
  assert.equal(await poser(ailleurs), 200, 'l’ancien dossier reste lisible')
  assert.equal(await poser(`${ailleurs}-3`), 400)
})

test('dossiers : parcourir le disque, sur le PC seulement', async (t) => {
  const { s, api } = await outil(t)
  const l = (await api('GET', `dossiers/parcourir?chemin=${encodeURIComponent(join(s.config.media, 'pas-encore-la'))}`)).corps
  assert.equal(l.chemin, s.config.media, 'un dossier à créer montre celui qui le contiendra')
  assert.ok(l.dossiers.some((d) => d.nom === 'outils') && !l.dossiers.some((d) => d.nom === 'cle.xml'))
  assert.equal((await api('GET', 'dossiers/parcourir?chemin=films')).statut, 400)
  assert.ok((await api('GET', 'dossiers/parcourir')).corps.dossiers.length)
  await api('PUT', 'acces', { actif: true })
  const { code } = (await api('GET', 'acces')).corps
  const entree = await fetch(`${s.telephone}/api/connexion`, { method: 'POST', headers: { 'X-Seance': '1' }, body: JSON.stringify({ code }) })
  const Cookie = entree.headers.get('set-cookie')?.split(';')[0]
  assert.equal(entree.status, 200)
  for (const route of ['dossiers', 'dossiers/parcourir']) assert.equal((await fetch(`${s.telephone}/api/${route}`, { headers: { 'X-Seance': '1', Cookie } })).status, 403)
})

test('Jellyfin : films et séries nommés comme il le conseille', async (t) => {
  assert.ok(filmsPourJellyfin({ renameMovies: true, movieFolderFormat: nomDeFilm(true) }))
  assert.ok(seriesPourJellyfin({ renameEpisodes: true, ...RANGEMENT_SERIES }))
  assert.ok(!seriesPourJellyfin({ renameEpisodes: true, seriesFolderFormat: '{Series Title}', seasonFolderFormat: 'Season {season}' }))
  const { s, api, appels } = await outil(t)
  const d = (await api('GET', 'dossiers')).corps
  assert.deepEqual([d.films.jellyfin, d.series.jellyfin], [true, false])
  assert.equal((await api('POST', 'dossiers/jellyfin', {})).statut, 200)
  assert.equal(appels('config/naming/1')[0].corps.seriesFolderFormat, '{Series TitleYear}')
  for (let i = 0; i < 100 && !appels('command').length; i++) await new Promise((ok) => setTimeout(ok, 20))
  assert.ok(appels('series/editor').every((a) => a.corps.moveFiles))
  assert.deepEqual(appels('command')[0].corps, { name: 'RenameSeries', seriesIds: [1, 2, 3] })
})

test('dossiers : « Films2 » n’est pas dans « Films »', () => {
  const a = join(process.cwd(), 'Films')
  assert.ok(dedans(join(a, 'x'), a) && dedans(a, a) && !dedans(`${a}2`, a))
})
