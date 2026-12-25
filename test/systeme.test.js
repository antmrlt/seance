// Les programmes derrière Séance : installation, mises à jour, démarrage, surveillance et liaison, sur un faux Windows.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { pbkdf2Sync } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { demarrer } from './faux.js'
import { comparer, citer, normaliser } from '../serveur/systeme/commandes.js'
import { cacherQb, clientQb, empreinteQb, identifiantsTexte, iniPret, lireIni, reglerCategories, reglerIni, reglerQb, relierProwlarr, securiser } from '../serveur/systeme/liaison.js'
import { montrerIcone } from '../serveur/systeme/icone.js'
import { creerTaches } from '../serveur/systeme/taches.js'

let s
before(async () => (s = await demarrer()))
after(() => s.fermer())

async function api(methode, chemin, corps) {
  const r = await fetch(`${s.base}/api/${chemin}`, { method: methode, headers: { 'X-Seance': '1' }, body: corps && JSON.stringify(corps) })
  return { statut: r.status, corps: await r.json() }
}
const fin = async () => {
  await s.programmes.systeme.taches.attendre()
  return (await api('GET', 'systeme')).corps
}
const service = (l, nom) => l.services.find((x) => x.nom === nom)

test('versions : comparaison, lecture, guillemets de Windows', () => {
  assert.ok(comparer('4.0.14.2939', '4.0.20.3014') < 0)
  assert.equal(comparer('5.3.0', '5.3'), 0)
  assert.ok(comparer('10.0', '9.9.9') > 0)
  assert.equal(normaliser('v4.6.3', ''), '4.6.3')
  assert.equal(normaliser('', '7.1.2.11103+abc'), '7.1.2.11103')
  assert.equal(citer('C:\\Program Files\\x\\'), '"C:\\Program Files\\x\\\\"')
  assert.equal(citer('/S'), '/S')
})

test('services : état de chacun, mises à jour connues après vérification', async () => {
  const { corps } = await api('POST', 'systeme/verifier')
  assert.deepEqual(corps.services.map((x) => x.nom), ['qbittorrent', 'prowlarr', 'radarr', 'sonarr', 'soustitres'])
  const sonarr = service(corps, 'sonarr')
  assert.equal(sonarr.installe, true)
  assert.equal(sonarr.enMarche, true)
  assert.equal(sonarr.version, '4.0.14.2939')
  assert.equal(sonarr.disponible, '4.0.20.3014')
  assert.equal(service(corps, 'radarr').disponible, null)
  assert.equal(service(corps, 'qbittorrent').disponible, '5.3.0')
  assert.equal(service(corps, 'soustitres').installe, false)
  assert.equal(corps.seance.avecWindows, true)
  const etat = (await api('GET', 'etat')).corps.systeme
  assert.deepEqual(etat.manquants, ['Sous-titres'])
  assert.equal(etat.misesAJour, 2)
})

test('arrêter, démarrer, surveiller : un arrêt voulu n’est pas annulé, une panne est relancée trois fois par heure', async () => {
  const { systeme, tournent, appels } = s.programmes
  assert.equal((await api('POST', 'systeme/prowlarr/arreter')).statut, 200)
  assert.ok(!tournent.has('prowlarr.exe'))
  await systeme.veiller()
  assert.ok(!tournent.has('prowlarr.exe'), 'arrêté depuis l’interface : pas relancé')
  assert.equal((await api('POST', 'systeme/prowlarr/demarrer')).statut, 200)
  assert.ok(tournent.has('prowlarr.exe'))
  assert.deepEqual(appels.findLast((a) => a[0] === 'detacher').slice(1), ['Prowlarr.exe', '/nobrowser'])

  for (let i = 0; i < 4; i++) {
    tournent.delete('radarr.exe')
    await systeme.veiller()
    assert.equal(tournent.has('radarr.exe'), i < 3, `panne ${i + 1}`)
  }
  tournent.add('radarr.exe')

  await api('PUT', 'systeme/sonarr', { auto: false })
  tournent.delete('sonarr.exe')
  await systeme.veiller()
  assert.ok(!tournent.has('sonarr.exe'), 'pas « toujours lancé » : pas relancé')
  assert.equal(service((await api('GET', 'systeme')).corps, 'sonarr').auto, false)
  await api('PUT', 'systeme/sonarr', { auto: true })
  await systeme.demarrerAuto()
  assert.ok(tournent.has('sonarr.exe'), 'relancé au démarrage de Séance')
  assert.equal((await api('POST', 'systeme/inconnu/demarrer')).statut, 404)
})

/** Retient les programmes, puis les laisse finir. */
function retenir(t) {
  let finir
  s.programmes.rythme.attendre = new Promise((ok) => (finir = ok))
  const lacher = () => {
    s.programmes.rythme.attendre = null
    finir()
  }
  t.after(lacher)
  return lacher
}
const systemeVu = async () => (await api('GET', 'etat')).corps.systeme
async function jusqua(vrai) {
  for (let i = 0; i < 100; i++) {
    if (await vrai()) return
    await new Promise((ok) => setTimeout(ok, 10))
  }
  assert.fail('jamais arrivé')
}

test('un démarrage est annoncé jusqu’au bout, sans passer pour un arrêt', async (t) => {
  const { tournent, systeme, appels } = s.programmes
  tournent.delete('radarr.exe')
  const lacher = retenir(t)
  const demande = api('POST', 'systeme/radarr/demarrer')
  await jusqua(async () => (await systemeVu()).activites.length)
  let vu = await systemeVu()
  assert.deepEqual(vu.activites, [{ nom: 'radarr', titre: 'Radarr', texte: 'Démarrage…' }])
  assert.deepEqual(vu.arretes, [])
  assert.equal(service((await api('GET', 'systeme')).corps, 'radarr').activite, 'Démarrage…')
  // La surveillance ne le lance pas une deuxième fois, même s'il n'apparaît pas encore.
  tournent.delete('radarr.exe')
  const avant = appels.length
  await systeme.veiller()
  assert.equal(appels.length, avant)
  tournent.add('radarr.exe')
  lacher()
  assert.equal((await demande).statut, 200)
  vu = await systemeVu()
  assert.deepEqual([vu.activites, vu.arretes], [[], []])
})

test('mise à jour de qBittorrent : fermé le temps de l’installeur, sans alerte ; un vrai arrêt se voit toujours', async (t) => {
  const { tournent, poser } = s.programmes
  const lacher = retenir(t)
  await api('POST', 'systeme/qbittorrent/installer')
  await jusqua(() => !tournent.has('qbittorrent.exe'))
  const vu = await systemeVu()
  assert.deepEqual(vu.activites, [{ nom: 'qbittorrent', titre: 'qBittorrent', texte: 'Mise à jour…' }])
  assert.deepEqual(vu.arretes, [])
  lacher()
  assert.equal((await fin()).tache.erreur, null)
  assert.deepEqual((await systemeVu()).activites, [])
  assert.ok(tournent.has('qbittorrent.exe'))

  // Un vrai arrêt se voit toujours.
  await api('POST', 'systeme/qbittorrent/arreter')
  assert.deepEqual((await systemeVu()).arretes.map((a) => a.nom), ['qbittorrent'])
  await api('POST', 'systeme/qbittorrent/demarrer')
  poser('qBittorrent', '4.6.3')
})

test('mettre à jour Sonarr : zip officiel posé dans son dossier, puis relancé', async () => {
  const { appels, exe, tournent } = s.programmes
  const { statut, corps } = await api('POST', 'systeme/sonarr/installer')
  assert.equal(statut, 200)
  assert.equal(corps.titre, 'Mise à jour de Sonarr')
  assert.equal((await api('POST', 'systeme/radarr/installer')).statut, 409, 'une opération à la fois')
  const l = await fin()
  assert.equal(l.tache.erreur, null)
  assert.equal(readFileSync(exe('Sonarr'), 'utf8'), '4.0.20.3014')
  assert.ok(appels.some((a) => a[0] === 'telecharger' && a[1].includes('Sonarr.main.4.0.20.3014')))
  assert.ok(tournent.has('sonarr.exe'))
  assert.ok(l.tache.etapes.some((e) => e.texte === 'Redémarrage de Sonarr' && e.etat === 'fait'))
  assert.equal(service(l, 'sonarr').disponible, null)
})

test('déjà à jour : rien n’est téléchargé', async () => {
  const avant = s.programmes.appels.length
  await api('POST', 'systeme/radarr/installer')
  const l = await fin()
  assert.ok(l.tache.etapes.some((e) => e.etat === 'note' && /Radarr 7\.1\.2\.11103 est à jour/.test(e.texte)))
  assert.ok(!s.programmes.appels.slice(avant).some((a) => a[0] === 'telecharger'))
})

test('tout installer : sous-titres, qBittorrent par son installeur (autorisation Windows), puis liaison', async () => {
  const { appels, exe, tournent } = s.programmes
  await api('POST', 'systeme/installer')
  const l = await fin()
  assert.equal(l.tache.erreur, null, JSON.stringify(l.tache.etapes.filter((e) => e.etat === 'erreur')))
  assert.equal(readFileSync(exe('qBittorrent'), 'utf8'), '5.3.0')
  assert.deepEqual(appels.find((a) => a[0] === 'eleve').slice(1), ['qbittorrent_5.3.0_x64_setup.exe', '/S'])
  assert.ok(tournent.has('qbittorrent.exe'), 'relancé après sa mise à jour')
  const cmd = readFileSync(join(s.config.outils, 'sous-titres.cmd'), 'utf8')
  assert.match(cmd, /node\.exe" "%~dp0sous-titres\.js"/)
  assert.ok(existsSync(join(s.config.outils, 'srtmerger', 'cli', 'index.js')))
  assert.equal(service(l, 'soustitres').installe, true)
  assert.equal(service(l, 'soustitres').disponible, null)
  // Radarr et Sonarr reçoivent l'identifiant de qBittorrent connu de Séance.
  const client = s.d.appels.findLast((a) => a.chemin === 'downloadclient/1')
  assert.equal(client.corps.fields.find((f) => f.name === 'password').value, 'bon')
  assert.equal(client.corps.enable, true)
  assert.ok(s.d.appels.some((a) => a.chemin === 'torrents/createCategory' && a.corps.category === 'sonarr'))
})

test('identifiants et Séance elle-même', async () => {
  const ids = (await api('GET', 'systeme/identifiants')).corps
  assert.deepEqual(ids.map((i) => [i.titre, i.utilisateur, i.motDePasse]), [['qBittorrent', 'admin', 'bon']])
  await api('PUT', 'systeme/seance', { avecWindows: false })
  assert.equal((await api('GET', 'systeme')).corps.seance.avecWindows, false)
  await api('POST', 'systeme/seance/redemarrer')
  await new Promise((ok) => setTimeout(ok, 300))
  assert.ok(s.programmes.appels.some((a) => a[0] === 'relancer'))
})

test('qBittorrent : fichier de réglages complété sans perdre le reste, mot de passe au format attendu', () => {
  const avant = '[Application]\nFileLogger\\Enabled=true\n\n[Preferences]\nWebUI\\Port=8080\nGeneral\\Locale=fr\n'
  const id = { utilisateur: 'admin', motDePasse: 'secret' }
  const t = reglerQb(avant, { identifiant: id, telechargements: 'C:\\Media\\downloads' })
  assert.equal(lireIni(t, 'Application', 'FileLogger\\Enabled'), 'true')
  assert.equal(lireIni(t, 'Preferences', 'General\\Locale'), 'fr')
  assert.equal(lireIni(t, 'Preferences', 'WebUI\\Port'), '8090')
  assert.equal(lireIni(t, 'LegalNotice', 'Accepted'), 'true')
  assert.equal(lireIni(t, 'BitTorrent', 'Session\\DefaultSavePath'), undefined, 'fichier existant : dossier inchangé')
  assert.ok(iniPret(t) && !iniPret(avant))
  assert.equal(t.match(/WebUI\\Port=/g).length, 1)
  const [, sel, cle] = /@ByteArray\(([^:]+):([^)]+)\)/.exec(lireIni(t, 'Preferences', 'WebUI\\Password_PBKDF2'))
  assert.equal(pbkdf2Sync('secret', Buffer.from(sel, 'base64'), 100000, 64, 'sha512').toString('base64'), cle)
  assert.equal(reglerIni(reglerIni(t, 'Preferences', { a: 1 }), 'Preferences', { a: 1 }), reglerIni(t, 'Preferences', { a: 1 }))
  assert.equal(lireIni(reglerQb('', { identifiant: id, telechargements: 'D:\\M\\downloads' }), 'BitTorrent', 'Session\\DefaultSavePath'), 'D:/M/downloads')
  assert.equal(lireIni(cacherQb(t), 'GUI', 'StartUpWindowState'), 'Hidden')
  assert.equal(cacherQb('[GUI]\nStartUpWindowState=Normal\n'), '[GUI]\nStartUpWindowState=Normal\n', 'choix de la personne gardé')
  assert.match(empreinteQb('x'), /^"@ByteArray\(.+\)"$/)
  assert.deepEqual(JSON.parse(reglerCategories('{"radarr":{"save_path":"E:/x"}}', ['radarr', 'sonarr'], 'C:\\M\\downloads')), { radarr: { save_path: 'E:/x' }, sonarr: { save_path: 'C:/M/downloads' } })
  assert.deepEqual(identifiantsTexte('qBittorrent  http://127.0.0.1:8090  admin  abc\nRadarr       http://127.0.0.1:7878  admin  def\n').Radarr, { adresse: 'http://127.0.0.1:7878', utilisateur: 'admin', motDePasse: 'def' })
})

/** Un faux Radarr en mémoire : chaque appel est noté. */
function fauxArr(reponses) {
  const appels = []
  const app = async (methode, chemin, corps) => {
    appels.push({ methode, chemin, corps })
    const r = reponses[`${methode} ${chemin}`]
    return typeof r === 'function' ? r(corps) : (r ?? {})
  }
  return { app, appels }
}

test('liaison : réservé à ce PC, mot de passe gardé avant d’être appliqué, réglages existants respectés', async () => {
  const gardes = []
  const { app, appels } = fauxArr({ 'GET config/host': { id: 1, bindAddress: '*', authenticationMethod: 'none' }, 'GET system/status': {} })
  assert.equal(await securiser(app, 'Radarr', async (nom, id) => gardes.push([nom, id, appels.length])), true)
  const put = appels.find((a) => a.methode === 'PUT')
  assert.equal(put.corps.bindAddress, '127.0.0.1')
  assert.equal(put.corps.authenticationMethod, 'forms')
  assert.equal(put.corps.authenticationRequired, 'disabledForLocalAddresses')
  assert.equal(put.corps.password, gardes[0][1].motDePasse)
  assert.ok(gardes[0][2] <= appels.indexOf(put), 'gardé avant')
  assert.ok(appels.some((a) => a.chemin === 'system/restart'))

  const deja = fauxArr({ 'GET config/host': { id: 1, bindAddress: '127.0.0.1', authenticationMethod: 'forms' } })
  assert.equal(await securiser(deja.app, 'Radarr', async () => assert.fail()), false)
  assert.ok(!deja.appels.some((a) => a.methode !== 'GET'))
})

test('liaison : client qBittorrent créé s’il manque, Prowlarr relié une seule fois', async () => {
  const schema = [{ implementation: 'QBittorrent', fields: [{ name: 'host' }, { name: 'port' }, { name: 'movieCategory' }, { name: 'username' }, { name: 'password' }] }]
  const r = fauxArr({ 'GET downloadclient': [], 'GET downloadclient/schema': schema })
  await clientQb(r.app, { movieCategory: 'radarr' }, null)
  const cree = r.appels.find((a) => a.methode === 'POST').corps
  assert.equal(cree.enable, false, 'sans identifiant connu, créé mais éteint')
  assert.equal(cree.fields.find((f) => f.name === 'movieCategory').value, 'radarr')

  const p = fauxArr({ 'GET applications': [{ name: 'Radarr' }], 'GET applications/schema': [{ implementation: 'Sonarr', fields: [{ name: 'apiKey' }, { name: 'baseUrl' }, { name: 'prowlarrUrl' }] }] })
  await relierProwlarr(p.app, [{ nom: 'Radarr' }, { nom: 'Sonarr', base: 'http://127.0.0.1:8989', prowlarr: 'http://127.0.0.1:9696', cle: 'k' }])
  const posts = p.appels.filter((a) => a.methode === 'POST')
  assert.deepEqual(posts.map((a) => a.chemin), ['applications', 'command'])
  assert.equal(posts[0].corps.name, 'Sonarr')
  assert.equal(posts[0].corps.fields.find((f) => f.name === 'apiKey').value, 'k')
})

test('opérations : une à la fois, chaque étape suivie, l’erreur gardée', async () => {
  const t = creerTaches()
  t.lancer('Essai', async ({ pas, note }) => {
    await pas('Un', async ({ detail }) => detail('50 %'))
    note('Remarque')
    await pas('Deux', async () => {
      throw new Error('raté')
    })
  })
  assert.throws(() => t.lancer('Autre', async () => {}), /Essai/)
  await t.attendre()
  const e = t.etat()
  assert.deepEqual(e.etapes.map((x) => [x.texte, x.etat, x.detail]), [['Un', 'fait', ''], ['Remarque', 'note', ''], ['Deux', 'erreur', 'raté']])
  assert.equal(e.erreur, 'raté')
  assert.ok(e.fin)
})

test('scripts Windows : .ps1 en UTF-8 avec BOM (PowerShell 5.1), .cmd en ASCII avec CRLF', () => {
  const dossier = join(import.meta.dirname, '..', 'installation')
  for (const f of ['installer.ps1', 'desinstaller.ps1', 'icone.ps1']) assert.equal(readFileSync(join(dossier, f)).subarray(0, 3).toString('hex'), 'efbbbf', f)
  for (const f of ['installer.cmd', 'lancer.cmd']) {
    const t = readFileSync(join(dossier, f), 'latin1')
    assert.ok(!/[^\x00-\x7f]/.test(t), `${f} : accents`)
    assert.ok(!/[^\r]\n/.test(t), `${f} : fins de ligne`)
  }
})

test('qBittorrent 5.3 : les réglages web déplacés dans [WebUI] sont lus et réécrits là', () => {
  const identifiant = { utilisateur: 'admin', motDePasse: 'un-mot-de-passe' }
  const deplace = '[WebUI]\nAddress=127.0.0.1\nEnabled=true\nPassword_PBKDF2="@ByteArray(vieux)"\nPort=8090\nUsername=autre\n'
  assert.equal(iniPret(deplace), true)
  assert.equal(iniPret(deplace.replace('Port=8090', 'Port=8080')), false)
  const t = reglerQb(deplace.replace('Port=8090', 'Port=8080'), { identifiant, telechargements: 'C:\\Media\\downloads' })
  assert.equal(lireIni(t, 'WebUI', 'Port'), '8090')
  assert.equal(lireIni(t, 'WebUI', 'Username'), 'admin')
  assert.notEqual(lireIni(t, 'WebUI', 'Password_PBKDF2'), '"@ByteArray(vieux)"')
  assert.equal(iniPret(t), true)
  // Jamais migré : rien n'est ajouté dans [WebUI].
  assert.equal(reglerQb('', { identifiant, telechargements: 'C:\\Media\\downloads' }).includes('[WebUI]'), false)
})

test('icône : fermer arrête tous les programmes et rien ne les relance ; refusé pendant une opération', async (t) => {
  const f = await demarrer()
  t.after(() => f.fermer())
  const { systeme, tournent } = f.programmes
  let finir
  systeme.taches.lancer('Essai', () => new Promise((ok) => (finir = ok)))
  await assert.rejects(systeme.toutArreter(), /en cours/)
  assert.equal(tournent.size, 4)
  finir()
  await systeme.taches.attendre()

  await systeme.toutArreter()
  assert.equal(tournent.size, 0)
  await systeme.veiller()
  await systeme.demarrerAuto()
  assert.equal(tournent.size, 0, 'rien n’est relancé pendant la fermeture')
})

test('icône : les choix du menu arrivent, la raison d’un refus repart, et l’icône s’en va avec Séance', async () => {
  const faux = "console.log('ouvrir');console.log('fermer');process.stdin.on('data',d=>console.log('recu '+d)).on('end',()=>process.exit(0))"
  const choix = []
  let recu = ''
  const p = montrerIcone({
    commande: [process.execPath, '-e', faux],
    ouvrir: () => choix.push('ouvrir'),
    fermer: async () => {
      choix.push('fermer')
      throw new Error('occupée')
    }
  })
  await new Promise((ok) => p.stdout.on('data', (d) => (recu += d).includes('recu') && ok()))
  assert.deepEqual(choix, ['ouvrir', 'fermer'])
  assert.match(recu, /recu occupée/)
  const code = new Promise((ok) => p.on('close', ok))
  p.stdin.end()
  assert.equal(await code, 0)
})
