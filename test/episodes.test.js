// « Regarder maintenant » pour les séries : la version d'un épisode, son fichier dans un pack, ses morceaux, l'épisode suivant.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { verifierDroit } from '../serveur/droits.js'
import { chercherPack, choisirEpisode, episodeSuivant, fichierEpisode, fichierFilm, octetsPrets, partFichier, placerFichiers, plagePieces } from '../serveur/lecture.js'

const Go = 1024 ** 3
const Mo = 1024 ** 2
/** Une version comme Sonarr la juge : saison, épisodes, pack ou non. */
const v = (title, seeders, size, plus) => ({ guid: title, indexerId: 1, title, size, seeders, protocol: 'torrent', rejected: false, seasonNumber: 1, ...plus })
const ep = (n, seeders, size = 1.2 * Go, plus) => v(`Show.S01E${String(n).padStart(2, '0')}.1080p.WEB.x264`, seeders, size, { episodeNumbers: [n], fullSeason: false, ...plus })
const pack = (seeders, size = 12 * Go, plus) => v('Show.S01.1080p.WEB.x264', seeders, size, { fullSeason: true, ...plus })
const regle = { saison: 1, episode: 3, duree: 50, episodes: 10 }

test('épisode : un épisode seul bien partagé passe avant le pack de la saison', () => {
  assert.equal(choisirEpisode([pack(40), ep(3, 12)], regle).title, 'Show.S01E03.1080p.WEB.x264')
  assert.equal(chercherPack(ep(3, 12)), false, 'assez partagé : inutile de chercher les packs')
})

test('épisode : trop peu de sources pour l’épisode seul, le pack l’emporte', () => {
  const choix = choisirEpisode([ep(3, 2), pack(40)], regle)
  assert.equal(choix.fullSeason, true)
  assert.equal(chercherPack(ep(3, 2)), true)
  assert.equal(chercherPack(null), true)
  assert.equal(chercherPack(pack(40)), false)
})

test('épisode : seules comptent les versions qui contiennent cet épisode', () => {
  const autres = [
    ep(4, 90),
    pack(90, 12 * Go, { seasonNumber: 2, title: 'Show.S02.1080p.WEB.x264' }),
    ep(3, 90, 1.2 * Go, { rejected: true }),
    ep(3, 90, 1.2 * Go, { protocol: 'usenet' }),
    ep(3, 90, 1.2 * Go, { title: 'Show.S01E03.HDCAM.x264' })
  ]
  assert.equal(choisirEpisode(autres, regle), null)
  // Un fichier double (S01E02E03) contient l'épisode 3.
  const double = v('Show.S01E02E03.1080p.x264', 20, 2.4 * Go, { episodeNumbers: [2, 3], fullSeason: false })
  assert.equal(choisirEpisode([...autres, double], regle).title, 'Show.S01E02E03.1080p.x264')
  // Sans numéros donnés par Sonarr, le nom suffit.
  assert.equal(choisirEpisode([v('Show.S01E03.720p.x264', 9, 0.7 * Go)], regle).title, 'Show.S01E03.720p.x264')
})

test('épisode : un pack au débit démesuré (remux 4K) ne passe pas devant un pack raisonnable', () => {
  const lourd = pack(80, 90 * Go, { title: 'Show.S01.2160p.REMUX.HEVC' })
  assert.equal(choisirEpisode([lourd, pack(20, 14 * Go)], regle).title, 'Show.S01.1080p.WEB.x264')
})

test('pack : le fichier de l’épisode, sans extraits ni bonus', () => {
  const fichiers = [
    { name: 'Show.S01/Show.S01E01.1080p.mkv', size: 2 * Go },
    { name: 'Show.S01/Show.S01E02E03.1080p.mkv', size: 4 * Go },
    { name: 'Show.S01/Sample/show.s01e02.sample.mkv', size: 50 * Mo },
    { name: 'Show.S01/Show.S01E04.1080p.sample.mkv', size: 60 * Mo },
    { name: 'Show.S01/Featurettes/Making.of.mkv', size: 3 * Go },
    { name: 'Show.S01/Show.S01E04.1080p.mkv', size: 2 * Go },
    { name: 'Show.S01/Show.S01E01.1080p.srt', size: 80_000 }
  ]
  assert.equal(fichierEpisode(fichiers, 1, 1).name, 'Show.S01/Show.S01E01.1080p.mkv')
  assert.equal(fichierEpisode(fichiers, 1, 2).name, 'Show.S01/Show.S01E02E03.1080p.mkv')
  assert.equal(fichierEpisode(fichiers, 1, 3).name, 'Show.S01/Show.S01E02E03.1080p.mkv', 'S01E02E03 couvre les deux')
  assert.equal(fichierEpisode(fichiers, 1, 4).name, 'Show.S01/Show.S01E04.1080p.mkv', 'pas l’extrait')
  assert.equal(fichierEpisode(fichiers, 1, 5), null, 'absent du pack')
  assert.equal(fichierEpisode(fichiers, 2, 1), null, 'une autre saison')
  // Un film, lui, prend sa plus grosse vidéo, bonus compris.
  assert.equal(fichierFilm(fichiers).name, 'Show.S01/Show.S01E02E03.1080p.mkv')
})

test('pack : autres écritures, une série nommée « Extras », un épisode seul au nom libre', () => {
  assert.equal(fichierEpisode([{ name: 'Show/show.1x02.mkv', size: 1 }, { name: 'Show/show.1x03.mkv', size: 1 }], 1, 3).name, 'Show/show.1x03.mkv')
  assert.equal(fichierEpisode([{ name: 'Show.S01/Show.S01E02-E03.mkv', size: 1 }], 1, 3).name, 'Show.S01/Show.S01E02-E03.mkv')
  assert.equal(fichierEpisode([{ name: 'Extras.S01/Extras.S01E02.mkv', size: 1 }, { name: 'Extras.S01/Extras/Bonus.mkv', size: 9 }], 1, 2).name, 'Extras.S01/Extras.S01E02.mkv')
  assert.equal(fichierEpisode([{ name: 'Show.S01E05.1080p/abc-1080p.mkv', size: 900 * Mo }, { name: 'Show.S01E05.1080p/abc-sample.mkv', size: 20 * Mo }, { name: 'Show.S01E05.1080p/abc.nfo', size: 1 }], 1, 5).name, 'Show.S01E05.1080p/abc-1080p.mkv')
  assert.equal(fichierEpisode([{ name: 'a.mkv', size: 1 }, { name: 'b.mkv', size: 1 }], 1, 5), null, 'deux vidéos sans numéro : on ne devine pas')
  assert.equal(fichierEpisode([{ name: 'Show.S01E02.1080p.WEB.x264.mkv', size: 1 }], 1, 2).name, 'Show.S01E02.1080p.WEB.x264.mkv', 'un torrent d’un seul fichier')
})

test('pack : la place d’un épisode dans le torrent dit quels morceaux le contiennent', () => {
  const places = placerFichiers(
    [
      { index: 2, name: 'S/S01E02.mkv', size: 2 * Mo },
      { index: 0, name: 'S/lisez-moi.txt', size: 100 },
      { index: 1, name: 'S/S01E01.mkv', size: 3.5 * Mo }
    ],
    Mo
  )
  assert.deepEqual(places.map((f) => [f.index, f.decalage]), [[0, 0], [1, 100], [2, 100 + 3.5 * Mo]])
  const e2 = fichierEpisode(places, 1, 2)
  const info = { decalage: e2.decalage, taille: e2.size, taillePiece: Mo }
  assert.deepEqual(plagePieces(0, e2.size - 1, info), [3, 5])
  const etats = [2, 2, 2, 2, 0, 0]
  // Le morceau 3 couvre la fin de l'épisode 1 et le début de l'épisode 2.
  assert.equal(octetsPrets(etats, info, 0), 4 * Mo - (100 + 3.5 * Mo))
  assert.equal(partFichier(etats, info), 1 / 3)
  assert.equal(partFichier([2, 2, 2, 2, 2, 2], info), 1)
  // Torrent v2 : chaque fichier commence au début d'un morceau, d'après piece_range.
  const v2 = placerFichiers([{ index: 0, name: 'a.mkv', size: 1.5 * Mo, piece_range: [0, 1] }, { index: 1, name: 'b.mkv', size: Mo, piece_range: [2, 2] }], Mo)
  assert.equal(v2[1].decalage, 2 * Mo)
})

test('suivant : l’épisode d’après, la saison suivante après le dernier, jamais un épisode pas encore diffusé', () => {
  const passe = '2020-01-01T00:00:00Z'
  const futur = '2099-01-01T00:00:00Z'
  const eps = [
    { id: 1, seasonNumber: 1, episodeNumber: 2, airDateUtc: passe },
    { id: 0, seasonNumber: 0, episodeNumber: 1, airDateUtc: passe },
    { id: 2, seasonNumber: 1, episodeNumber: 3, airDateUtc: passe },
    { id: 3, seasonNumber: 2, episodeNumber: 1, airDateUtc: passe },
    { id: 4, seasonNumber: 2, episodeNumber: 2, airDateUtc: futur },
    { id: 5, seasonNumber: 1, episodeNumber: 1, airDateUtc: passe }
  ]
  assert.equal(episodeSuivant(eps, { id: 5 }).id, 1)
  assert.equal(episodeSuivant(eps, { id: 2 }).id, 3, 'S01E03 → S02E01')
  assert.equal(episodeSuivant(eps, { id: 3 }), null, 'pas encore diffusé')
  assert.equal(episodeSuivant(eps.map((e) => (e.id === 4 ? { ...e, hasFile: true } : e)), { id: 3 }).id, 4, 'sauf s’il est déjà là')
  assert.equal(episodeSuivant(eps, { id: 0 }), null, 'les épisodes spéciaux n’enchaînent pas')
  assert.equal(episodeSuivant(eps, { id: 4 }), null, 'le dernier')
})

test('droits : chacun peut regarder un épisode, préparer le suivant, regarder une série pas encore ajoutée', async () => {
  const u = { id: 'x', admin: false, droit: 'serveur' }
  const outils = { gerable: () => false, titreDe: async () => 0 }
  for (const r of ['series/3/episodes/40/regarder', 'series/3/episodes/41/precharger', 'versions/regarder-serie', `lecture/${'a'.repeat(32)}/garder`]) await verifierDroit(u, 'POST', r, null, outils)
  await assert.rejects(verifierDroit(u, 'POST', 'series/3/versions', null, outils), /administrateur/)
})
