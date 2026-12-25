import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { creerAvis, lireAllocine } from '../serveur/avis.js'
import { aNoter, avecNotes, noteDe, TRIS } from '../app/src/suggestions.js'
import { demarrer } from './faux.js'

const item = (qui, note) => `<div class="rating-item">\n<span class="ACr= rating-title"> ${qui} </span><div class="stareval">${note ? `<span class="stareval-note">${note}</span>` : ''}</div></div>`

test('les notes sont lues dans les pages, sans confondre la presse et les spectateurs', () => {
  assert.deepEqual(lireAllocine(item('Presse', '4,1') + item('Spectateurs', '4,5')), { presse: 4.1, spectateurs: 4.5, votes: 0 })
  assert.deepEqual(lireAllocine(item('Spectateurs', '3,2') + '<span class="stareval-note">5,0</span>'), { presse: null, spectateurs: 3.2, votes: 0 })
  assert.deepEqual(lireAllocine(item('Presse', '') + item('Spectateurs', '3')), { presse: null, spectateurs: 3, votes: 0 })
  assert.deepEqual(lireAllocine('<span class="stareval-note">5,0</span>'), { presse: null, spectateurs: null, votes: 0 })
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
    assert.deepEqual(film.allocine, { presse: 4.1, spectateurs: 4.5, votes: 1200, lien: 'https://www.allocine.fr/film/fichefilm_gen_cfilm=77.html' })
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
    assert.deepEqual(await premier.fiche('film', 1002), { allocine: null })
    const demandes = s.d.avis.length
    await premier.fiche('film', 1002)
    assert.equal(s.d.avis.length, demandes)

    s.d.avisEnPanne = false
    const deuxieme = creerAvis(reglages)
    const [a, b] = await Promise.all([deuxieme.fiche('film', 1002), deuxieme.fiche('film', 1002)])
    assert.equal(a.allocine.presse, 4.1)
    assert.deepEqual(a, b)
    assert.equal(s.d.avis.length, demandes + 2) // Wikidata, AlloCiné : une fois chacun
    assert.deepEqual(await creerAvis(reglages).fiche('film', 1002), a)
    assert.equal(s.d.avis.length, demandes + 2)
  } finally {
    s.fermer()
  }
})

test('cartes : les notes manquantes sont préparées en arrière-plan, une demande à Wikidata pour tout le lot', async () => {
  const s = await demarrer()
  try {
    const avis = creerAvis(s.config.avis)
    const voulus = ['f1002', 'f1003', 'f1', 's5', 'x9', 'f"} DROP']
    const premiere = avis.notes(voulus)
    assert.deepEqual(premiere, { notes: {}, reste: 4 })
    let r = premiere
    for (let i = 0; i < 200 && r.reste; i++) {
      await new Promise((ok) => setTimeout(ok, 20))
      r = avis.notes(voulus)
    }
    assert.deepEqual(r, { notes: { f1002: [4.5, 1200], f1003: [4.5, 1200], s5: [4.7, 1200] }, reste: 0 })
    assert.equal(s.d.avis.filter((c) => c === '/sparql').length, 2, 'une fois pour les films, une fois pour les séries')
    const total = s.d.avis.length
    avis.notes(voulus)
    assert.equal(s.d.avis.length, total, 'rien n’est redemandé')
  } finally {
    s.fermer()
  }
})

test('cartes : un site en panne arrête la préparation au lieu d’insister', async () => {
  const s = await demarrer()
  try {
    s.d.avisEnPanne = true
    const avis = creerAvis(s.config.avis)
    let r = avis.notes(['f1002', 'f1003', 's5'])
    for (let i = 0; i < 200 && r.reste; i++) {
      await new Promise((ok) => setTimeout(ok, 20))
      if (s.d.avis.length) r = { reste: 0 }
    }
    await new Promise((ok) => setTimeout(ok, 100))
    // La page redemande : tant que le site se repose, rien ne part.
    assert.equal(avis.notes(['f1002', 'f1003', 's5']).reste, 3)
    await new Promise((ok) => setTimeout(ok, 50))
    assert.equal(s.d.avis.length, 1)
  } finally {
    s.fermer()
  }
})

test('la note des spectateurs prime sur celle des listes, dans le tri comme sur la carte', () => {
  const film = (tmdbId, note, plus) => ({ tmdbId, note, votes: 900, listes: [], ...plus })
  const l = avecNotes([film(1, 9), film(2, 5), film(3, 8), film(4, 7, { listes: ['tendance'] })], { f1: [3, 5000], f2: [4.6, 5000], f3: [5, 2] })
  // f3 : cinq étoiles, mais de deux personnes.
  assert.deepEqual(TRIS.find((t) => t[0] === 'notes')[2](l).map((s) => s.tmdbId), [2, 4, 1, 3])
  assert.deepEqual([noteDe(l[1]), noteDe(l[3]), noteDe(film(5, 0))], [{ note: 4.6, origine: '' }, { note: 3.5, origine: 'TMDB' }, null])
  assert.deepEqual(aNoter(l)[0], 'f4')
  // TMDB d'abord, si on le préfère.
  assert.deepEqual(TRIS.find((t) => t[0] === 'notes')[2](l, 'tmdb').map((s) => s.tmdbId), [1, 3, 4, 2])
  assert.deepEqual([noteDe(l[1], 'tmdb'), noteDe(avecNotes([film(6, 0)], { f6: [4, 200] })[0], 'tmdb')], [{ note: 2.5, origine: '' }, { note: 4, origine: 'AlloCiné' }])
})

test('cartes : ce qu’on regarde maintenant passe devant, sans redemander les numéros', async () => {
  const s = await demarrer()
  try {
    const avis = creerAvis({ ...s.config.avis, pause: 60 })
    const autres = Array.from({ length: 6 }, (_, i) => `s${i + 1}`)
    avis.notes(autres)
    await new Promise((ok) => setTimeout(ok, 30))
    // s6, dernier de la file, arrive à l'écran.
    avis.notes(['s6', ...autres])
    for (let i = 0; i < 100 && !avis.notes(['s6', ...autres]).notes.s6; i++) await new Promise((ok) => setTimeout(ok, 10))
    const lues = Object.keys(avis.notes(['s6', ...autres]).notes)
    assert.ok(lues.includes('s6') && lues.length <= 3, lues.join())
    assert.equal(s.d.avis.filter((c) => c === '/sparql').length, 1)
  } finally {
    s.fermer()
  }
})
