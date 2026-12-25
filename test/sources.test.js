import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { demarrer } from './faux.js'
import { creerEssais, raison } from '../serveur/essais.js'
import { champs } from '../serveur/modele.js'

let s
before(async () => (s = await demarrer({ systeme: false })))
after(() => s.fermer())

async function api(methode, chemin, corps) {
  const r = await fetch(`${s.base}/api/${chemin}`, { method: methode, headers: { 'X-Seance': '1' }, body: corps && JSON.stringify(corps) })
  return { statut: r.status, corps: await r.json() }
}
const catalogue = async () => (await api('GET', 'sources/catalogue')).corps
const source = async (nom) => (await catalogue()).sources.find((x) => x.nom === nom)

test('catalogue : de quoi filtrer comme Prowlarr, sans l’Usenet', async () => {
  const { sources, categories, usenet } = await catalogue()
  assert.deepEqual(usenet, ['Dépêches Usenet'])
  assert.ok(!sources.some((x) => x.nom === 'Dépêches Usenet'))
  const club = sources.find((x) => x.nom === 'Club ouvert')
  assert.deepEqual([club.acces, club.langue, club.description], ['semiPrivate', 'fr-FR', 'Catalogue Club ouvert'])
  // Sous-catégories comprises, catégories propres au site (100000 et plus) écartées.
  assert.deepEqual(club.categories, [5000, 5070])
  assert.ok(categories.some(([id]) => id === 5080) && !categories.some(([id]) => id >= 100000))
})

test('le numéro d’une source reste le bon malgré les sources écartées', async () => {
  const { n } = await source('Flux au choix')
  assert.equal((await api('GET', `sources/catalogue/${n}`)).corps.nom, 'Flux au choix')
})

test('les sources déjà ajoutées sont reconnues', async () => {
  const { sources } = await catalogue()
  assert.deepEqual(sources.filter((x) => x.ajoutee).map((x) => x.nom), ['Bibliothèque libre'])
})

test('une source Usenet est refusée, avec la raison', async () => {
  const refus = await api('GET', 'sources/catalogue/4')
  assert.equal(refus.statut, 400)
  assert.match(refus.corps.erreur, /Usenet/)
  assert.equal((await api('POST', 'sources', { n: 4, valeurs: {} })).statut, 400)
  assert.ok(!s.d.appels.some((a) => a.chemin === 'indexer'))
  assert.equal((await api('GET', 'sources/catalogue/999')).statut, 404)
})

test('un modèle générique renommé ne coche pas les autres', async () => {
  // Deux modèles partagent « Torznab » : seul le nom dit lequel a été ajouté.
  s.d.sources.push({ id: 2, name: 'Flux au choix', definitionName: 'Torznab', enable: true, privacy: 'private', fields: [] })
  // La liste des sources est gardée quelques secondes : modifier une source l'oublie.
  await api('PUT', 'sources/1', { active: true })
  const { sources } = await catalogue()
  assert.deepEqual(sources.filter((x) => x.ajoutee).map((x) => x.nom).sort(), ['Bibliothèque libre', 'Flux au choix'])
  s.d.sources.pop()
})

test('une adresse libre reste un champ à saisir, avec son adresse par défaut', async () => {
  const { n } = await source('Flux au choix')
  const adresse = (await api('GET', `sources/catalogue/${n}`)).corps.champs.find((c) => c.nom === 'baseUrl')
  assert.deepEqual([adresse.options, adresse.valeur], [[], 'https://flux.test'])
  const liste = champs({ indexerUrls: ['https://a.test/', 'https://b.test/'], fields: [{ name: 'baseUrl', type: 'select', value: null }] })[0]
  assert.deepEqual([liste.options.length, liste.valeur], [2, 'https://a.test/'])
})

test('tester sans ajouter : seulement les publiques, avec la raison d’un échec', async () => {
  const { sources } = await catalogue()
  const n = sources.map((x) => x.n)
  const avant = s.d.appels.length
  let lacher
  s.d.essais['Site libre'] = { attendre: new Promise((ok) => (lacher = ok)) }
  const { statut, corps } = await api('POST', 'essais-sources', { n })
  assert.deepEqual([statut, corps.passe.total, corps.passe.fin], [200, 2, false], 'ni les privées, ni celle déjà ajoutée')
  assert.equal((await api('POST', 'essais-sources', { n })).statut, 409)
  lacher()
  let e
  for (let i = 0; i < 100 && !e?.passe.fin; i++) {
    await new Promise((ok) => setTimeout(ok, 10))
    e = (await api('GET', 'essais-sources')).corps
  }
  assert.deepEqual([e.passe.faits, e.passe.marchent, e.passe.erreur], [2, 1, null])
  assert.equal(e.resultats['Site libre'].ok, true)
  assert.deepEqual([e.resultats['Site bloqué'].ok, e.resultats['Site bloqué'].raison], [false, 'Protégée contre les robots'])
  const appels = s.d.appels.slice(avant)
  assert.ok(appels.length === 2 && appels.every((a) => a.chemin === 'indexer/test'), 'rien n’est ajouté à Prowlarr')
  assert.equal(appels.find((a) => a.corps.name === 'Site libre').corps.fields.find((x) => x.name === 'baseUrl').value, 'https://exemple.test/')
  const prive = sources.find((x) => x.nom === 'Cercle fermé').n
  assert.equal((await api('POST', 'essais-sources', { n: [prive] })).statut, 400)
  assert.equal((await api('POST', 'essais-sources', {})).statut, 400)
})

test('tests des sources : arrêt demandé, Prowlarr fermé, raisons', async () => {
  const liste = Array.from({ length: 20 }, (_, i) => ({ name: `s${i}` }))
  const e = creerEssais({ parallele: 2, tester: () => new Promise((ok) => setTimeout(ok, 5)) })
  e.lancer(liste)
  e.arreter()
  await e.attendre()
  assert.ok(e.etat().passe.faits <= 2)
  const f = creerEssais({ parallele: 2, tester: async () => { throw Object.assign(new Error('Prowlarr ne répond pas.'), { arret: true }) } })
  f.lancer(liste)
  await f.attendre()
  assert.deepEqual([f.etat().passe.erreur, f.etat().resultats], ['Prowlarr ne répond pas.', {}], 'les sources n’y sont pour rien')
  assert.equal(raison('Prowlarr : Unable to connect to indexer. Redirected to https://x.test'), 'Le site a changé d’adresse')
  assert.equal(raison('Prowlarr met trop de temps à répondre.'), 'Trop lente')
  assert.equal(raison('autre'), 'Ne répond pas')
})
