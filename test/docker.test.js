// Séance en conteneur : réglages par l'environnement, préparation des volumes, portes d'entrée, liaison des
// programmes et sous-titres après import. Rien de Docker n'est nécessaire : les programmes sont faux.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { pbkdf2Sync } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { creerAcces } from '../serveur/acces.js'
import { creerApplication } from '../serveur/application.js'
import { lireConfig } from '../serveur/config.js'
import { creerImports } from '../serveur/docker/imports.js'
import { hoteTelephone, passerelle, porteLocale } from '../serveur/docker/portes.js'
import { preparer } from '../serveur/docker/preparer.js'
import { creerSystemeDocker, exigerConnexion } from '../serveur/docker/systeme.js'
import { creerServeur } from '../serveur/http.js'
import { creerCoffreFichier } from '../serveur/secret.js'
import { iniPret, lireIni } from '../serveur/systeme/liaison.js'

const dossier = () => mkdtempSync(join(tmpdir(), 'seance-docker-'))
const statut = (base, hote, chemin = '/') => new Promise((ok, non) => request(`${base}${chemin}`, { headers: { Host: hote, 'X-Seance': '1' } }, (r) => (r.resume(), ok(r.statusCode))).on('error', non).end())
const ecouter = (serveur) => new Promise((ok) => serveur.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${serveur.address().port}`)))

test('réglages : Windows inchangé ; en Docker, les programmes par leur nom et les ports publiés', () => {
  const windows = lireConfig({ SEANCE_RADARR: 'http://ailleurs:1' })
  assert.equal(windows.radarr, 'http://127.0.0.1:7878')
  assert.equal(windows.docker, undefined)
  assert.equal(windows.scriptSousTitres, undefined)

  const c = lireConfig({ SEANCE_DOCKER: '1', SEANCE_QBITTORRENT: 'http://qbittorrent:18090', SEANCE_PORT_PUBLIC: '17900', SEANCE_PORT_TELEPHONE_PUBLIC: '17911', SEANCE_ADRESSE: 'nas.local, 192.168.1.20', SEANCE_OUVRIR_RADARR: 'http://127.0.0.1:17878' })
  assert.equal(c.radarr, 'http://radarr:7878')
  assert.equal(c.qbittorrent, 'http://qbittorrent:18090')
  assert.equal(c.media, '/data')
  assert.equal(c.films, join('/data', 'films'))
  assert.equal(c.port, 7900)
  assert.equal(c.docker.port, 17900)
  assert.equal(c.docker.portTelephone, 17911)
  assert.deepEqual(c.docker.adresses, ['nas.local', '192.168.1.20'])
  assert.equal(c.docker.pages.radarr, 'http://127.0.0.1:17878')
  assert.match(c.scriptSousTitres, /sous-titres\.js$/)
})

test('coffre en fichier : relu tel quel, absent ou abîmé : rien', async () => {
  const f = join(dossier(), 'sous', 'coffre')
  const c = creerCoffreFichier(f)
  assert.equal(await c.lire(), null)
  await c.ecrire({ a: 1 })
  assert.deepEqual(await c.lire(), { a: 1 })
  writeFileSync(f, 'pas du json')
  assert.equal(await c.lire(), null)
})

test('préparation : dossiers, qBittorrent réglé une fois avec un identifiant que Séance connaît', async () => {
  const racine = dossier()
  const reglages = { configs: join(racine, 'config'), media: join(racine, 'media'), portQb: 18090 }
  assert.equal((await preparer(reglages)).regle, true)
  const ini = join(racine, 'config', 'qbittorrent', 'qBittorrent', 'qBittorrent.conf')
  const texte = readFileSync(ini, 'utf8')
  assert.equal(lireIni(texte, 'Preferences', 'WebUI\\Port'), '18090')
  assert.equal(lireIni(texte, 'Preferences', 'WebUI\\Address'), '*')
  assert.equal(lireIni(texte, 'BitTorrent', 'Session\\DefaultSavePath'), join(racine, 'media', 'downloads').replaceAll('\\', '/'))
  assert.equal(iniPret(texte), false, 'ce n’est pas le réglage de Windows')

  // L'identifiant gardé par Séance est bien celui dont qBittorrent a l'empreinte.
  const id = await creerCoffreFichier(join(racine, 'config', 'seance', 'qbittorrent.secret')).lire()
  const [sel, empreinte] = /@ByteArray\((.+):(.+)\)/.exec(lireIni(texte, 'Preferences', 'WebUI\\Password_PBKDF2')).slice(1)
  assert.equal(pbkdf2Sync(id.motDePasse, Buffer.from(sel, 'base64'), 100000, 64, 'sha512').toString('base64'), empreinte)

  // Au redémarrage, rien n'est réécrit.
  assert.equal((await preparer(reglages)).regle, false)
  assert.equal(readFileSync(ini, 'utf8'), texte)

  // Pas davantage une fois que qBittorrent 5 a déplacé ses réglages dans sa section [WebUI].
  const migre = '[Meta]\nMigrationVersion=12\n\n[WebUI]\nPassword_PBKDF2="@ByteArray(c2Vs:Y2xl)"\nPort=18090\n'
  writeFileSync(ini, migre)
  assert.equal((await preparer(reglages)).regle, false)
  assert.equal(readFileSync(ini, 'utf8'), migre)
})

test('porte sans code : seulement l’hôte Docker et l’adresse publiée', () => {
  assert.equal(passerelle('Iface\tDestination\tGateway\neth0\t00000000\t010012AC\neth0\t000012AC\t00000000\n'), '172.18.0.1')
  const refus = []
  const porte = porteLocale({ port: 7900, portPublic: 17900, voie: '172.18.0.1', signaler: (m) => refus.push(m) })
  const demande = (ip, host) => porte({ socket: { remoteAddress: ip }, headers: { host } })
  assert.equal(demande('172.18.0.1', '127.0.0.1:17900'), true)
  assert.equal(demande('::ffff:172.18.0.1', 'localhost:17900'), true)
  assert.equal(demande('192.168.65.1', '127.0.0.1:17900'), true, 'Docker Desktop')
  assert.equal(demande('127.0.0.1', '127.0.0.1:7900'), true, 'la vérification de santé')
  assert.equal(demande('172.18.0.5', '127.0.0.1:17900'), false, 'un autre conteneur')
  assert.equal(demande('192.168.1.30', '127.0.0.1:17900'), false, 'le réseau local, si le port était publié')
  assert.equal(demande('172.18.0.1', 'pirate.test:17900'), false, 'DNS rebinding')
  assert.equal(demande('172.18.0.1', '127.0.0.1:7900'), false)
  assert.equal(refus.length, 2)
  assert.equal(porteLocale({ port: 1, voie: null, sources: ['10.'] })({ socket: { remoteAddress: '10.0.0.4' }, headers: { host: '127.0.0.1:1' } }), true)
})

test('téléphone en Docker : adresse privée ou déclarée au port publié, puis le code', async (t) => {
  const admis = hoteTelephone({ portPublic: 17911, adresses: ['nas.local'] })
  for (const h of ['192.168.1.20:17911', '10.0.0.2:17911', 'nas.local:17911', '127.0.0.1:17911']) assert.equal(admis(h), true, h)
  for (const h of ['192.168.1.20:7911', 'pirate.test:17911', '10.pirate.test:17911', '8.8.8.8:17911', '']) assert.equal(admis(h), false, h)
  const sur80 = hoteTelephone({ portPublic: 80, adresses: ['seance.local'] })
  for (const h of ['seance.local', 'seance.local:80', '192.168.1.20']) assert.equal(sur80(h), true, h)
  for (const h of ['seance.local:7911', 'pirate.test', '8.8.8.8']) assert.equal(sur80(h), false, h)

  const d = dossier()
  const libre = await new Promise((ok) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const p = s.address().port
      s.close(() => ok(p))
    })
  })
  const acces = creerAcces({ donnees: d, port: libre, portPublic: 17911, ecoute: '127.0.0.1', adresses: () => ['192.168.1.20'], hoteAdmis: admis, reseau: { regleOuverte: async () => true, ouvrir: async () => {}, profils: async () => [] } })
  await acces.demarrer({ traiter: async () => ({}) })
  t.after(() => acces.fermer())
  const a = await acces.routes['PUT acces'](null, { actif: true })
  assert.deepEqual(a.adresses, ['http://192.168.1.20:17911'])
  const base = `http://127.0.0.1:${libre}`
  assert.equal(await statut(base, '192.168.1.20:17911', '/api/etat'), 401, 'le code reste demandé')
  assert.equal(await statut(base, 'pirate.test:17911', '/api/etat'), 403)
})

test('serveur : « admet » remplace la vérification de l’adresse demandée', async (t) => {
  const serveur = creerServeur({ traiter: async () => ({}) }, { sansCompte: true, admet: porteLocale({ port: 7900, portPublic: 17900, voie: null }) })
  const base = await ecouter(serveur)
  t.after(() => serveur.close())
  assert.equal(await statut(base, '127.0.0.1:17900', '/api/etat'), 200)
  assert.equal(await statut(base, 'pirate.test:17900', '/api/etat'), 403)
})

/** Un Radarr, Sonarr ou Prowlarr tout neuf : sans mot de passe, sans dossier ni client. */
function neuf(nom, port, appels) {
  const etat = { host: { id: 1, bindAddress: '*', authenticationMethod: 'none' }, rootfolder: [], downloadclient: [], notification: [], applications: [] }
  const schemas = {
    'downloadclient/schema': [{ implementation: 'QBittorrent', fields: [{ name: 'host' }, { name: 'port' }, { name: 'username' }, { name: 'password' }, { name: 'movieCategory' }, { name: 'tvCategory' }] }],
    'applications/schema': [{ implementation: 'Radarr', fields: [{ name: 'prowlarrUrl' }, { name: 'baseUrl' }, { name: 'apiKey' }] }, { implementation: 'Sonarr', fields: [{ name: 'prowlarrUrl' }, { name: 'baseUrl' }, { name: 'apiKey' }] }]
  }
  const serveur = createServer(async (req, res) => {
    let corps = ''
    for await (const m of req) corps += m
    const chemin = new URL(req.url, 'http://x').pathname.replace(/^\/api\/v\d\//, '')
    const json = (v) => res.writeHead(200).end(JSON.stringify(v))
    if (req.headers['x-api-key'] !== 'cle-test') return res.writeHead(401).end('{}')
    if (req.method !== 'GET') {
      const c = corps ? JSON.parse(corps) : null
      appels.push({ nom, methode: req.method, chemin, corps: c })
      if (chemin === 'config/host/1') etat.host = c
      else if (etat[chemin]) etat[chemin].push({ id: etat[chemin].length + 1, ...c })
      return json({ id: 1 })
    }
    if (chemin === 'system/status') return json({ version: `${port}.0` })
    if (chemin === 'config/host') return json(etat.host)
    if (chemin === 'config/naming') return json({ id: 1 })
    if (chemin === 'qualitydefinition') return json([])
    if (chemin === 'history') return json({ records: [] })
    return json(schemas[chemin] ?? etat[chemin] ?? [])
  })
  return { serveur, etat }
}

test('liaison en Docker : mot de passe toujours demandé, qBittorrent par son nom, aucun script, rien refait', async (t) => {
  const d = dossier()
  writeFileSync(join(d, 'config.xml'), '<Config><ApiKey>cle-test</ApiKey></Config>')
  const appels = []
  const faux = { radarr: neuf('radarr', 1, appels), sonarr: neuf('sonarr', 2, appels), prowlarr: neuf('prowlarr', 3, appels) }
  const adresses = {}
  for (const [n, f] of Object.entries(faux)) adresses[n] = await ecouter(f.serveur)
  t.after(() => Object.values(faux).forEach((f) => (f.serveur.closeAllConnections(), f.serveur.close())))

  const categories = []
  const qb = { etat: async () => 'ok', version: async () => '5.2.0', identifiant: async () => ({ utilisateur: 'admin', motDePasse: 'secret' }), connecter: async () => {}, creerCategorie: async (n, chemin) => categories.push([n, chemin]) }
  const config = { ...adresses, qbittorrent: 'http://qbittorrent:8090', media: '/data', films: '/data/films', series: '/data/series', outils: join(d, 'outils'), categorie: 'radarr', categorieSeries: 'sonarr', configRadarr: join(d, 'config.xml'), configSonarr: join(d, 'config.xml'), configProwlarr: join(d, 'config.xml'), scriptSousTitres: join(d, 'absent.js'), docker: { pages: { radarr: 'http://127.0.0.1:7878' } } }
  const coffre = creerCoffreFichier(join(d, 'identifiants'))
  const s = creerSystemeDocker({ config, donnees: d, qb, coffre, delai: 2000, intervalle: 100 })

  await s.surveiller(1)
  assert.equal(s.taches.etat().erreur, null)
  assert.deepEqual(categories, [['radarr', '/data/downloads'], ['sonarr', '/data/downloads']])
  const host = faux.radarr.etat.host
  assert.equal(host.authenticationRequired, 'enabled')
  assert.equal(host.bindAddress, '*', 'les autres conteneurs doivent pouvoir le joindre')
  assert.equal(faux.radarr.etat.rootfolder[0].path, '/data/films')
  assert.equal(faux.sonarr.etat.rootfolder[0].path, '/data/series')
  const client = faux.radarr.etat.downloadclient[0]
  assert.deepEqual(client.fields.slice(0, 4).map((f) => f.value), ['qbittorrent', 8090, 'admin', 'secret'])
  assert.equal(faux.radarr.etat.notification.length, 0)
  assert.equal(faux.prowlarr.etat.applications.length, 2)
  assert.equal(faux.prowlarr.etat.applications[0].fields.find((f) => f.name === 'baseUrl').value, adresses.radarr)

  // Deuxième démarrage : ni mot de passe, ni dossier, ni application en double.
  const avant = appels.length
  await s.surveiller(1)
  assert.equal(s.taches.etat().erreur, null)
  assert.deepEqual(appels.slice(avant).map((a) => `${a.nom} ${a.methode} ${a.chemin}`), ['radarr PUT downloadclient/1', 'sonarr PUT downloadclient/1'])

  // Ce que voit l'interface : pas de boutons de Windows, des adresses ouvrables depuis le navigateur.
  const application = creerApplication(config, qb, s)
  const { services, seance } = await application.traiter('GET', 'systeme')
  assert.equal(seance.docker, true)
  assert.deepEqual(services.map((x) => [x.nom, x.enMarche]), [['qbittorrent', true], ['prowlarr', true], ['radarr', true], ['sonarr', true], ['soustitres', null]])
  assert.equal(services[2].adresse, 'http://127.0.0.1:7878')
  const ids = await application.traiter('GET', 'systeme/identifiants')
  assert.deepEqual(ids.map((i) => i.titre), ['Prowlarr', 'Radarr', 'Sonarr'])
  await assert.rejects(application.traiter('POST', 'systeme/radarr/arreter'), /docker compose/)
  await assert.rejects(application.traiter('POST', 'qbittorrent/demarrer'), /docker compose/)
})

test('le script des sous-titres démarre depuis le dossier de l’image et écrit où Séance le dit', () => {
  const d = dossier()
  const script = join(import.meta.dirname, '..', 'outils', 'sous-titres.js')
  const r = spawnSync(process.execPath, [script], { env: { ...process.env, SEANCE_OUTILS: d, radarr_eventtype: 'Test' }, encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  assert.match(readFileSync(join(d, 'sous-titres.log'), 'utf8'), /Test depuis Radarr : OK/)
})

test('les remplaçants de ffmpeg-static et ffprobe-static se chargent comme ceux de npm', () => {
  const r = spawnSync(process.execPath, ['-e', "console.log(require('ffmpeg-static'), require('ffprobe-static').path)"], { cwd: dossier(), env: { ...process.env, NODE_PATH: join(import.meta.dirname, '..', 'docker', 'modules'), FFMPEG_PATH: '', FFPROBE_PATH: '' }, encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stdout.trim(), '/usr/bin/ffmpeg /usr/bin/ffprobe')
})

test('un mot de passe déjà choisi n’est pas remplacé', async () => {
  const appels = []
  const app = async (methode, chemin) => (appels.push(methode), chemin === 'config/host' ? { id: 1, authenticationMethod: 'forms' } : null)
  assert.equal(await exigerConnexion(app, 'Radarr', async () => assert.fail()), false)
  assert.deepEqual(appels, ['GET'])
})

test('sous-titres en Docker : seuls les nouveaux imports, un par un, sans reprise après redémarrage', async () => {
  const d = dossier()
  mkdirSync(join(d, 'films'))
  const film = join(d, 'films', 'Film.mkv')
  writeFileSync(film, 'x')
  const enregistrements = [{ id: 1, movieId: 7, date: '2020-01-01T00:00:00Z', data: { importedPath: film } }]
  const traites = []
  const sources = {
    radarr: async (_, chemin) => (chemin.startsWith('history') ? { records: enregistrements } : { movieFile: { path: film } }),
    sonarr: async () => {
      throw new Error('pas prêt')
    }
  }
  const lancer = async (...a) => traites.push(a)
  const creer = () => creerImports({ donnees: join(d, 'donnees'), sources, lancer, journaliser: () => {} })
  const imports = creer()
  await imports.passe()
  assert.deepEqual(traites, [], 'ce qui existait avant n’est pas repris')

  const demain = new Date(Date.now() + 86400_000).toISOString()
  // Radarr a renommé le fichier depuis l'import : Séance demande son nom actuel.
  enregistrements.push({ id: 2, movieId: 7, date: demain, data: { importedPath: join(d, 'films', 'ancien.mkv') } })
  await imports.passe()
  await imports.passe()
  assert.deepEqual(traites, [[film, 7, 'radarr']])

  await creer().passe()
  assert.equal(traites.length, 1)
})
