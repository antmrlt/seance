import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { demarrer } from './faux.js'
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
