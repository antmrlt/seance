import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { creerTitres, sansAnnee } from '../serveur/titres.js'

test('titre seul : seule l’année du film part, jamais un nombre du titre', () => {
  assert.equal(sansAnnee('La Mule (2018).mkv', 2018), 'La Mule.mkv')
  assert.equal(sansAnnee('2012 (2009).mkv', 2009), '2012.mkv')
  assert.equal(sansAnnee('La Mule.mkv', 2018), null)
  assert.equal(sansAnnee('La Mule (2018) Bluray-1080p.mkv', 2018), null)
  assert.equal(sansAnnee('La Mule (2017).mkv', 2018), null)
})

/** Un Radarr qui relit le dossier, et devine mal la qualité comme le vrai. */
function monter(t, { format = '{Movie Title:FR} ({Release Year})', perdu = false, age = 3600_000 } = {}) {
  const dossier = mkdtempSync(join(tmpdir(), 'titres-'))
  t.after(() => rmSync(dossier, { recursive: true, force: true }))
  const nom = 'La Mule (2018).mkv'
  writeFileSync(join(dossier, nom), 'film')
  const fichier = (n, plus) => ({ id: 1, relativePath: n, path: join(dossier, n), dateAdded: new Date(Date.now() - age).toISOString(), quality: 'Bluray', sceneName: 'The.Mule.2018', ...plus })
  const film = { id: 10, year: 2018, hasFile: true, movieFile: fichier(nom) }
  const radarr = async (methode, chemin, corps) => {
    if (chemin === 'config/naming') return { renameMovies: true, standardMovieFormat: format }
    if (chemin === 'movie') return [film]
    if (chemin === 'movie/10') return film
    if (chemin === 'command') {
      const [n] = readdirSync(dossier).filter((x) => x.endsWith('.mkv'))
      film.movieFile = perdu && n !== nom ? undefined : fichier(n, { id: 2, quality: 'devinée', sceneName: undefined, releaseGroup: 'faux' })
      return { id: 5 }
    }
    if (chemin === 'command/5') return { status: 'completed' }
    if (methode === 'PUT' && chemin === 'moviefile/2') return (film.movieFile = corps)
    throw new Error(chemin)
  }
  const journal = join(dossier, 'journal.jsonl')
  return { dossier, film, journal, titres: creerTitres({ radarr, journal, admise: (c) => c }) }
}

test('titre seul : renommé, et Radarr garde la vraie qualité', async (t) => {
  const { dossier, film, titres } = monter(t)
  await titres.passer()
  assert.deepEqual(readdirSync(dossier), ['La Mule.mkv'])
  assert.deepEqual([film.movieFile.quality, film.movieFile.sceneName, film.movieFile.releaseGroup], ['Bluray', 'The.Mule.2018', ''])
})

test('titre seul : remis comme avant si Radarr ne retrouve pas le film', async (t) => {
  const { dossier, titres } = monter(t, { perdu: true })
  await titres.passer()
  await titres.passer()
  assert.deepEqual(readdirSync(dossier), ['La Mule (2018).mkv'])
})

test('titre seul : attend les sous-titres, et ne fait rien si la qualité est voulue', async (t) => {
  const a = monter(t)
  writeFileSync(a.journal, JSON.stringify({ date: new Date().toISOString(), filmId: 3, etat: 'debut' }) + '\n')
  const b = monter(t, { age: 5000 })
  const c = monter(t, { format: '{Movie Title} ({Release Year}) {Quality Full}' })
  for (const x of [a, b, c]) {
    await x.titres.passer()
    assert.ok(existsSync(join(x.dossier, 'La Mule (2018).mkv')))
  }
})
