import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { creerAvis, lireAllocine } from '../serveur/avis.js'
import { demarrer } from './faux.js'

const item = (qui, note) => `<div class="rating-item">\n<span class="ACr= rating-title"> ${qui} </span><div class="stareval">${note ? `<span class="stareval-note">${note}</span>` : ''}</div></div>`

test('les notes sont lues dans les pages, sans confondre la presse et les spectateurs', () => {
  assert.deepEqual(lireAllocine(item('Presse', '4,1') + item('Spectateurs', '4,5')), { presse: 4.1, spectateurs: 4.5 })
  assert.deepEqual(lireAllocine(item('Spectateurs', '3,2') + '<span class="stareval-note">5,0</span>'), { presse: null, spectateurs: 3.2 })
  assert.deepEqual(lireAllocine(item('Presse', '') + item('Spectateurs', '3')), { presse: null, spectateurs: 3 })
  assert.deepEqual(lireAllocine('<span class="stareval-note">5,0</span>'), { presse: null, spectateurs: null })
})

test('les fiches reçoivent leurs notes ; une panne ne casse rien', async () => {
  const s = await demarrer()
  const lire = async (chemin) => {
    const r = await fetch(`${s.base}/api/${chemin}`, { headers: { 'X-Seance': '1' } })
    assert.equal(r.status, 200)
    return r.json()
  }
  try {
    const film = await lire('avis/films/1002')
    assert.deepEqual(film.allocine, { presse: 4.1, spectateurs: 4.5, lien: 'https://www.allocine.fr/film/fichefilm_gen_cfilm=77.html' })
    const serie = await lire('avis/series/5')
    assert.deepEqual([serie.allocine.presse, serie.allocine.spectateurs], [null, 4.7])
    assert.deepEqual(await lire('avis/films/1'), { allocine: null })
    s.d.avisEnPanne = true
    assert.deepEqual(await lire('avis/films/3'), { allocine: null })
  } finally {
    s.fermer()
  }
})

test('les notes sont gardées sur le disque, pas les pannes, et un site en panne est laissé tranquille', async () => {
  const s = await demarrer()
  const reglages = { ...s.config.avis, dossier: mkdtempSync(join(tmpdir(), 'avis-')) }
  try {
    s.d.avisEnPanne = true
    const premier = creerAvis(reglages)
    assert.deepEqual(await premier('film', 1002), { allocine: null })
    const demandes = s.d.avis.length
    await premier('film', 1002)
    assert.equal(s.d.avis.length, demandes)

    s.d.avisEnPanne = false
    const deuxieme = creerAvis(reglages)
    const [a, b] = await Promise.all([deuxieme('film', 1002), deuxieme('film', 1002)])
    assert.equal(a.allocine.presse, 4.1)
    assert.deepEqual(a, b)
    assert.equal(s.d.avis.length, demandes + 2) // Wikidata, AlloCiné : une fois chacun
    assert.deepEqual(await creerAvis(reglages)('film', 1002), a)
    assert.equal(s.d.avis.length, demandes + 2)
  } finally {
    s.fermer()
  }
})
