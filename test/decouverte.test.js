import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { demarrer } from './faux.js'
import { recherches } from '../serveur/decouverte.js'
import { analyser, disponibilite, dispoSerie, identite, reconnaitre } from '../serveur/modele.js'
import { composer, definitions, fusionner, genresDe } from '../app/src/suggestions.js'

let s
before(async () => (s = await demarrer()))
after(() => s.fermer())

const api = async (chemin) => (await fetch(`${s.base}/api/${chemin}`, { headers: { 'X-Seance': '1' } })).json()

test('un nom de version dit son titre et son année, ou rien', () => {
  const lu = (nom, type = 'film') => identite(nom, type) && [identite(nom, type).noms[0], identite(nom, type).annee]
  assert.deepEqual(lu('Zootopia.2.2025.MULTi.1080p.WEB'), ['Zootopia 2', 2025])
  assert.deepEqual(lu('[ www.CpasBien.cm ] Amelie.2001.FRENCH.DVDRip'), ['Amelie', 2001])
  assert.deepEqual(lu('www.Torrent9.xx - 2001 A Space Odyssey (1968) 1080p'), ['2001 A Space Odyssey', 1968])
  assert.deepEqual(lu('1917.2019.2160p'), ['1917', 2019])
  assert.equal(lu('Sans.annee.1080p'), null)
  assert.equal(lu('Film.XXX.2024'), null)
  assert.deepEqual(lu('[Groupe] Blue Box S01E05 1080p', 'serie'), ['Blue Box', 0])
  assert.deepEqual(lu('Black Sails (2014) Saison 2 COMPLETE', 'serie'), ['Black Sails', 2014])
  assert.equal(lu('One Piece - 1100 [1080p]', 'serie'), null)
})

test('seul un titre identique est reconnu : une réponse approchante ne suffit pas', () => {
  const r = [{ title: 'HP', year: 2018 }, { title: 'Bluey', year: 1976, ratings: { votes: 3 } }, { title: 'Bluey (2018)', year: 2018, ratings: { votes: 900 } }, { title: 'La Guerre des Rose', originalTitle: 'The Roses', year: 2025 }]
  assert.equal(reconnaitre(r, ['HPI'], 0), null)
  assert.equal(reconnaitre(r, ['Bluey'], 0).year, 2018)
  assert.equal(reconnaitre(r, ['The Roses'], 2025).title, 'La Guerre des Rose')
  assert.equal(reconnaitre(r, ['The Roses'], 1989), null)
})

test('série : la saison la plus récente en français, sinon la plus récente', () => {
  const v = (title) => ({ title, size: 5e9, seeders: 9 })
  assert.equal(dispoSerie([v('A.S01.MULTi.1080p'), v('A.S03.1080p')]).saison, 1)
  assert.equal(dispoSerie([v('A.S01.1080p'), v('A.S03.1080p')]).saison, 3)
  assert.equal(dispoSerie([v('A.1080p')]), null)
})

test('découverte par les sources : ce qui est disponible, reconnu et pas déjà là', async () => {
  let r = await api('decouverte/sources')
  assert.ok(r.avancement, 'la page s’affiche sans attendre la fin de l’exploration')
  for (let i = 0; i < 200 && r.avancement; i++) {
    await new Promise((ok) => setTimeout(ok, 50))
    r = await api('decouverte/sources')
  }
  assert.equal(r.avancement, null)
  const titres = r.titres.map((t) => t.titre)
  // Ni la bibliothèque (Nosferatu, Twin Peaks), ni le film pas sorti, ni le nom qu'on ne reconnaît pas.
  assert.deepEqual([...titres].sort(), ['Dark', 'Le Samouraï', 'Paprika', 'Severance', 'Stalker'])
  const de = (t) => r.titres.find((x) => x.titre === t)
  assert.deepEqual([de('Paprika').dispo.resolution, de('Paprika').dispo.francais, de('Stalker').dispo.francais, de('Le Samouraï').dispo.francais], [1080, true, false, true])
  assert.deepEqual([de('Dark').type, de('Dark').saison, de('Dark').dispo.francais], ['serie', 1, true])
  assert.ok(!JSON.stringify(r).includes('cle-secrete'))
  // Rien de neuf : la liste n'est pas renvoyée, et les sources ne sont pas réinterrogées.
  const encore = await api(`decouverte/sources?v=${r.version}`)
  assert.deepEqual([encore.titres, encore.avancement], [null, null])
})

test('genres : une trentaine ramenée à huit familles', () => {
  assert.deepEqual(genresDe({ genres: ['Crime', 'Thriller', 'Mystery', 'Food'] }), ['policier et thriller'])
  assert.deepEqual(genresDe({ genres: ['Anime', 'Animation', 'Fantasy'] }), ['animation', 'science-fiction et fantastique'])
  assert.equal(definitions(2026).filter((d) => d.cle.startsWith('genre-')).length, 8)
})

test('page : un titre des deux côtés garde sa rangée avec la meilleure disponibilité, et n’apparaît qu’une fois', () => {
  const film = (tmdbId, plus) => ({ tmdbId, listes: [], genres: ['Drama'], annee: 1970, votes: 1000 - tmdbId, note: 6, dispo: { etat: 'ok', francais: false }, ...plus })
  const l = fusionner([film(1, { listes: ['tendance'], dispo: { etat: 'absent' } })], [film(1, { dispo: { etat: 'ok', francais: true } }), ...Array.from({ length: 80 }, (_, i) => film(i + 2))])
  assert.equal(l.length, 81)
  assert.deepEqual([l[0].listes, l[0].dispo.francais], [['tendance'], true])
  const rangees = composer(l, 24, 2026)
  assert.deepEqual(rangees.map((r) => r.cle), ['tendance', 'classiques', 'genre-drame', 'reste'])
  const vus = rangees.flatMap((r) => r.titres.map((t) => t.tmdbId))
  assert.equal(new Set(vus).size, vus.length)
  assert.equal(rangees[1].titres.length, 24)
  assert.equal(rangees[1].total, 81, '« Tout voir » reprend tout ce qui correspond')
})

test('langues : ce que dit le nom d’une version, et la langue du film quand il ne dit rien', () => {
  const l = (t) => analyser(t).langues
  assert.deepEqual([l('Film.2020.GERMAN.1080p.WEB'), l('Film 2020 Castellano 1080p'), l('Film.2020.ITA.ENG.1080p')], [['German'], ['Spanish'], ['English', 'Italian']])
  assert.deepEqual([l('The.Good.German.2006.1080p'), l('Film.2020.1080p.WEB.ESP.SUB'), l('Film.2020.1080p.Subs.Eng.Esp')], [[], [], []])
  const d = (titre, originale) => disponibilite([{ title: titre, size: 4 * 1024 ** 3, seeders: 9 }], undefined, originale).langues
  assert.deepEqual([d('Film.2020.1080p', 'English'), d('Film.2020.1080p', 'Korean'), d('Film.2020.MULTi.1080p', 'Spanish'), d('Film.2020.GERMAN.1080p', 'English')], [['en'], [], ['es'], ['de']])
  const q = (langues) => recherches(2026, langues).map((r) => r.q)
  assert.ok(!q([]).includes('GERMAN') && q(['de']).includes('GERMAN') && !q(['de']).includes('SPANISH'))
})
