import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { demarrer } from './faux.js'
import { creerMenageAuto } from '../serveur/menage.js'

const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms))

test('ménage automatique : éteint par défaut, attend le délai, garde son réglage', async () => {
  const dossier = mkdtempSync(join(tmpdir(), 'seance-menage-'))
  const partis = []
  let liste = [{ hash: 'c', nom: 'Night' }]
  const options = { dossier, rangees: async () => liste, supprimer: async (h) => void partis.push(...h), patience: 60 }
  const m = creerMenageAuto(options)
  await m.passe()
  assert.equal(m.actif(), false)
  m.regler(true)
  await m.passe()
  assert.deepEqual(partis, [])
  // Revenu dans la file entre-temps : le délai repart de zéro.
  liste = []
  await attendre(80)
  await m.passe()
  liste = [{ hash: 'c', nom: 'Night' }]
  await m.passe()
  assert.deepEqual(partis, [])
  await attendre(80)
  await m.passe()
  assert.deepEqual(partis, ['c'])
  assert.equal(creerMenageAuto(options).actif(), true)
})

test('ménage automatique : un programme muet ne supprime rien et remet le délai à zéro', async () => {
  const partis = []
  let panne = false
  const m = creerMenageAuto({ rangees: async () => { if (panne) throw new Error('éteint'); return [{ hash: 'c', nom: 'Night' }] }, supprimer: async (h) => void partis.push(...h), patience: 60 })
  m.regler(true)
  await m.passe()
  panne = true
  await attendre(80)
  await m.passe()
  panne = false
  await m.passe()
  assert.deepEqual(partis, [])
})

let s
before(async () => (s = await demarrer()))
after(() => s.fermer())
const api = (methode, chemin, corps) => fetch(`${s.base}/api/${chemin}`, { method: methode, headers: { 'X-Seance': '1' }, body: corps && JSON.stringify(corps) })

test('réglage par l’API, puis seulement ce qui est fini, rangé et sorti de la file', async () => {
  await api('POST', 'qbittorrent/connexion', { utilisateur: 'admin', motDePasse: 'bon' })
  assert.equal((await (await api('GET', 'etat')).json()).menage.auto, false)
  assert.equal((await api('PUT', 'menage', { auto: 'oui' })).status, 400)
  assert.equal((await api('PUT', 'menage', { auto: true })).status, 200)
  assert.equal((await (await api('GET', 'etat')).json()).menage.auto, true)
  const dates = Date.now
  try {
    await s.application.menage.passe()
    assert.ok(!s.d.appels.some((a) => a.chemin.startsWith('torrents/delete')))
    Date.now = () => dates() + 10 * 60_000
    await s.application.menage.passe()
  } finally {
    Date.now = dates
  }
  const a = s.d.appels.findLast((x) => x.chemin.startsWith('torrents/delete'))
  assert.deepEqual([a.corps.hashes, a.corps.deleteFiles], ['c'.repeat(40), 'true'])
})
