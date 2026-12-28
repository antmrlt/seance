// Plusieurs comptes : qui entre, ce qu'il peut faire, et ce qui est supprimé du serveur une fois envoyé.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { demarrer } from './faux.js'

const MDP = 'une phrase assez longue 42 é'
const MDP2 = 'un autre secret bien long 7'
const PAYSAGE = 'c'.repeat(40)

/** Un navigateur qui garde ses cookies. */
function navigateur(base) {
  const biscuits = new Map()
  const brut = async (methode, chemin, corps, entetes = {}) => {
    const r = await fetch(`${base}${chemin}`, { method: methode, headers: { 'X-Seance': '1', ...(biscuits.size && { Cookie: [...biscuits].map(([k, v]) => `${k}=${v}`).join('; ') }), ...entetes }, body: corps && JSON.stringify(corps) })
    for (const c of r.headers.getSetCookie()) {
      const [, nom, valeur] = /^([^=]+)=([^;]*)/.exec(c)
      biscuits.set(nom, valeur)
    }
    return r
  }
  return { brut, biscuits, appel: async (m, c, corps) => { const r = await brut(m, `/api/${c}`, corps); return { statut: r.status, corps: await r.json() } } }
}
async function monde(t, options = {}) {
  const s = await demarrer({ docker: { jellyfin: false }, ...options, compte: { appareilPossible: true, ...options.compte } })
  t.after(() => s.fermer())
  const chef = navigateur(s.base)
  assert.equal((await chef.appel('POST', 'compte/creer', { nom: 'Antoine', motDePasse: MDP })).statut, 200)
  const membre = async (nom, droit) => {
    const r = await chef.appel('POST', 'comptes', { nom, motDePasse: MDP2, droit })
    assert.equal(r.statut, 200, JSON.stringify(r.corps))
    const n = navigateur(s.base)
    assert.equal((await n.appel('POST', 'session/ouvrir', { nom: nom.toUpperCase(), motDePasse: MDP2 })).statut, 200)
    return n
  }
  const supprime = (motif) => s.d.appels.some((a) => a.methode === 'DELETE' && motif.test(a.chemin))
  /** Le temps passe, puis le ménage. */
  const plusTard = async () => {
    const vrai = Date.now
    Date.now = () => vrai() + 10 * 60_000
    try {
      await s.application.demandes.passe()
    } finally {
      Date.now = vrai
    }
  }
  return { s, chef, membre, supprime, plusTard }
}

test('le premier compte est administrateur, il ajoute les autres', async (t) => {
  const { s, chef, membre } = await monde(t)
  assert.deepEqual((await chef.appel('GET', 'etat')).corps.utilisateur, { nom: 'Antoine', admin: true, droit: 'serveur' })
  const lea = await membre('Léa', 'serveur')
  assert.equal((await chef.appel('POST', 'comptes', { nom: 'LÉA', motDePasse: MDP2, droit: 'serveur' })).statut, 409)
  assert.equal((await chef.appel('POST', 'comptes', { nom: 'x', motDePasse: MDP2, droit: 'serveur' })).statut, 400)
  assert.equal((await chef.appel('POST', 'comptes', { nom: 'Bob', motDePasse: MDP2, droit: 'admin' })).statut, 400)

  const inconnu = navigateur(s.base)
  const [a, b] = [await inconnu.appel('POST', 'session/ouvrir', { nom: 'personne', motDePasse: MDP2 }), await inconnu.appel('POST', 'session/ouvrir', { nom: 'Léa', motDePasse: 'faux mot de passe' })]
  assert.deepEqual([a.statut, a.corps], [b.statut, b.corps], 'la réponse ne dit pas si le nom existe')
  assert.equal(a.statut, 401)

  // Chacun ne voit que ce qui le concerne.
  const compte = (await lea.appel('GET', 'compte')).corps
  assert.deepEqual([compte.nom, compte.admin, compte.sessions.length], ['Léa', false, 1])
  assert.ok(compte.journal.every((e) => e.compte === 'Léa'))
  assert.equal((await lea.appel('GET', 'comptes')).statut, 403)

  const { id } = (await chef.appel('GET', 'comptes')).corps.comptes.find((x) => x.nom === 'Léa')
  const moi = (await chef.appel('GET', 'comptes')).corps.comptes.find((x) => x.admin).id
  for (const m of ['PUT', 'DELETE']) assert.equal((await lea.appel(m, `comptes/${moi}`, m === 'PUT' ? { motDePasse: MDP2 } : undefined)).statut, 403)
  assert.equal((await chef.appel('DELETE', `comptes/${moi}`)).statut, 400)
  // Un mot de passe redonné déconnecte partout ; un compte retiré n'entre plus.
  assert.equal((await chef.appel('PUT', `comptes/${id}`, { motDePasse: 'encore un secret 99 xyz' })).statut, 200)
  assert.equal((await lea.appel('GET', 'etat')).statut, 401)
  assert.equal((await lea.appel('POST', 'session/ouvrir', { nom: 'léa', motDePasse: 'encore un secret 99 xyz' })).statut, 200)
  assert.equal((await chef.appel('DELETE', `comptes/${id}`)).statut, 200)
  assert.equal((await lea.appel('GET', 'etat')).statut, 401)
  assert.equal((await chef.appel('GET', 'etat')).statut, 200)
})

test('un compte ordinaire : demander oui, régler ou toucher aux titres des autres non', async (t) => {
  const { chef, membre, supprime } = await monde(t)
  const lea = await membre('Lea', 'serveur')
  const etat = (await lea.appel('GET', 'etat')).corps
  assert.deepEqual([etat.menage, etat.systeme, etat.vpn], [null, null, null])
  assert.ok(etat.films.every((f) => f.gerable === false))
  assert.ok((await chef.appel('GET', 'etat')).corps.films.every((f) => f.gerable === true))
  for (const [m, c] of [['DELETE', 'films/1?fichiers=oui'], ['POST', 'films/2/versions'], ['POST', 'films/3/chercher'], ['PUT', 'films/1/pistes'], ['POST', 'films/1/ouvrir'], ['POST', 'films/1/garder'], ['DELETE', 'series/2'], ['PUT', 'series/2/saisons/1'],
    ['DELETE', 'telechargements/11?film=4'], ['DELETE', 'series/telechargements/21'], ['POST', 'vitesse'], ['PUT', 'menage'], ['POST', 'menage'], ['PUT', 'acces'], ['GET', 'acces'], ['GET', 'dossiers'], ['PUT', 'dossiers'], ['GET', 'systeme'],
    ['GET', 'systeme/identifiants'], ['POST', 'systeme/relier'], ['POST', 'sources'], ['DELETE', 'sources/1'], ['PUT', 'reglages/langues'], ['PUT', 'reglages/noms'], ['POST', 'qbittorrent/connexion'], ['POST', `telechargements/${PAYSAGE}/pause`]])
    assert.equal((await lea.appel(m, c, m === 'GET' || m === 'DELETE' ? undefined : {})).statut, 403, `${m} ${c}`)
  assert.equal(supprime(/./), false)
  for (const c of ['recherche?q=nosferatu', 'profils', 'sources', 'series/2/episodes']) assert.equal((await lea.appel('GET', c)).statut, 200, c)
  assert.equal((await lea.appel('POST', 'films', { tmdbId: 5, profil: '4' })).statut, 200)
})

/** Télécharge un fichier, puis laisse le serveur noter la fin de l'envoi. Renvoie le nombre d'octets reçus. */
async function recevoir(n, chemin, plage) {
  const r = await n.brut('GET', chemin, undefined, plage && { Range: plage })
  assert.ok(r.ok, `${chemin} : ${r.status}`)
  const { byteLength } = await r.arrayBuffer()
  await new Promise((ok) => setTimeout(ok, 60))
  return byteLength
}

/** Un film demandé par ce compte, arrivé sur le serveur. */
async function filmPour(m, n, { age = 0 } = {}) {
  assert.equal((await n.appel('POST', 'films', { tmdbId: 5, profil: '4' })).statut, 200)
  m.s.d.films.push({ ...m.s.d.films[2], id: 99, tmdbId: 5, title: 'Demande' })
  const chemin = m.s.arriverFilm(99, { age })
  m.s.d.rangements = [{ movieId: 99, downloadId: PAYSAGE.toUpperCase() }]
  m.s.application.films.oublier()
  await m.chef.appel('POST', 'qbittorrent/connexion', { utilisateur: 'admin', motDePasse: 'bon' })
  return chemin
}

test('sur son appareil : supprimé seulement une fois reçu en entier', async (t) => {
  const m = await monde(t)
  const lea = await m.membre('Lea', 'appareil')
  const chemin = await filmPour(m, lea)
  const f = (await lea.appel('GET', 'etat')).corps.films.find((x) => x.id === 99)
  assert.deepEqual([f.gerable, f.passage], [true, true])
  const total = readFileSync(chemin).length

  await m.plusTard()
  assert.equal(m.supprime(/^movie/), false, 'jamais envoyé')
  await lea.brut('HEAD', '/fichier/films/99')
  await recevoir(lea, '/fichier/films/99', 'bytes=-1')
  await recevoir(lea, '/fichier/films/99', 'bytes=0-3')
  await m.plusTard()
  assert.equal(m.supprime(/^movie/), false, 'un morceau ne suffit pas')
  await recevoir(m.chef, '/fichier/films/99')
  await m.plusTard()
  assert.equal(m.supprime(/^movie/), false, 'l’envoi à quelqu’un d’autre ne compte pas')

  // Le navigateur reprend où il s'était arrêté.
  assert.equal(await recevoir(lea, '/fichier/films/99', 'bytes=4-'), total - 4)
  await m.s.application.demandes.passe()
  assert.equal(m.supprime(/^movie/), false, 'quelques minutes pour recommencer')
  await m.plusTard()
  assert.equal(m.supprime(/^movie\/99/), true)
  assert.equal(m.s.d.appels.findLast((a) => a.chemin === 'torrents/delete')?.corps.hashes, PAYSAGE)
  assert.equal(m.s.d.appels.filter((a) => a.methode === 'DELETE').length, 1, 'rien d’autre')
})

test('sur son appareil : un fichier changé après l’envoi n’est pas supprimé', async (t) => {
  const m = await monde(t)
  const lea = await m.membre('Lea', 'appareil')
  const chemin = await filmPour(m, lea)
  await recevoir(lea, '/fichier/films/99')
  writeFileSync(chemin, 'avec ses sous-titres')
  await m.plusTard()
  assert.equal(m.supprime(/./), false)
})

test('sur son appareil : ce qui était déjà là, ou que quelqu’un garde, reste', async (t) => {
  const m = await monde(t)
  const lea = await m.membre('Lea', 'appareil')
  await recevoir(lea, '/fichier/films/1')
  await m.plusTard()
  assert.equal(m.supprime(/./), false, 'déjà sur le serveur')

  await filmPour(m, lea)
  assert.equal((await lea.appel('POST', 'films/99/garder')).statut, 403)
  assert.equal((await m.chef.appel('POST', 'films/99/garder')).statut, 200)
  await recevoir(lea, '/fichier/films/99')
  await m.plusTard()
  assert.equal(m.supprime(/./), false, 'gardé par l’administrateur')
})

test('deux appareils attendent le même film : il part quand les deux l’ont', async (t) => {
  const m = await monde(t)
  const [lea, tom] = [await m.membre('Lea', 'appareil'), await m.membre('Tom', 'appareil')]
  await filmPour(m, lea)
  m.s.d.fichesFilms = undefined
  assert.equal((await tom.appel('POST', 'films', { tmdbId: 5, profil: '4' })).statut, 200)
  // Le faux Radarr donne toujours le même numéro à ce qu'on ajoute.
  assert.equal((await lea.appel('DELETE', 'films/99')).statut, 403, 'plus à elle seule')
  await recevoir(lea, '/fichier/films/99')
  await m.plusTard()
  assert.equal(m.supprime(/./), false)
  await recevoir(tom, '/fichier/films/99')
  await m.plusTard()
  assert.equal(m.supprime(/^movie\/99/), true)
})

test('l’administrateur demande un film « ici » : envoyé puis supprimé ; sans le dire, il reste', async (t) => {
  for (const ici of [true, undefined]) {
    const m = await monde(t)
    assert.equal((await m.chef.appel('POST', 'films', { tmdbId: 5, profil: '4', ici })).statut, 200)
    m.s.d.films.push({ ...m.s.d.films[2], id: 99, tmdbId: 5, title: 'Demande' })
    m.s.arriverFilm(99)
    m.s.application.films.oublier()
    await m.chef.appel('POST', 'qbittorrent/connexion', { utilisateur: 'admin', motDePasse: 'bon' })
    // Relancer la recherche ne change pas où il va.
    assert.equal((await m.chef.appel('POST', 'films/99/chercher', {})).statut, 200)
    await recevoir(m.chef, '/fichier/films/99')
    await m.plusTard()
    assert.equal(m.supprime(/^movie\/99/), Boolean(ici))
  }
})

test('« sur son appareil » refusé hors Docker', async (t) => {
  const { chef } = await monde(t, { docker: null, compte: { appareilPossible: false } })
  assert.equal((await chef.appel('POST', 'comptes', { nom: 'Lea', motDePasse: MDP2, droit: 'appareil' })).statut, 400)
})

test('réseau local : le premier compte demande le code, puis l’administrateur règle tout et les autres non', async (t) => {
  const s = await demarrer({ compte: { exigerCode: true } })
  t.after(() => s.fermer())
  await s.application.traiter('PUT', 'acces', { actif: true })
  const { code } = await s.application.traiter('GET', 'acces')
  const chef = navigateur(s.telephone)
  assert.equal((await chef.appel('GET', 'etat')).corps.mode, 'compte')
  assert.deepEqual((await chef.appel('GET', 'session')).corps, { etape: 'creer', code: true, reseau: true })
  assert.equal((await chef.appel('POST', 'compte/creer', { nom: 'Pirate', motDePasse: MDP })).statut, 401)
  assert.equal((await chef.appel('POST', 'compte/creer', { nom: 'Pirate', motDePasse: MDP, installation: '1234' })).statut, 401)
  assert.equal((await chef.appel('POST', 'compte/creer', { nom: 'Antoine', motDePasse: MDP, installation: code })).statut, 200)
  for (const c of ['acces', 'dossiers']) assert.equal((await chef.appel('GET', c)).statut, 200, c)
  assert.equal((await chef.appel('POST', 'comptes', { nom: 'Lea', motDePasse: MDP2, droit: 'serveur' })).statut, 200)

  // Une fois le compte créé, le code n'ouvre plus rien.
  const autre = navigateur(s.telephone)
  assert.equal((await autre.appel('POST', 'connexion', { code })).statut, 401)
  assert.equal((await autre.appel('POST', 'compte/creer', { nom: 'Pirate', motDePasse: MDP, installation: code })).statut, 409)
  assert.equal((await autre.appel('GET', 'etat')).statut, 401)
  assert.equal((await autre.brut('GET', '/fichier/films/1')).status, 401)
  assert.equal((await autre.appel('POST', 'session/ouvrir', { nom: 'lea', motDePasse: MDP2 })).statut, 200)
  assert.equal((await autre.appel('GET', 'etat')).statut, 200)
  assert.equal((await autre.appel('GET', 'acces')).statut, 403)
})

test('le compte unique d’avant devient l’administrateur, sans rien perdre', async (t) => {
  const { s, chef } = await monde(t)
  const fichier = join(s.config.media, 'compte', 'compte.json')
  assert.ok(existsSync(fichier))
  const { comptes: [{ nom, admin, droit, ...ancien }] } = JSON.parse(readFileSync(fichier, 'utf8'))
  writeFileSync(fichier, JSON.stringify({ version: 1, ...ancien }))
  assert.deepEqual((await chef.appel('GET', 'etat')).corps.utilisateur, { nom: 'seance', admin: true, droit: 'serveur' }, 'toujours connecté')
  const n = navigateur(s.base)
  assert.equal((await n.appel('POST', 'session/ouvrir', { motDePasse: MDP })).statut, 200, 'sans nom tant qu’il est seul')
})

test('séries, sur son appareil : seul l’épisode demandé part, et Sonarr ne le cherche plus', async (t) => {
  const m = await monde(t)
  const lea = await m.membre('Lea', 'appareil')
  await m.chef.appel('POST', 'qbittorrent/connexion', { utilisateur: 'admin', motDePasse: 'bon' })
  const tous = (await lea.appel('GET', 'series/2/episodes')).corps
  const voulu = tous.find((e) => e.etat === 'ignore')
  assert.ok(voulu, 'la démonstration a un épisode que personne n’attend')
  const deja = tous.find((e) => e.etat === 'pret')
  assert.equal((await lea.appel('POST', `series/2/episodes/${voulu.id}/chercher`, {})).statut, 200)
  m.s.arriverEpisode(2, voulu.saison, voulu.numero)
  await recevoir(lea, `/fichier/series/2/${deja.id}`)
  await m.plusTard()
  assert.equal(m.supprime(/./), false, 'déjà sur le serveur')
  await recevoir(lea, `/fichier/series/2/${voulu.id}`)
  // Un torrent pour lui seul, et un pack qui a aussi apporté un épisode du serveur.
  m.s.d.torrents.push(...['1', '2'].map((x) => ({ hash: x.repeat(40), name: x, progress: 1, state: 'uploading', size: 1, ratio: 0, category: 'sonarr' })))
  m.s.d.rangementsSeries = [{ downloadId: '1'.repeat(40), episodeId: voulu.id }, { downloadId: '2'.repeat(40), episodeId: voulu.id }, { downloadId: '2'.repeat(40), episodeId: deja.id }]
  m.s.d.appels.length = 0
  await m.plusTard()
  const actes = m.s.d.appels.filter((a) => a.methode === 'PUT' || a.methode === 'DELETE')
  assert.deepEqual(actes.map((a) => [a.methode, a.chemin]), [['PUT', 'episode/monitor'], ['DELETE', `episodefile/${voulu.id}`]])
  assert.equal(m.s.d.appels.find((a) => a.chemin === 'torrents/delete')?.corps.hashes, '1'.repeat(40))
  assert.deepEqual(actes[0].corps, { episodeIds: [voulu.id], monitored: false })
})
