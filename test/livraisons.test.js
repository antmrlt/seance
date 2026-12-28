// « Enregistrer sur cet appareil » : ce que le serveur dit prêt, et ce que le navigateur en retient.
import assert from 'node:assert/strict'
import { rmSync } from 'node:fs'
import test from 'node:test'
import { actif, aEnvoyer, attendus, choisir, noter, reserver, suivre } from '../app/src/livraisons.js'
import { lireConfig } from '../serveur/config.js'
import { demarrer } from './faux.js'

const VIEUX = 60_000
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms))
const lire = async (s, chemin) => (await fetch(`${s.base}/api/${chemin}`, { headers: { 'X-Seance': '1' } })).json()
const conteneur = async (t, options = {}) => {
  const s = await demarrer({ docker: { jellyfin: false }, ...options })
  t.after(() => s.fermer())
  // Comme au démarrage : ce qui était importé avant n'est pas repris.
  await s.imports.passe()
  await pause(5)
  return s
}
/** Le localStorage et l'écran d'un navigateur. */
function navigateur(t, { tactile = false } = {}) {
  const memoire = new Map()
  globalThis.localStorage = { getItem: (k) => memoire.get(k) ?? null, setItem: (k, v) => void memoire.set(k, String(v)), removeItem: (k) => void memoire.delete(k) }
  globalThis.matchMedia = () => ({ matches: tactile })
  suivre(true)
  t.after(() => {
    delete globalThis.localStorage
    delete globalThis.matchMedia
    suivre(false)
  })
}
const film = (id, plus) => ({ films: [{ id, connu: true, titre: 'Le Voyage', pret: true, age: 0, ...plus }], series: [] })
const serie = (episodes, plus) => ({ films: [], series: [{ id: 2, connu: true, titre: 'Le Bureau', saisons: [1, 2], episodes, ...plus }] })
const episode = (saison, numero, plus) => ({ id: saison * 100 + numero, saison, numero, pret: true, age: 0, ...plus })

test('réglages : Jellyfin n’est là que si docker compose le dit', async (t) => {
  assert.equal(lireConfig({ SEANCE_DOCKER: '1' }).docker.jellyfin, false)
  assert.equal(lireConfig({ SEANCE_DOCKER: '1', SEANCE_JELLYFIN: '1' }).docker.jellyfin, true)
  const sans = await conteneur(t)
  const avec = await conteneur(t, { docker: { jellyfin: true } })
  assert.equal((await lire(sans, 'etat')).jellyfin, false)
  assert.equal((await lire(avec, 'etat')).jellyfin, true)
  assert.equal((await lire(sans, 'etat')).docker, true)
})

test('sous Windows, pas de livraisons : rien ne change', async (t) => {
  const s = await demarrer()
  t.after(() => s.fermer())
  assert.equal((await lire(s, 'etat')).jellyfin, false)
  assert.match((await lire(s, 'livraisons?films=1')).erreur, /inconnue/)
})

test('un film n’est prêt qu’une fois les sous-titres finis, jamais entre le rangement et le script', async (t) => {
  const s = await conteneur(t)
  const un = async (id = 3) => (await lire(s, `livraisons?films=${id}`)).films[0]
  // La liste de Radarr est gardée quelques secondes : le fichier arrive avant la première lecture.
  s.arriverFilm(3, { age: VIEUX })
  assert.deepEqual(await un(4), { id: 4, connu: true, titre: 'Metropolis' }, 'pas encore de fichier')
  assert.equal((await un()).pret, false, 'rangé, mais le script n’a pas encore commencé')

  s.script.duree = 300
  const passe = s.imports.passe()
  await pause(100)
  assert.equal((await un()).pret, false, 'sous-titres en cours')
  await passe
  const fini = await un()
  assert.equal(fini.pret, true)
  assert.ok(fini.age >= VIEUX)

  assert.deepEqual(await un(999), { id: 999, connu: false })
  assert.equal((await un(1)).pret, true, 'un film d’avant Séance n’attend aucun script')
  rmSync(s.d.films[2].movieFile.path)
  assert.equal((await un()).pret, false, 'fichier renommé ou disparu')
})

test('un fichier tout juste rangé attend, et Radarr muet ne fait rien partir', async (t) => {
  const s = await conteneur(t)
  s.arriverFilm(3)
  await s.imports.passe()
  assert.equal((await lire(s, 'livraisons?films=3')).films[0].pret, false, 'l’historique n’est peut-être pas encore écrit')

  const muet = await conteneur(t)
  muet.arriverFilm(3, { age: VIEUX })
  muet.d.historique = null
  assert.equal((await lire(muet, 'livraisons?films=3')).films[0].pret, false, 'historique illisible')
})

test('séries : chaque épisode attend ses sous-titres', async (t) => {
  const s = await conteneur(t)
  s.arriverEpisode(2, 2, 1, { age: VIEUX })
  s.arriverEpisode(2, 2, 2, { age: VIEUX })
  const episodes = async () => Object.fromEntries((await lire(s, 'livraisons?series=2')).series[0].episodes.map((e) => [e.id, e.pret]))
  assert.deepEqual(await episodes(), { 101: true, 102: true, 103: true, 201: false, 202: false })
  await s.imports.passe()
  assert.deepEqual(await episodes(), { 101: true, 102: true, 103: true, 201: true, 202: true })
  const r = await lire(s, 'livraisons?series=2,999')
  assert.deepEqual(r.series[0].saisons, [1, 2])
  assert.deepEqual(r.series[1], { id: 999, connu: false })
  const video = await fetch(`${s.base}/fichier/series/2/201`)
  assert.equal(video.status, 200)
  assert.match(video.headers.get('content-disposition'), /attachment/)
})

test('navigateur : ce qui est demandé ici, une seule fois, et jamais ce qui était déjà là', (t) => {
  navigateur(t)
  noter('POST', 'films', { tmdbId: 1 }, { id: 3 })
  assert.deepEqual(attendus(), { films: [3], series: [] })
  assert.deepEqual(aEnvoyer(film(3, { pret: false })), [], 'pas avant les sous-titres')
  assert.deepEqual(aEnvoyer(film(3, { age: VIEUX })), [], 'déjà là avant la demande')
  assert.deepEqual(aEnvoyer(film(8)), [], 'un film que ce navigateur n’a pas demandé')
  const [envoi] = aEnvoyer(film(3))
  assert.equal(envoi.url, '/fichier/films/3')
  assert.equal(reserver(envoi), true)
  assert.equal(reserver(envoi), false, 'un autre onglet ne le reprend pas')
  assert.deepEqual(aEnvoyer(film(3)), [])
  assert.deepEqual(attendus(), { films: [], series: [] })
})

test('navigateur : la page fermée longtemps, le fichier arrivé entre-temps part à la réouverture', (t) => {
  navigateur(t)
  const hier = Date.now() - 86400_000
  noter('POST', 'films/3/chercher', {}, null, hier)
  assert.equal(aEnvoyer(film(3, { age: 3600_000 })).length, 1)
})

test('navigateur : demandé « ici », il arrive même si le réglage est éteint ou changé', (t) => {
  navigateur(t)
  suivre(false)
  noter('POST', 'films', { tmdbId: 1 }, { id: 3 })
  assert.deepEqual(attendus().films, [], 'sans le demander, rien')
  noter('POST', 'films', { tmdbId: 1, ici: true }, { id: 3 })
  noter('POST', 'series', { saisons: [1], ici: true }, { id: 2 })
  choisir(false)
  assert.deepEqual(attendus(), { films: [3], series: [2] })
  noter('POST', 'films/3/chercher', {}, null)
  assert.deepEqual(attendus().films, [3])
  noter('DELETE', 'films/3')
  assert.deepEqual(attendus().films, [])
})

test('navigateur : changer de version attend le nouveau fichier', (t) => {
  navigateur(t)
  noter('POST', 'films/3/versions', { guid: 'x' }, null)
  assert.deepEqual(aEnvoyer(film(3, { age: VIEUX })), [], 'l’ancienne version')
  assert.equal(aEnvoyer(film(3)).length, 1)
})

test('navigateur : annulé, supprimé ou inconnu, c’est oublié', (t) => {
  navigateur(t)
  noter('POST', 'films', {}, { id: 3 })
  noter('DELETE', 'telechargements/11?film=3')
  noter('POST', 'films', {}, { id: 4 })
  noter('DELETE', 'films/4?fichiers=non')
  noter('POST', 'films', {}, { id: 5 }, Date.now() - 3600_000)
  noter('POST', 'films', {}, { id: 6 })
  aEnvoyer({ films: [{ id: 5, connu: false }, { id: 6, connu: false }], series: [] })
  assert.deepEqual(attendus().films, [6], 'une demande toute fraîche reste')
})

test('navigateur : une série, les saisons demandées et les nouvelles, au fil des épisodes', (t) => {
  navigateur(t)
  noter('POST', 'series', { saisons: [2] }, { id: 2 })
  assert.deepEqual(attendus(), { films: [], series: [2] })
  const premier = aEnvoyer(serie([episode(1, 1), episode(2, 1), episode(2, 2, { pret: false })]))
  assert.deepEqual(premier.map((e) => e.url), ['/fichier/series/2/201'])
  assert.equal(premier[0].titre, 'Le Bureau S02E01')
  assert.equal(reserver(premier[0]), true)
  const ensuite = aEnvoyer(serie([episode(2, 1), episode(2, 2), episode(3, 1)], { saisons: [1, 2, 3] }))
  assert.deepEqual(ensuite.map((e) => e.episode), [202, 301], 'le reste de la saison, et la saison sortie depuis')
  ensuite.forEach(reserver)
  assert.deepEqual(aEnvoyer(serie([episode(2, 1), episode(2, 2), episode(3, 1)])), [])

  // Une autre version de la saison 2 : seuls les fichiers arrivés après cette demande-là.
  noter('POST', 'series/2/versions', { saison: 2 }, null, Date.now() + 1000)
  const plusTard = Date.now() + 60_000
  assert.deepEqual(aEnvoyer(serie([episode(2, 1, { age: 90_000 }), episode(2, 2, { age: 90_000 })]), plusTard), [], 'arrivés avant : l’ancienne version')
  assert.deepEqual(aEnvoyer(serie([episode(2, 1, { age: 0 }), episode(2, 2, { age: 90_000 })]), plusTard).map((e) => e.episode), [201])

  noter('DELETE', 'series/2?fichiers=oui')
  assert.deepEqual(attendus().series, [])
})

test('navigateur : une saison qu’on ne suit plus n’envoie rien', (t) => {
  navigateur(t)
  noter('PUT', 'series/2/saisons/2', { suivie: true }, null)
  noter('PUT', 'series/2/saisons/2', { suivie: false }, null)
  assert.deepEqual(attendus().series, [])
  noter('POST', 'series/2/saisons/2/chercher', {}, null)
  assert.deepEqual(aEnvoyer(serie([episode(1, 1), episode(2, 1)])).map((e) => e.episode), [201])
})

test('navigateur : un épisode pris seul n’amène que lui', (t) => {
  navigateur(t)
  noter('POST', 'series', { episodes: [{ saison: 1, numero: 2 }] }, { id: 2, episodes: [102] })
  assert.deepEqual(aEnvoyer(serie([episode(1, 1), episode(1, 2), episode(3, 1)])).map((e) => e.episode), [102])
  noter('POST', 'series/2/episodes/201/chercher', {}, null)
  assert.deepEqual(aEnvoyer(serie([episode(2, 1), episode(2, 2)])).map((e) => e.episode), [201])
  noter('PUT', 'series/2/episodes/201', { suivi: false }, null)
  noter('PUT', 'series/2/episodes/102', { suivi: false }, null)
  assert.deepEqual(attendus().series, [])
})

test('réglage : par défaut sur un ordinateur en Docker sans Jellyfin, seulement', (t) => {
  navigateur(t)
  const docker = { docker: true, jellyfin: false }
  assert.equal(actif(docker), true)
  assert.equal(actif({ docker: true, jellyfin: true }), false)
  assert.equal(actif({ docker: false, jellyfin: false }), false, 'Windows')
  assert.equal(actif(null), false)
  noter('POST', 'films', {}, { id: 3 })
  choisir(false)
  assert.equal(actif(docker), false)
  assert.deepEqual(attendus().films, [])
  noter('POST', 'films', {}, { id: 4 })
  assert.deepEqual(attendus().films, [], 'éteint : rien n’est retenu')
  choisir(true)
  assert.equal(actif({ docker: true, jellyfin: true }), true, 'ton choix passe avant')
  assert.deepEqual(attendus().films, [], 'rallumé : pas d’arriéré')
})

test('réglage : éteint par défaut sur un appareil tactile', (t) => {
  navigateur(t, { tactile: true })
  assert.equal(actif({ docker: true, jellyfin: false }), false)
})
