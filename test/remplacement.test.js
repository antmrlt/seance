import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { INCRUSTES, memeVersion, plusLegere, versions } from '../serveur/modele.js'
import { demarrer } from './faux.js'

const appel = async (base, methode, chemin, corps) => {
  const r = await fetch(`${base}/api/${chemin}`, { method: methode, headers: { 'X-Seance': '1' }, body: corps && JSON.stringify(corps) })
  return { statut: r.status, corps: await r.json() }
}

test('versions : le fichier déjà là n’est pas un refus, les sous-titres incrustés sont signalés', () => {
  const r = (title, rejections) => ({ guid: title, title, rejected: Boolean(rejections), rejections })
  const v = versions([
    r('Film.2026.1080p.WEB-DL', ['Existing file meets cutoff: HDTV-1080p []', 'Existing file and the Quality profile does not allow upgrades']),
    r('Film 2026 CAM', ['Existing file meets cutoff: HDTV-1080p []', 'CAM is not wanted in profile']),
    r('Film.2026.1080p.KORSUB.WEB-DL'),
    r('Film.2026.HC.HDRip')
  ])
  const de = (t) => v.find((x) => x.titre === t)
  assert.equal(de('Film.2026.1080p.WEB-DL').refus, '')
  assert.equal(de('Film 2026 CAM').refus, 'Qualité exclue par ton profil')
  assert.equal(de('Film.2026.1080p.KORSUB.WEB-DL').incrustes, true)
  assert.equal(de('Film.2026.HC.HDRip').incrustes, true)
  for (const t of ['Film.2026.1080p.WEB-DL.DDP5.1', 'The.Hcp.Story.1080p', 'Film.HDR10.x265', 'Film.Subs.KINGDOM']) assert.equal(INCRUSTES.test(t), false, t)
  assert.equal(memeVersion('Film.2026.1080p-DUDU', 'Film 2026 1080p DUDU'), true)
  assert.equal(memeVersion('', ''), false)
  assert.equal(plusLegere([{ title: 'a.KORSUB', size: 1, protocol: 'usenet' }, { title: 'b', size: 2, protocol: 'usenet' }], () => 0).title, 'b')
})

test('changer de version : le rangement refusé par Radarr est imposé, une fois', async (t) => {
  const s = await demarrer()
  t.after(() => s.fermer())
  const film = s.d.films.find((x) => x.id === 2)
  await appel(s.base, 'POST', 'films/2/versions', { guid: 'guid-Nosferatu.1922.720p', indexerId: 1 })
  assert.equal(s.d.appels.findLast((a) => a.methode === 'PUT' && a.chemin === 'movie/2').corps.monitored, false)

  const imports = () => s.d.appels.filter((a) => a.corps?.name === 'ManualImport')
  s.d.file.push({ id: 90, movieId: 2, downloadId: 'ABC', title: 'x', status: 'downloading', trackedDownloadState: 'downloading', trackedDownloadStatus: 'ok' })
  await s.application.remplacements.verifier()
  assert.equal(imports().length, 0, 'rien tant que le téléchargement n’est pas refusé')

  Object.assign(s.d.file.at(-1), { status: 'completed', trackedDownloadState: 'importPending', trackedDownloadStatus: 'warning' })
  await s.application.remplacements.verifier()
  assert.deepEqual(imports()[0].corps.files, [{ path: 'C:\\dl\\film.mkv', quality: { q: 1 }, languages: [], releaseGroup: 'X', downloadId: 'ABC', movieId: film.id }])
  assert.equal(imports()[0].corps.importMode, 'auto')

  // Le temps que Radarr range : pas de second ordre.
  await s.application.remplacements.verifier()
  assert.equal(imports().length, 1)

  s.d.file.pop()
  await s.application.remplacements.verifier()
  await s.application.remplacements.verifier()
  assert.equal(imports().length, 1)
})

test('changer la version d’une saison qu’on a : chaque épisode reconnu est rangé', async (t) => {
  const s = await demarrer()
  t.after(() => s.fermer())
  const id = s.d.series[0].id
  assert.equal((await appel(s.base, 'POST', `series/${id}/versions`, { guid: 'g-petit', indexerId: 3, saison: 1 })).statut, 200)
  s.d.fileSeries.push({ id: 91, seriesId: id, seasonNumber: 1, downloadId: 'DEF', title: 'x', status: 'completed', trackedDownloadState: 'importBlocked', trackedDownloadStatus: 'warning' })
  await s.application.remplacements.verifier()
  const ordre = s.d.appels.find((a) => a.corps?.name === 'ManualImport')
  assert.deepEqual(ordre.corps.files, [{ path: 'C:\\dl\\e1.mkv', quality: { q: 1 }, languages: [], releaseGroup: 'X', downloadId: 'DEF', seriesId: id, episodeIds: [101] }])
})

test('un film jamais téléchargé n’est pas suivi comme un remplacement', async (t) => {
  const s = await demarrer()
  t.after(() => s.fermer())
  const id = s.d.films.find((x) => !x.hasFile).id
  await appel(s.base, 'POST', `films/${id}/versions`, { guid: 'guid-Nosferatu.1922.720p', indexerId: 1 })
  assert.ok(!s.d.appels.some((a) => a.methode === 'PUT' && a.chemin === `movie/${id}` && a.corps.monitored === false))
})

test('télécharger sur un autre appareil : la vidéo seule, en reprise, avec le code sur le réseau', async (t) => {
  const s = await demarrer()
  t.after(() => s.fermer())
  const dossier = join(s.config.media, 'films')
  mkdirSync(dossier, { recursive: true })
  writeFileSync(join(dossier, 'Été « 1 ».mkv'), '0123456789')
  writeFileSync(join(dossier, 'notes.txt'), 'secret')
  const film = s.d.films.find((x) => x.id === 2)
  film.movieFile.path = join(dossier, 'Été « 1 ».mkv')

  const tout = await fetch(`${s.base}/fichier/films/2`)
  assert.equal(tout.status, 200)
  assert.equal(await tout.text(), '0123456789')
  assert.match(tout.headers.get('content-disposition'), /^attachment; filename="_t_ _ 1 _\.mkv"; filename\*=UTF-8''%C3%89t%C3%A9/)

  const reprise = await fetch(`${s.base}/fichier/films/2`, { headers: { Range: 'bytes=4-' } })
  assert.equal(reprise.status, 206)
  assert.equal(reprise.headers.get('content-range'), 'bytes 4-9/10')
  assert.equal(await reprise.text(), '456789')
  assert.equal((await fetch(`${s.base}/fichier/films/2`, { headers: { Range: 'bytes=20-' } })).status, 416)
  assert.equal((await fetch(`${s.base}/fichier/films/2`, { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403)

  film.movieFile.path = join(dossier, 'notes.txt')
  assert.equal((await fetch(`${s.base}/fichier/films/2`)).status, 400)
  film.movieFile.path = join(dossier, '..', '..', 'ailleurs.mkv')
  assert.equal((await fetch(`${s.base}/fichier/films/2`)).status, 400)

  // Depuis le réseau : le code d'abord.
  film.movieFile.path = join(dossier, 'Été « 1 ».mkv')
  const { corps: a } = await appel(s.base, 'PUT', 'acces', { actif: true })
  assert.equal((await fetch(`${s.telephone}/fichier/films/2`)).status, 401)
  const c = await fetch(`${s.telephone}/api/connexion`, { method: 'POST', headers: { 'X-Seance': '1' }, body: JSON.stringify({ code: a.code }) })
  const loin = await fetch(`${s.telephone}/fichier/films/2`, { headers: { Cookie: c.headers.get('set-cookie').split(';')[0] } })
  assert.equal(await loin.text(), '0123456789')
})
