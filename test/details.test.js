import { test } from 'node:test'
import assert from 'node:assert/strict'
import { detailsFilm } from '../serveur/details.js'
import { demarrer } from './faux.js'

test('fiche : image, réalisation, distribution et bande-annonce ; une panne donne une fiche sans eux', async () => {
  const s = await demarrer()
  const lire = async (chemin) => {
    const r = await fetch(`${s.base}/api/${chemin}`, { headers: { 'X-Seance': '1' } })
    assert.equal(r.status, 200)
    return r.json()
  }
  try {
    const f = await lire('details/films/1002')
    assert.equal(f.fond, 'https://image.tmdb.org/t/p/w1920_and_h1080_bestv2/24Ov8wnusgnzXwjV1eDm0Lzo5da.jpg')
    assert.deepEqual([f.realisation, f.bandeAnnonce], [['F. W. Murnau'], 'https://www.youtube.com/watch?v=U2Qp5pL3ovA'])
    assert.match(f.resume, /Wisborg/)
    assert.equal(f.distribution.length, 16)
    assert.deepEqual(f.distribution[0], { nom: 'Acteur 1', role: 'Rôle 1', photo: 'https://image.tmdb.org/t/p/w276_and_h350_face/a.jpg' })
    assert.equal(f.distribution[1].photo, '')
    const serie = await lire('details/series/5')
    assert.equal(serie.episodes, undefined, 'les épisodes se demandent à part')
    const saison1 = await lire('details/series/5/saisons/1')
    assert.deepEqual(saison1.map((e) => e.numero), [1, 2])
    assert.deepEqual(saison1[0], { saison: 1, numero: 1, titre: 'Titre 1', date: '2020-01-01T00:00:00Z', duree: 45, resume: 'Un résumé.', image: 'https://artworks.thetvdb.com/e.jpg' })
    assert.equal((await lire('details/series/5/saisons/2'))[0].image, '', 'pas d’image d’une autre adresse')
    assert.deepEqual(await lire('details/series/5/saisons/9'), [])
    assert.deepEqual([serie.fond, serie.distribution], ['https://artworks.thetvdb.com/banners/fond.jpg', [{ nom: 'Adam Scott', role: 'Mark', photo: '' }]], 'une photo venue d’ailleurs ne sort pas')
    s.d.detailsEnPanne = true
    assert.deepEqual((await lire('details/films/1003')).distribution, [])
    assert.equal((await lire('details/films/1002')).distribution.length, 16, 'déjà connue')
    s.d.detailsEnPanne = false
    assert.equal((await lire('details/films/1003')).distribution.length, 16, 'une panne n’est pas gardée')
  } finally {
    s.fermer()
  }
})

test('fiche : un numéro de bande-annonce bizarre ou une fiche vide ne donnent rien', () => {
  assert.equal(detailsFilm({ YoutubeTrailerId: 'javascript:x' }).bandeAnnonce, '')
  assert.deepEqual(detailsFilm({}).distribution, [])
})

test('fiche ouverte par son adresse : un film pas encore ajouté est relu seul', async () => {
  const s = await demarrer()
  try {
    const r = await fetch(`${s.base}/api/films/lookup/5`, { headers: { 'X-Seance': '1' } })
    assert.equal(r.status, 200)
    const f = await r.json()
    assert.deepEqual([f.tmdbId, f.titre, f.annee, f.filmId], [5, 'Nosferatu le vampire', 1979, 0])
  } finally {
    s.fermer()
  }
})
