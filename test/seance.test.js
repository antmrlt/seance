import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { request } from 'node:http'
import { appendFileSync, writeFileSync } from 'node:fs'
import { demarrer } from './faux.js'
import { analyser, correspond, libelleEpisodes, motif, plusLegere, portee, secondes, textePortee, versions } from '../serveur/modele.js'
import { surveiller, texteDe } from '../serveur/notifications.js'
import { creerCoffre } from '../serveur/secret.js'

let s
before(async () => (s = await demarrer()))
after(() => s.fermer())

async function api(methode, chemin, corps) {
  const r = await fetch(`${s.base}/api/${chemin}`, { method: methode, headers: { 'X-Seance': '1' }, body: corps && JSON.stringify(corps) })
  return { statut: r.status, corps: await r.json() }
}
const brut = (chemin, headers) =>
  new Promise((ok) => request(`${s.base}${chemin}`, { headers }, (r) => ok(r.resume().statusCode)).end())
const dernier = (chemin) => s.d.appels.findLast((a) => a.chemin.startsWith(chemin))

test('un autre site ne peut pas piloter l’outil', async () => {
  assert.equal(await brut('/api/etat', {}), 403)
  assert.equal(await brut('/api/etat', { 'X-Seance': '1', Host: 'pirate.test' }), 403)
  assert.equal(await brut('/api/etat', { 'X-Seance': '1' }), 200)
  for (const c of ['/../package.json', '/%2e%2e/package.json', '/serveur/config.js', '/donnees/qbittorrent.secret']) assert.equal(await brut(c, {}), 404, c)
})

test('sans qBittorrent connecté, le suivi vient de Radarr et la clé ne sort pas', async () => {
  const { corps } = await api('GET', 'etat')
  assert.equal(corps.services.qbittorrent, 'deconnecte')
  const m = corps.telechargements.find((t) => t.id === 11)
  assert.equal(m.progression, 0.375)
  assert.equal(m.reste, 750)
  assert.equal(m.vitesse, null)
  assert.equal(corps.telechargements.find((t) => t.id === 12).message, 'Aucun fichier vidéo reconnu.')
  assert.ok(!JSON.stringify(corps).includes('cle-secrete'))
  assert.equal((await api('POST', 'vitesse', { limite: 5 })).statut, 409)
  assert.equal((await api('POST', 'menage', { hashes: ['c'.repeat(40)] })).statut, 409)
})

test('mot de passe refusé : message clair, puis connexion', async () => {
  const non = await api('POST', 'qbittorrent/connexion', { utilisateur: 'admin', motDePasse: 'faux' })
  assert.deepEqual([non.statut, non.corps.erreur], [400, 'Identifiant ou mot de passe refusé par qBittorrent.'])
  assert.equal((await api('POST', 'qbittorrent/connexion', { utilisateur: 'admin', motDePasse: 'bon' })).statut, 200)
  const { corps } = await api('GET', 'etat')
  assert.equal(corps.services.qbittorrent, 'ok')
  const m = corps.telechargements.find((t) => t.id === 11)
  assert.equal(m.progression, 0.42)
  assert.equal(m.reste, 900)
})

test('session qBittorrent expirée : reconnexion automatique', async () => {
  s.d.sid++
  assert.equal((await api('POST', 'vitesse', { limite: 1048576 })).statut, 200)
  assert.equal(dernier('transfer/setDownloadLimit').corps.limit, '1048576')
})

test('pause et reprise, avec les noms de qBittorrent 4 puis 5', async () => {
  const h = 'a'.repeat(40)
  await api('POST', `telechargements/${h}/pause`)
  assert.equal(dernier('torrents/').chemin, 'torrents/pause')
  s.d.version5 = true
  await api('POST', `telechargements/${h}/reprendre`)
  assert.deepEqual([dernier('torrents/').chemin, dernier('torrents/').corps.hashes], ['torrents/start', h])
  assert.equal((await api('POST', 'telechargements/all/pause')).statut, 404)
})

test('ménage : seulement ce qui est fini ET rangé par Radarr', async () => {
  const { corps } = await api('GET', 'etat')
  assert.deepEqual(corps.menage.elements.map((e) => e.nom), ['Night.1968'])
  const r = await api('POST', 'menage', { hashes: ['a', 'b', 'c', 'd'].map((x) => x.repeat(40)).concat('all') })
  assert.equal(r.corps.nombre, 1)
  assert.equal(dernier('torrents/delete').corps.hashes, 'c'.repeat(40))
})

test('films : état, sous-titres, ajout dans le bon dossier', async () => {
  writeFileSync(s.application.journal, `${JSON.stringify({ filmId: 2, etat: 'debut', date: new Date().toISOString() })}\n{coupé`)
  const { films } = (await api('GET', 'etat')).corps
  const par = Object.fromEntries(films.map((f) => [f.id, [f.etat, f.sousTitres?.etat]]))
  assert.deepEqual(par, { 1: ['pret', 'ok'], 2: ['pret', 'encours'], 3: ['introuvable', undefined], 4: ['telechargement', undefined], 5: ['attente', undefined], 6: ['telechargement', undefined] })
  const r = await api('GET', 'recherche?q=nosferatu')
  assert.deepEqual(r.corps.map((x) => x.filmId), [2, 0])
  assert.match(r.corps[0].affiche, /\/w342\//)
  await api('POST', 'films', { tmdbId: 5, profil: '4' })
  const a = dernier('movie').corps
  assert.deepEqual([a.qualityProfileId, a.addOptions.searchForMovie, a.monitored], [4, true, true])
  assert.ok(a.rootFolderPath.startsWith(s.config.films))
})

test('choisir une version : ajout sans recherche, liste triée, envoi de la version choisie', async () => {
  await api('POST', 'films', { tmdbId: 5, profil: '4', recherche: false })
  assert.equal(dernier('movie').corps.addOptions.searchForMovie, false)
  const { corps } = await api('GET', 'films/2/versions')
  assert.deepEqual(corps.map((v) => [v.titre, v.refus !== '']), [['Nosferatu.1922.720p', false], ['Nosferatu.1922.1080p.x265', false], ['Nosferatu.1922.MULTi.1080p', false], ['Nosferatu.1922.REMUX.2160p', true]])
  assert.deepEqual(corps[2].langues, ['French', 'English'])
  assert.deepEqual(corps.map((v) => v.resolution), [720, 1080, 1080, 2160])
  assert.equal((await api('POST', 'films/2/versions', { guid: '', indexerId: 1 })).statut, 400)
  assert.equal((await api('POST', 'films/2/versions', { guid: 'guid-x', indexerId: 1 })).statut, 200)
  assert.deepEqual(dernier('release').corps, { guid: 'guid-x', indexerId: 1 })
})

test('versions par source : vite, sans adresse secrète, et envoyées à Radarr même avant sa liste', async () => {
  const { corps, statut } = await api('GET', 'versions/apercu?titre=Nosferatu&annee=1922&source=1')
  assert.equal(statut, 200)
  assert.deepEqual(corps.map((v) => v.titre), ['Nosferatu.1922.MULTi.1080p.BluRay', 'Nosferatu 1922 1080p WEB-DL', 'Nosferatu.1922.HDCAM', 'Nosferatu.1922.REMUX.2160p'])
  assert.deepEqual([corps[0].resolution, corps[0].langues, corps[2].qualite], [1080, ['French', 'English'], 'Filmé en salle'])
  assert.ok(!JSON.stringify(corps).includes('apikey'))
  assert.equal((await api('GET', 'versions/apercu?source=1')).statut, 400)
  // Connue de Radarr (même identifiant) : envoi direct avec l'identifiant de source de Radarr.
  await api('POST', 'films/2/versions', { guid: 'guid-Nosferatu.1922.720p' })
  assert.deepEqual(dernier('release').corps, { guid: 'guid-Nosferatu.1922.720p', indexerId: 1 })
  // Inconnue de Radarr : reçue par Radarr, qui peut la refuser.
  assert.equal((await api('POST', 'films/2/versions', { guid: corps[1].guid })).statut, 200)
  const pousse = dernier('release/push').corps
  assert.deepEqual([pousse.title, pousse.movieId, pousse.imdbId], ['Nosferatu 1922 1080p WEB-DL', 2, 1002])
  const refus = await api('POST', 'films/2/versions', { guid: corps[2].guid })
  assert.deepEqual([refus.statut, refus.corps.erreur ?? refus.corps.message], [400, 'Radarr refuse cette version : Version filmée en salle.'])
  assert.equal((await api('POST', 'films/2/versions', { guid: 'inconnue' })).statut, 400)
})

test('le plus léger : la plus petite version acceptée et assez partagée, sinon recherche normale', async () => {
  const r = (title, size, plus) => ({ title, size: size * 1024 ** 3, seeders: 10, protocol: 'torrent', quality: { quality: { resolution: 1080 } }, ...plus })
  assert.equal(plusLegere([r('a', 9), r('b', 1.5), r('c', 0.3), r('d', 1.2, { seeders: 1 }), r('e', 1.1, { rejected: true })]).title, 'b')
  assert.equal(plusLegere([r('a', 0.2)]), null)
  s.d.appels.length = 0
  await api('POST', 'films', { tmdbId: 5, profil: '4', taille: 'leger' })
  assert.equal(dernier('movie').corps.addOptions.searchForMovie, false)
  for (let i = 0; i < 50 && !dernier('release'); i++) await new Promise((ok) => setTimeout(ok, 20))
  assert.deepEqual(dernier('release').corps, { guid: 'guid-Nosferatu.1922.1080p.x265', indexerId: 1 })
  await api('POST', 'films/3/chercher', {})
  assert.deepEqual(dernier('command').corps, { name: 'MoviesSearch', movieIds: [3] })
})

test('lire un nom de version', () => {
  assert.deepEqual(analyser('Film.2020.TRUEFRENCH.720p.WEBRip.x264'), { resolution: 720, origine: 'WEBRip', langues: ['French'], qualite: '720p WEBRip', vostfr: false })
  assert.equal(analyser('Film 2020 2160p UHD BluRay REMUX').qualite, '2160p Remux')
  // « MULTi » ne promet le français que si le nom n'annonce pas d'autres langues.
  assert.deepEqual(analyser('Eternity.2025.1080p.ITA-ENG.MULTI.WEBRip.x265.AAC').langues, ['Italian', 'English'])
  assert.deepEqual(analyser('Zootopia.2.2025.MULTi.1080p.WEB').langues, ['French', 'English'])
  assert.deepEqual(analyser('Film.2020.MULTi.VFF.ENG.ITA.1080p').langues, ['French', 'English'])
  assert.deepEqual(analyser('The.Italian.Job.2003.MULTi.1080p').langues, ['French', 'English'])
  assert.deepEqual(analyser('Dark.S01.MULTi.GERMAN.ENG.1080p').langues, ['German', 'English'])
  assert.deepEqual(analyser('Film.2020.MULTi.FR.SPA.1080p').langues, ['French', 'English'])
  assert.ok(correspond('Nosferatu.1922.1080p', ['Nosferatu'], 1922))
  assert.ok(!correspond('Nosferatu.the.Vampyre.1979', ['Nosferatu'], 1922))
  assert.ok(!correspond('The Lego Movie 2 2019', ['The Lego Movie'], 2014))
  assert.ok(correspond('Amelie.2001.MULTi', ['Amélie'], 2001))
  assert.equal(motif('Original Language (English) is wanted, but found French'), 'Ton profil veut la langue originale (anglais), celle-ci est en français')
  assert.equal(motif('Remux-2160p is not wanted in profile'), 'Qualité exclue par ton profil')
  assert.equal(motif('Motif inconnu'), 'Motif inconnu')
})

test('découverte : films absents de la bibliothèque, vérifiés sur les sources un par un', async () => {
  const premier = (await api('GET', 'decouverte')).corps
  assert.deepEqual(premier.map((f) => [f.titre, f.dispo.etat]), [['Nosferatu', 'attente'], ['Rien du tout', 'attente'], ['Bientôt', 'avenir']])
  assert.deepEqual(premier[0].listes, ['tendance'])
  let l = premier
  for (let i = 0; i < 100 && l.some((f) => f.dispo.etat === 'attente'); i++) {
    await new Promise((ok) => setTimeout(ok, 50))
    l = (await api('GET', 'decouverte')).corps
  }
  const [n, rien] = l
  assert.deepEqual([n.dispo.etat, n.dispo.resolution, n.dispo.francais, n.dispo.leger1080], ['ok', 2160, true, 2.1 * 1024 ** 3])
  assert.equal(rien.dispo.etat, 'absent')
})

test('renommer : titre et année, et titres français sur demande', async () => {
  assert.deepEqual((await api('GET', 'reglages/noms')).corps, { renommer: false, francais: false })
  s.d.appels.length = 0
  await api('PUT', 'reglages/noms', { renommer: true, francais: true })
  assert.equal(dernier('config/naming').corps.standardMovieFormat, '{Movie Title:FR} ({Release Year})')
  assert.equal(dernier('config/naming').corps.movieFolderFormat, '{Movie Title:FR} ({Release Year})')
  assert.equal(dernier('config/ui').corps.movieInfoLanguage, 2)
  for (let i = 0; i < 50 && !s.d.appels.some((a) => a.corps?.name === 'RenameMovie'); i++) await new Promise((ok) => setTimeout(ok, 20))
  const noms = s.d.appels.filter((a) => a.chemin === 'command').map((a) => a.corps.name)
  assert.deepEqual(noms, ['RefreshMovie', 'RenameMovie'])
  assert.ok(dernier('movie/editor').corps.moveFiles)
  assert.deepEqual(s.d.appels.find((a) => a.corps?.name === 'RenameMovie').corps.movieIds, [1, 2])
})

test('langue : un profil jumeau par langue, créé une fois, caché de la liste', async () => {
  assert.deepEqual((await api('GET', 'profils')).corps.map((p) => p.nom), ['Any', 'HD-1080p'])
  s.d.appels.length = 0
  await api('POST', 'films', { tmdbId: 5, profil: '4', langue: 'vf' })
  const cree = dernier('qualityprofile').corps
  assert.deepEqual([cree.name, cree.language, cree.id], ['HD-1080p · VF', { id: 2, name: 'French' }, undefined])
  assert.equal(dernier('movie').corps.qualityProfileId, 99)
  s.d.appels.length = 0
  await api('POST', 'films', { tmdbId: 5, profil: '4', langue: 'tous' })
  assert.equal(dernier('qualityprofile'), undefined)
  assert.equal(dernier('movie').corps.qualityProfileId, 7)
  await api('POST', 'films', { tmdbId: 5, profil: '4', langue: 'vo' })
  assert.equal(dernier('movie').corps.qualityProfileId, 4)
})

test('voir les versions sans rien ajouter : le film n’est ajouté qu’au choix, et retiré si Radarr refuse', async () => {
  const v = (await api('GET', 'versions/apercu?titre=Nosferatu&annee=1922&source=1')).corps
  s.d.appels.length = 0
  assert.equal((await api('POST', 'versions/choisir', { tmdbId: 5, profil: '4', guid: v[1].guid })).statut, 200)
  assert.equal(dernier('movie').corps.addOptions.searchForMovie, false)
  assert.equal(dernier('release/push').corps.title, 'Nosferatu 1922 1080p WEB-DL')
  s.d.appels.length = 0
  const refus = await api('POST', 'versions/choisir', { tmdbId: 5, profil: '4', guid: v[2].guid })
  assert.equal(refus.statut, 400)
  assert.equal(dernier('movie/99').methode, 'DELETE')
})

test('annuler un téléchargement arrête la recherche du film ; relancer la reprend', async () => {
  s.d.appels.length = 0
  await api('DELETE', 'telechargements/11?film=4')
  assert.equal(dernier('queue/11').methode, 'DELETE')
  assert.deepEqual([dernier('movie/4').methode, dernier('movie/4').corps.monitored], ['PUT', false])
  s.d.films[3].monitored = false
  s.d.file = s.d.file.filter((q) => q.movieId !== 4)
  assert.equal((await api('GET', 'etat')).corps.films.find((f) => f.id === 4).etat, 'arrete')
  s.d.appels.length = 0
  await api('POST', 'films/4/chercher', {})
  assert.deepEqual([dernier('movie/4').corps.monitored, dernier('command').corps.name], [true, 'MoviesSearch'])
})

test('séries : état de chacune, pack de saison regroupé en un seul téléchargement', async () => {
  const { corps } = await api('GET', 'etat')
  assert.equal(corps.services.sonarr, true)
  const etats = Object.fromEntries(corps.series.map((x) => [x.titre, x.etat]))
  assert.deepEqual(etats, { 'Twin Peaks': 'pret', 'Le Bureau des légendes': 'telechargement', Arrêtée: 'arrete' })
  assert.equal(corps.series.find((x) => x.titre === 'Twin Peaks').affiche, 'https://artworks.thetvdb.com/banners/posters/1.jpg')
  const t = corps.telechargements.filter((x) => x.type === 'serie')
  assert.equal(t.length, 1)
  assert.deepEqual([t[0].serieId, t[0].episode, t[0].titre], [2, 'Saison 2', 'Le Bureau des légendes'])
})

test('séries : nom de version, ce qu’elle couvre', () => {
  assert.deepEqual(portee('Show.S02E05.1080p'), { saisons: [2], episodes: [5] })
  assert.deepEqual(portee('Show S02E05E06 720p'), { saisons: [2], episodes: [5, 6] })
  assert.deepEqual(portee('Show.S01-S03.1080p'), { saisons: [1, 2, 3], episodes: [] })
  assert.deepEqual(portee('Show Season 4 Complete'), { saisons: [4], episodes: [] })
  assert.equal(portee('Show 2019 1080p'), null)
  assert.equal(textePortee(portee('Show.S02.1080p')), 'Saison 2 complète')
  assert.equal(libelleEpisodes([{ seasonNumber: 1, episodeNumber: 4 }]), 'S01E04')
  assert.equal(libelleEpisodes([{ seasonNumber: 1, episodeNumber: 5 }, { seasonNumber: 1, episodeNumber: 4 }]), 'S01E04-E05')
})

test('séries : recherche, ajout des seules saisons choisies, profil VF créé une fois', async () => {
  const r = (await api('GET', 'recherche/series?q=severance')).corps
  assert.equal(r.length, 2)
  assert.deepEqual(r[0].saisons.map((x) => x.numero), [1, 2])
  assert.equal(r[1].serieId, 1)
  assert.equal((await api('POST', 'series', { tvdbId: 371980, profil: 4, langue: 'vo', saisons: [] })).statut, 400)
  s.d.appels.length = 0
  assert.deepEqual((await api('POST', 'series', { tvdbId: 371980, profil: 4, langue: 'vf', saisons: [2] })).corps, { id: 77 })
  const format = dernier('customformat')
  assert.deepEqual([format.corps.name, format.corps.specifications[0].fields[0].value], ['Français (Séance)', 2])
  const profil = dernier('qualityprofile').corps
  assert.equal(profil.name, 'HD-1080p · VF')
  assert.deepEqual(profil.formatItems, [{ format: 3, name: 'x265', score: 10 }, { format: 5, name: 'Français (Séance)', score: 1000 }])
  assert.equal(profil.minFormatScore, 1000)
  const ajout = dernier('series').corps
  assert.deepEqual(ajout.seasons.map((x) => [x.seasonNumber, x.monitored]), [[0, false], [1, false], [2, true]])
  assert.deepEqual([ajout.qualityProfileId, ajout.monitorNewItems, ajout.addOptions.searchForMissingEpisodes], [9, 'all', true])
  assert.ok(ajout.rootFolderPath.endsWith('series\\'))
})

test('séries : versions d’une saison par source, puis choix qui ajoute la série avec cette saison', async () => {
  const v = (await api('GET', 'versions/apercu-serie?titre=Severance&saison=1&source=1')).corps
  assert.deepEqual(v.map((x) => x.titre), ['Severance.S01.1080p.WEB-DL', 'Severance S01E03 1080p', 'Severance.S01.CAM'])
  assert.deepEqual(v.map((x) => x.portee), ['Saison 1 complète', 'Épisode 3', 'Saison 1 complète'])
  assert.ok(!JSON.stringify(v).includes('cle-secrete'))
  s.d.appels.length = 0
  s.d.episodesCharges = false
  assert.equal((await api('POST', 'versions/choisir-serie', { tvdbId: 371980, profil: 4, langue: 'tous', saison: 1, guid: v[0].guid })).statut, 200)
  assert.equal(dernier('series').corps.addOptions.searchForMissingEpisodes, false)
  const push = dernier('release/push').corps
  assert.deepEqual([push.seriesId, push.title], [77, 'Severance.S01.1080p.WEB-DL'])
  s.d.appels.length = 0
  const refus = await api('POST', 'versions/choisir-serie', { tvdbId: 371980, profil: 4, langue: 'tous', saison: 1, guid: v[2].guid })
  assert.match(refus.corps.erreur, /Sonarr refuse cette version : Qualité exclue par ton profil/)
  assert.equal(dernier('series/77').methode, 'DELETE')
})

test('séries : versions jugées par Sonarr, le plus léger prend le plus petit pack crédible', async () => {
  const v = (await api('GET', 'series/2/versions?saison=1')).corps
  assert.deepEqual(v.map((x) => x.portee), ['Saison 1 complète', 'Saison 1 complète', 'Épisode 3'])
  assert.equal(v[0].source, 'Libre')
  s.d.appels.length = 0
  await api('POST', 'series/2/saisons/1/chercher', { taille: 'leger' })
  assert.deepEqual(dernier('release').corps, { guid: 'g-petit', indexerId: 3 })
  assert.deepEqual(dernier('episode/monitor').corps, { episodeIds: [101, 102, 103], monitored: true })
})

test('séries : épisodes de la fiche, annuler arrête seulement ces épisodes', async () => {
  const eps = (await api('GET', 'series/2/episodes')).corps
  assert.deepEqual(eps.filter((e) => e.saison === 2).map((e) => e.etat), ['ignore', 'manquant', 'avenir'])
  assert.equal(eps[0].etat, 'pret')
  s.d.appels.length = 0
  await api('DELETE', 'series/telechargements/31')
  assert.deepEqual(dernier('queue/bulk').corps, { ids: [30, 31, 32] })
  assert.deepEqual(dernier('episode/monitor').corps, { episodeIds: [205, 206, 207], monitored: false })
})

test('séries : un seul épisode, sans suivre sa saison', async () => {
  s.d.appels.length = 0
  assert.equal((await api('POST', 'series/3/episodes/201/chercher', {})).statut, 200)
  assert.deepEqual([dernier('series/3').corps.monitored, dernier('series/3').corps.seasons[0].monitored], [true, false])
  assert.deepEqual(dernier('episode/monitor').corps, { episodeIds: [201], monitored: true })
  assert.deepEqual(dernier('command').corps, { name: 'EpisodeSearch', episodeIds: [201] })
  await api('POST', 'series/2/episodes/203/chercher', { taille: 'leger' })
  assert.deepEqual(dernier('release').corps, { guid: 'g-ep', indexerId: 3 }, 'jamais un pack entier')
  await api('PUT', 'series/2/episodes/203', { suivi: false })
  assert.deepEqual(dernier('episode/monitor').corps, { episodeIds: [203], monitored: false })
  assert.equal((await api('POST', 'series/2/episodes/999/chercher', {})).statut, 404)
})

test('séries : ajouter une série pour un seul épisode, une fois que Sonarr l’a chargée', async () => {
  s.d.appels.length = 0
  s.d.episodesCharges = false
  s.d.commandes = [[{ name: 'RefreshSeries', status: 'started', body: { seriesIds: [77] } }]]
  const ajout = { tvdbId: 371980, profil: 4, langue: 'tous' }
  const r = await api('POST', 'series', { ...ajout, episodes: [{ saison: 1, numero: 2 }] })
  assert.deepEqual(r.corps, { id: 77, episodes: [102] })
  assert.equal(s.d.commandes.length, 0, 'attend la fin du chargement')
  const serie = s.d.appels.find((a) => a.chemin === 'series').corps
  assert.deepEqual([serie.monitored, serie.monitorNewItems, serie.addOptions.searchForMissingEpisodes, serie.seasons.some((x) => x.monitored)], [true, 'none', false, false])
  assert.deepEqual(dernier('episode/monitor').corps, { episodeIds: [102], monitored: true })
  assert.deepEqual(dernier('command').corps, { name: 'EpisodeSearch', episodeIds: [102] })
  for (const episodes of [[], 'x', [{ saison: 1 }]]) assert.equal((await api('POST', 'series', { ...ajout, episodes })).statut, 400)
  assert.equal((await api('POST', 'series', { ...ajout, episodes: [{ saison: 9, numero: 9 }] })).statut, 404)
  assert.equal(dernier('series/77').methode, 'DELETE', 'rien ne reste si l’épisode n’existe pas')
})

test('séries : choisir la version d’un épisode ne suit que lui', async () => {
  const v = (await api('GET', 'versions/apercu-serie?titre=Severance&saison=1&source=1')).corps.find((x) => x.portee === 'Épisode 3')
  s.d.appels.length = 0
  assert.equal((await api('POST', 'versions/choisir-serie', { tvdbId: 371980, profil: 4, langue: 'tous', saison: 1, guid: v.guid })).statut, 200)
  assert.equal(s.d.appels.find((a) => a.chemin === 'series').corps.seasons.some((x) => x.monitored), false)
  assert.deepEqual(dernier('episode/monitor').corps, { episodeIds: [103], monitored: true })
  s.d.appels.length = 0
  await api('POST', 'series/2/versions', { guid: 'g-ep', indexerId: 3, saison: 1 })
  assert.deepEqual(dernier('episode/monitor').corps, { episodeIds: [103], monitored: true })
})

test('séries : les versions d’un épisode, sans les packs, et le choix ne suit que lui', async () => {
  const v = (await api('GET', 'versions/apercu-serie?titre=Severance&saison=1&episode=3&source=1')).corps
  assert.deepEqual(v.map((x) => x.portee), ['Épisode 3'])
  assert.deepEqual((await api('GET', 'versions/apercu-serie?titre=Severance&saison=1&episode=2&source=1')).corps, [])
  s.d.appels.length = 0
  assert.deepEqual((await api('GET', 'series/2/versions?saison=1&episode=103')).corps.map((x) => x.guid), ['g-ep'])
  assert.equal((await api('GET', 'series/2/versions?saison=1&episode=999')).statut, 404)
  assert.equal((await api('POST', 'series/2/versions', { guid: 'g-ep', indexerId: 3, saison: 1, episode: 103 })).statut, 200)
  assert.deepEqual(dernier('episode/monitor').corps, { episodeIds: [103], monitored: true })
  await api('POST', 'series/2/versions', { guid: 'inconnue', indexerId: 3, saison: 1, episode: 102 })
  assert.deepEqual(dernier('episode/monitor').corps, { episodeIds: [102], monitored: true }, 'sans rien savoir de la version : cet épisode, pas la saison')
  assert.equal((await api('POST', 'series/2/versions', { guid: 'g-ep', indexerId: 3, episode: 999 })).statut, 404)
})

test('séries : découverte d’après le programme, sans les séries déjà là ni les talk-shows', async () => {
  let l = (await api('GET', 'decouverte/series')).corps
  assert.deepEqual(l.map((x) => x.titre), ['Severance', 'Rien du tout'])
  assert.deepEqual([l[0].saison, l[0].listes[0], l[0].resume], [2, 'moment', 'Des employés.'])
  for (let i = 0; i < 50 && l.some((x) => x.dispo.etat === 'attente'); i++) {
    await new Promise((ok) => setTimeout(ok, 100))
    l = (await api('GET', 'decouverte/series')).corps
  }
  assert.deepEqual([l[0].dispo.etat, l[0].dispo.resolution, l[0].dispo.leger1080], ['ok', 720, null], 'seule la saison 2 compte : une 720p')
  assert.equal(l[1].dispo.etat, 'absent')
})

test('sans Sonarr : les films marchent, les séries disent pourquoi', async () => {
  s.d.sonarrEteint = true
  const { corps } = await api('GET', 'etat')
  assert.equal(corps.services.sonarr, false)
  assert.equal(corps.series, null)
  assert.ok(corps.films.length > 0)
  assert.match((await api('GET', 'recherche/series?q=x')).corps.erreur, /^Sonarr/)
  s.d.sonarrEteint = false
})

test('versions : une refusée sans motif reçoit un motif lisible', () => {
  assert.equal(versions([{ guid: 'a', indexerId: 1, rejected: true }])[0].refus, 'Refusée par les réglages de qualité.')
})

test('supprimer un film ne touche aux fichiers que sur demande', async () => {
  await api('DELETE', 'films/3?fichiers=non')
  assert.match(dernier('movie/3').chemin, /deleteFiles=false/)
  await api('DELETE', 'films/3?fichiers=oui')
  assert.match(dernier('movie/3').chemin, /deleteFiles=true/)
})

test('un fichier hors du dossier des films n’est pas traité', async () => {
  assert.equal((await api('GET', 'films/2/pistes')).statut, 400)
  assert.equal((await api('POST', 'films/3/ouvrir')).statut, 400)
})

test('ajout d’une source : champs utiles, valeurs par défaut, erreur de Prowlarr', async () => {
  const { corps } = await api('GET', 'sources/catalogue/0')
  assert.deepEqual(corps.champs.map((c) => c.nom), ['baseUrl', 'cle', 'tri', 'info'])
  assert.equal(corps.champs[3].aide, 'Lis x')
  const non = await api('POST', 'sources', { n: 0, valeurs: {} })
  assert.deepEqual([non.statut, non.corps.erreur], [400, 'Prowlarr : Clé refusée.'])
  assert.equal((await api('POST', 'sources', { n: 0, valeurs: { cle: 'k', tri: 0, secret: 'modifié' } })).statut, 200)
  const envoi = Object.fromEntries(dernier('indexer').corps.fields.map((f) => [f.name, f.value]))
  assert.deepEqual([envoi.baseUrl, envoi.cle, envoi.tri, envoi.secret], ['https://exemple.test/', 'k', 0, 'garde'])
})

test('notifications : seulement les nouveautés, une fois chacune', async () => {
  const j = s.application.journal
  writeFileSync(j, '{"filmId":1,"etat":"merged","synchro":0.9}\n')
  const recus = []
  const v = surveiller(j, async (e) => `film ${e.filmId}`, (t, x) => recus.push([t, x]), 3600_000)
  await v.premiere
  appendFileSync(j, '{"filmId":2,"etat":"debut"}\n{"filmId":2,"etat":"merged","synchro":0.86}\n')
  await v.passe()
  await v.passe()
  v.arreter()
  assert.deepEqual(recus, [['film 2', texteDe({ etat: 'merged', synchro: 0.86 })]])
})

test('durées de Radarr', () => {
  assert.deepEqual(['00:12:30', '1.02:00:00', '', undefined].map(secondes), [750, 93600, null, null])
})

test('coffre : illisible en clair, relisible par ce compte', { skip: process.platform !== 'win32' }, async () => {
  const c = creerCoffre(`${s.config.media}/x/secret`)
  assert.equal(await c.lire(), null)
  await c.ecrire({ utilisateur: 'admin', motDePasse: 'é"$x' })
  const { readFileSync } = await import('node:fs')
  assert.ok(!Buffer.from(readFileSync(`${s.config.media}/x/secret`, 'utf8'), 'base64').toString('latin1').includes('admin'))
  assert.deepEqual(await c.lire(), { utilisateur: 'admin', motDePasse: 'é"$x' })
})

test('versions : l’actuelle reste reconnue quand le fichier a été renommé', async (t) => {
  const f = s.d.films.find((x) => x.id === 1)
  const avant = f.movieFile
  t.after(() => ((f.movieFile = avant), delete s.d.rangements))
  f.movieFile = { ...avant, sceneName: undefined }
  s.d.rangements = [
    { date: '2026-01-01T00:00:00Z', sourceTitle: 'Nosferatu.1922.720p' },
    { date: '2026-02-01T00:00:00Z', sourceTitle: 'Nosferatu 1922 1080p x265' }
  ]
  const { corps } = await api('GET', 'films/1/versions')
  assert.equal(corps.filter((v) => v.actuelle).length, 1)
  assert.match(corps.find((v) => v.actuelle).titre ?? corps.find((v) => v.actuelle).title, /1080p.x265/)
})

test('regarder : une lecture inconnue ne sert rien, et l’état dit si ffmpeg est là', async () => {
  const id = 'a'.repeat(32)
  assert.equal(await brut(`/flux/${id}/index.m3u8`, {}), 404)
  assert.equal(await brut(`/flux/${id}/../../package.json`, {}), 404)
  assert.equal((await api('GET', `lecture/${id}`)).statut, 404)
  assert.equal(typeof (await api('GET', 'etat')).corps.regarder, 'boolean')
})
