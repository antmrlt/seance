// Les programmes derrière Séance : installés, mis à jour, démarrés, surveillés et reliés depuis l'interface.
import { createHash } from 'node:crypto'
import { appendFileSync, copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { creerArr, Erreur } from '../arr.js'
import { BASE, cleApi, INSTALLEE, RACINE, VERSION } from '../config.js'
import { commandes as parDefaut, comparer } from './commandes.js'
import * as demarrage from './demarrage.js'
import { cacherQb, identifiantsTexte, iniPret, nouveauMotDePasse, reglerCategories, reglerQb, relierProwlarr, relierRadarr, relierSonarr, securiser } from './liaison.js'
import { creerSources } from './sources.js'
import { creerTaches } from './taches.js'

const PROGRAM_DATA = process.env.ProgramData ?? 'C:\\ProgramData'
const APPDATA = process.env.APPDATA ?? ''
const SYSTEME = process.env.SystemRoot ?? 'C:\\Windows'
const portDe = (url, defaut) => Number(new URL(url).port) || defaut
const octets = (n) => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} Go` : `${Math.round(n / 1024 ** 2)} Mo`)

/** qBittorrent, puis Prowlarr, Radarr et Sonarr : l'ordre de démarrage et d'installation. */
export function catalogue(config) {
  const arr = (nom, titre, api, depot, role) => ({
    nom,
    titre,
    role,
    api,
    github: depot,
    motifZip: /(?:windows-core|win)-x64\.zip$/,
    image: `${titre}.exe`,
    exe: join(PROGRAM_DATA, titre, 'bin', `${titre}.exe`),
    fichierConfig: config[`config${titre}`],
    adresse: config[nom],
    port: portDe(config[nom])
  })
  return [
    { nom: 'qbittorrent', titre: 'qBittorrent', role: 'Télécharge les versions choisies', image: 'qbittorrent.exe', exe: config.qbittorrentExe, adresse: config.qbittorrent, port: portDe(config.qbittorrent, 8090) },
    arr('prowlarr', 'Prowlarr', 'v1', 'Prowlarr/Prowlarr', 'Cherche dans les sources'),
    arr('radarr', 'Radarr', 'v3', 'Radarr/Radarr', 'Trouve, range et renomme les films'),
    arr('sonarr', 'Sonarr', 'v3', 'Sonarr/Sonarr', 'Trouve, range et renomme les séries')
  ]
}

/** Cherche le dossier qui contient un fichier (les archives ont un dossier racine dont le nom varie). */
function dossierDe(racine, fichier, profondeur = 3) {
  let entrees = []
  try {
    entrees = readdirSync(racine, { withFileTypes: true })
  } catch {
    return null
  }
  if (entrees.some((e) => e.isFile() && e.name.toLowerCase() === fichier.toLowerCase())) return racine
  if (!profondeur) return null
  for (const e of entrees) if (e.isDirectory()) {
    const d = dossierDe(join(racine, e.name), fichier, profondeur - 1)
    if (d) return d
  }
  return null
}

function empreinte(fichiers) {
  const h = createHash('sha1')
  for (const f of fichiers) {
    try {
      h.update(readFileSync(f))
    } catch {
      return null
    }
  }
  return h.digest('hex')
}

/**
 * @param config     la configuration de Séance (lireConfig)
 * @param donnees    le dossier des données (journal, téléchargements, état)
 * @param qb         le client qBittorrent de Séance (pour l'arrêter proprement et lui donner son identifiant)
 * @param coffre     coffre chiffré des identifiants des programmes
 * @param cmd        ce qui touche à Windows (remplacé dans les tests, comme qbIni et windows)
 */
export function creerSysteme({ config, donnees, qb, coffre, cmd = parDefaut, sources = creerSources(), services = catalogue(config), qbIni = join(APPDATA, 'qBittorrent', 'qBittorrent.ini'), windows = demarrage }) {
  const { avecWindows, reglerAvecWindows, relancerSeance } = windows
  const journaliser = (texte) => {
    try {
      mkdirSync(donnees, { recursive: true })
      appendFileSync(join(donnees, 'services.log'), `${new Date().toISOString()} ${texte}\n`)
    } catch {
      // le journal n'est qu'une aide
    }
  }
  const taches = creerTaches(journaliser)
  const service = (nom) => services.find((s) => s.nom === nom) ?? (() => { throw new Erreur('Service inconnu.', 404) })()
  const installe = (s) => existsSync(s.exe)
  const client = (s) => creerArr(s.titre, `${s.adresse}/api/${s.api}`, s.fichierConfig)
  const telechargements = join(donnees, 'telechargements')

  // ---------- ce qui doit rester lancé ----------
  const fichierEtat = join(donnees, 'services.json')
  const lireEtat = () => {
    try {
      return JSON.parse(readFileSync(fichierEtat, 'utf8'))
    } catch {
      return {}
    }
  }
  const auto = (nom) => lireEtat().auto?.[nom] !== false
  /** Arrêtés depuis l'interface : la surveillance ne les relance pas. */
  const arretes = new Set()
  const relances = new Map()
  /** Séance se ferme avec ses programmes : plus rien ne doit être lancé. */
  let fermeture = false

  let vus = { date: 0, promesse: null }
  const enCours = (frais = false) => {
    if (frais || !vus.promesse || Date.now() - vus.date > 2000) vus = { date: Date.now(), promesse: cmd.processus().catch(() => new Map()) }
    return vus.promesse
  }
  const tourne = async (s, frais = true) => (await enCours(frais)).has(s.image.toLowerCase())

  // ---------- ce qui change en ce moment ----------
  /** nom → ce que Séance lui fait, du plus général au plus précis. Pendant ce temps, un programme fermé n'est pas une panne. */
  const changements = new Map()
  let prevenir = () => {}
  async function pendant(nom, texte, faire) {
    const l = changements.get(nom) ?? changements.set(nom, []).get(nom)
    const c = { texte }
    l.push(c)
    try {
      return await faire()
    } finally {
      l.splice(l.indexOf(c), 1)
      if (!l.length) changements.delete(nom)
      // Ce qu'on a lu pendant le changement n'est plus vrai.
      vus.promesse = memoListe.promesse = null
      prevenir()
    }
  }
  const activite = (nom) => changements.get(nom)?.[0].texte ?? null
  const activites = () => services.filter((s) => changements.has(s.nom)).map((s) => ({ nom: s.nom, titre: s.titre, texte: activite(s.nom) }))

  // ---------- identifiants ----------
  const fichierMdp = join(config.media, 'mots-de-passe.txt')
  const anciens = () => {
    try {
      return identifiantsTexte(readFileSync(fichierMdp, 'utf8'))
    } catch {
      return {}
    }
  }
  async function identifiants() {
    return { ...anciens(), ...((await coffre.lire()) ?? {}) }
  }
  async function garderIdentifiant(nom, id) {
    const tous = (await coffre.lire()) ?? {}
    tous[nom] = { utilisateur: id.utilisateur, motDePasse: id.motDePasse }
    await coffre.ecrire(tous)
  }
  /** L'identifiant de qBittorrent que Séance connaît : le sien, puis celui du coffre, puis celui de l'ancien script. */
  const identifiantQb = async () => (await qb.identifiant?.()) ?? (await identifiants()).qBittorrent ?? null

  // ---------- démarrer, arrêter ----------
  /** Il n'existe pas de qBittorrent sans fenêtre pour Windows : celui-ci garde la sienne cachée, à côté de l'horloge. */
  function sansFenetre() {
    try {
      const texte = readFileSync(qbIni, 'utf8')
      const cache = cacherQb(texte)
      if (cache === texte) return
      writeFileSync(`${qbIni}.seance`, cache)
      renameSync(`${qbIni}.seance`, qbIni)
    } catch {
      // pas encore réglé, ou fichier pris : il s'ouvrira réduit
    }
  }
  async function demarrer(nom, { attendrePort = true } = {}) {
    const s = service(nom)
    if (!installe(s)) throw new Erreur(`${s.titre} n’est pas installé.`, 400)
    arretes.delete(nom)
    let lance
    const parti = new Promise((ok) => (lance = ok))
    const pret = pendant(nom, 'Démarrage…', async () => {
      if (!(await tourne(s))) {
        if (fermeture) throw new Erreur('Séance se ferme.', 409)
        journaliser(`démarrage de ${s.titre}`)
        if (nom === 'qbittorrent') sansFenetre()
        // qBittorrent s'ouvre au pire réduit ; les autres n'ont pas de fenêtre et n'ouvrent pas le navigateur.
        if (nom === 'qbittorrent') cmd.detacher(process.env.ComSpec ?? 'cmd.exe', ['/d', '/c', `start "" /min "${s.exe}" --no-splash`], { windowsVerbatimArguments: true })
        else cmd.detacher(s.exe, ['/nobrowser'], { cwd: dirname(s.exe) })
        vus.promesse = null
      }
      lance()
      if (!(await cmd.attendre(() => cmd.portOuvert(s.port), 90000))) throw new Erreur(`${s.titre} ne répond pas après son démarrage.`)
    })
    if (attendrePort) return pret
    // Personne n'attend la suite, mais le démarrage reste annoncé jusqu'à ce que le programme réponde.
    pret.catch((e) => journaliser(e.message))
    await Promise.race([parti, pret])
  }

  const arreter = (nom, { volontaire = true } = {}) => {
    const s = service(nom)
    if (volontaire) arretes.add(nom)
    return pendant(nom, 'Arrêt…', () => fermer(s))
  }
  async function fermer(s) {
    if (!(await tourne(s))) return
    journaliser(`arrêt de ${s.titre}`)
    try {
      if (s.api) await client(s)('POST', 'system/shutdown', undefined, 10000)
      else await qb.arreter()
    } catch {
      await cmd.tuer(s.image)
    }
    const fini = () => cmd.attendre(async () => !(await tourne(s)), 30000)
    if (!(await fini())) {
      await cmd.tuer(s.image, true)
      if (!(await cmd.attendre(async () => !(await tourne(s)), 10000))) throw new Erreur(`${s.titre} refuse de s’arrêter.`)
    }
    vus.promesse = null
  }

  /** Depuis l'icône à côté de l'horloge : tous les programmes s'arrêtent, même ceux que Séance n'a pas lancés. */
  async function toutArreter() {
    if (taches.occupee()) throw new Erreur('Une installation ou une mise à jour est en cours : réessaie quand elle sera finie.', 409)
    fermeture = true
    const r = await Promise.allSettled(services.map((s) => arreter(s.nom)))
    for (const x of r) if (x.status === 'rejected') journaliser(`fermeture : ${x.reason.message}`)
  }

  /** Une API de Radarr, Sonarr ou Prowlarr prête à répondre (la clé apparaît au premier démarrage). */
  const attendreApi = (s) => cmd.attendre(() => client(s)('GET', 'system/status', undefined, 5000).then(() => true), 120000, 2000)

  // ---------- versions ----------
  const versionDe = async (s) => (installe(s) ? ((await cmd.versionsFichiers([s.exe]))[s.exe] ?? null) : null)
  let derniereVerif = 0
  /** En arrière-plan, au plus toutes les 10 minutes : les sources gardent leurs réponses 6 heures. */
  function verifierMisesAJour(frais = false) {
    if (!frais && Date.now() - derniereVerif < 600_000) return Promise.resolve()
    derniereVerif = Date.now()
    return Promise.allSettled([...services.map((s) => sources.derniere(s, frais)), ...(INSTALLEE ? [sources.node(frais)] : [])])
  }

  // ---------- sous-titres ----------
  const ST = {
    source: [join(RACINE, 'outils', 'sous-titres.js'), join(RACINE, 'outils', 'srtmerger', 'cli', 'index.js')],
    copie: [join(config.outils, 'sous-titres.js'), join(config.outils, 'srtmerger', 'cli', 'index.js')],
    ffmpeg: join(config.outils, 'srtmerger', 'node_modules', 'ffmpeg-static', 'ffmpeg.exe')
  }
  const versionSousTitres = () => {
    try {
      return JSON.parse(readFileSync(join(RACINE, 'outils', 'srtmerger', 'package.json'), 'utf8')).version
    } catch {
      return null
    }
  }
  function sousTitres() {
    const present = ST.copie.every(existsSync) && existsSync(ST.ffmpeg)
    return {
      nom: 'soustitres',
      titre: 'Sous-titres',
      role: 'Trouve, synchronise et intègre les sous-titres dans tes langues (srtmerger)',
      installe: present,
      version: present ? versionSousTitres() : null,
      enMarche: null,
      activite: activite('soustitres'),
      auto: null,
      disponible: present && empreinte(ST.source) !== empreinte(ST.copie) ? versionSousTitres() : null
    }
  }
  /** Une nouvelle Séance apporte ses propres scripts : ceux déjà installés suivent, sans rien télécharger. */
  function rafraichirSousTitres() {
    if (!sousTitres().disponible) return
    try {
      ST.source.forEach((s, i) => copyFileSync(s, ST.copie[i]))
      cpSync(join(RACINE, 'outils', 'srtmerger', 'cli'), join(config.outils, 'srtmerger', 'cli'), { recursive: true, force: true })
    } catch {
      // disque absent : la page Services propose la mise à jour
    }
  }
  /** Le chemin de node, écrit avec les variables de Windows : un nom d'utilisateur accentué ne gêne pas cmd. */
  const cheminPourCmd = (p) => {
    for (const v of ['LOCALAPPDATA', 'ProgramFiles', 'USERPROFILE']) {
      const d = process.env[v]
      if (d && p.toLowerCase().startsWith(d.toLowerCase() + '\\')) return `%${v}%${p.slice(d.length)}`
    }
    return p
  }
  const installerSousTitres = (t) => pendant('soustitres', 'Installation…', () => poserSousTitres(t))
  async function poserSousTitres({ pas }) {
    await pas('Dossiers et script des sous-titres', () => {
      for (const d of ['downloads', join('outils', 'srtmerger')]) mkdirSync(join(config.media, d), { recursive: true })
      for (const d of [config.films, config.series])
        try {
          mkdirSync(d, { recursive: true })
        } catch {
          // disque choisi débranché : la page des dossiers le dira
        }
      copyFileSync(ST.source[0], ST.copie[0])
      cpSync(join(RACINE, 'outils', 'srtmerger'), join(config.outils, 'srtmerger'), { recursive: true, force: true, filter: (f) => !f.includes('node_modules') })
      writeFileSync(join(config.outils, 'sous-titres.cmd'), `@echo off\r\nchcp 65001 >nul\r\n"${cheminPourCmd(process.execPath)}" "%~dp0sous-titres.js" %*\r\n`)
    })
    if (existsSync(ST.ffmpeg)) return
    await pas('Installation de ffmpeg pour les sous-titres', async () => {
      const npm = join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js')
      if (!existsSync(npm)) throw new Erreur('npm est introuvable à côté de Node.js.')
      const r = await cmd.executer(process.execPath, [npm, 'install', '--no-audit', '--no-fund', '--omit=dev'], { cwd: join(config.outils, 'srtmerger'), delai: 20 * 60000 })
      if (r.code !== 0 || !existsSync(ST.ffmpeg)) throw new Erreur(`Installation de ffmpeg impossible : ${(r.erreur.trim().split('\n').at(-1) || `code ${r.code}`).slice(0, 200)}`)
    })
  }

  // ---------- installer ou mettre à jour ----------
  async function telecharger(s, derniere, pas) {
    const fichier = join(telechargements, basename(new URL(derniere.url).pathname))
    await pas(`Téléchargement de ${s.titre} ${derniere.version}`, ({ detail }) =>
      cmd.telecharger(derniere.url, fichier, { sha256: derniere.sha256, progression: (r, total) => detail(total ? `${Math.floor((r / total) * 100)} % de ${octets(total)}` : octets(r)) })
    )
    return fichier
  }

  /** Radarr, Sonarr, Prowlarr : le zip officiel posé dans ProgramData\<Nom>\bin, comme leur installeur. Aucun droit d'administrateur s'il n'y était pas. */
  async function poserArr(s, zip, { pas, note }) {
    const tmp = join(telechargements, s.nom)
    const source = await pas('Décompression', async () => dossierDe(await cmd.extraireZip(zip, tmp), s.image) ?? Promise.reject(new Erreur(`L’archive de ${s.titre} ne contient pas ${s.image}.`)))
    const etait = installe(s)
    if (etait) await pas(`Arrêt de ${s.titre}`, () => arreter(s.nom, { volontaire: false }))
    await pas(etait ? `Remplacement des fichiers de ${s.titre}` : `Installation de ${s.titre}`, async () => {
      const bin = dirname(s.exe)
      try {
        mkdirSync(bin, { recursive: true })
        cpSync(source, bin, { recursive: true, force: true })
      } catch (e) {
        if (!['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e
        // Installé par son installeur officiel dans un dossier protégé : Windows demande l'autorisation une fois.
        note(`Windows demande l’autorisation de mettre à jour ${s.titre}.`)
        const code = await cmd.eleve(join(SYSTEME, 'System32', 'robocopy.exe'), [source, bin, '/E', '/R:3', '/W:2', '/NFL', '/NDL', '/NJH', '/NJS', '/NP'])
        if (code >= 8) throw new Erreur(`Les fichiers de ${s.titre} n’ont pas pu être remplacés (code ${code}).`)
      }
    })
    rmSync(tmp, { recursive: true, force: true })
  }

  /** qBittorrent : son installeur officiel, en silence. Windows demande l'autorisation (Program Files). */
  async function poserQb(s, setup, { pas, note }) {
    const etait = installe(s)
    if (etait && (await tourne(s))) await pas('Fermeture de qBittorrent', () => arreter(s.nom, { volontaire: false }))
    note('Windows demande l’autorisation d’installer qBittorrent.')
    await pas(etait ? 'Mise à jour de qBittorrent' : 'Installation de qBittorrent', async () => {
      const code = await cmd.eleve(setup, ['/S'])
      if (code !== 0) throw new Erreur(`L’installeur de qBittorrent s’est arrêté (code ${code}).`)
      if (!(await cmd.attendre(() => installe(s), 30000))) throw new Erreur('qBittorrent reste introuvable après son installation.')
    })
  }

  /** Installe ce qui manque, met à jour ce qui est ancien. Renvoie true si quelque chose a changé. */
  async function installerService(s, t) {
    const derniere = await t.pas(`Dernière version de ${s.titre}`, () => sources.derniere(s, true))
    const v = await versionDe(s)
    if (v && comparer(v, derniere.version) >= 0) {
      t.note(`${s.titre} ${v} est à jour.`)
      return false
    }
    await pendant(s.nom, installe(s) ? 'Mise à jour…' : 'Installation…', async () => {
      const tournait = installe(s) && (await tourne(s))
      const fichier = await telecharger(s, derniere, t.pas)
      try {
        if (s.api) await poserArr(s, fichier, t)
        else await poserQb(s, fichier, t)
      } finally {
        rmSync(fichier, { force: true })
      }
      if (tournait) await t.pas(`Redémarrage de ${s.titre}`, () => demarrer(s.nom))
    })
    return true
  }

  // ---------- relier ----------
  const preparerQb = (t) => pendant('qbittorrent', 'Réglage…', () => reglerQbittorrent(t))
  async function reglerQbittorrent({ pas, note }) {
    const s = service('qbittorrent')
    const ini = qbIni
    const lire = () => (existsSync(ini) ? readFileSync(ini, 'utf8') : '')
    const connecter = async (id) => {
      if (!(await cmd.attendre(() => cmd.portOuvert(s.port), 45000))) return false
      try {
        await qb.connecter(id)
        return true
      } catch {
        return false
      }
    }
    let id = await identifiantQb()
    if (id && iniPret(lire())) {
      if (!(await tourne(s))) await pas('Démarrage de qBittorrent', () => demarrer('qbittorrent'))
      if (await connecter(id)) {
        await pas('Catégories de qBittorrent', () => Promise.all([config.categorie, config.categorieSeries].map((c) => qb.creerCategorie(c, join(config.media, 'downloads')))))
        return id
      }
      note('qBittorrent refuse l’identifiant connu : Séance le remplace.')
    }
    id ??= { utilisateur: 'admin', motDePasse: nouveauMotDePasse() }
    await garderIdentifiant('qBittorrent', id)
    if (await tourne(s)) await pas('Fermeture de qBittorrent pour le régler', () => arreter('qbittorrent', { volontaire: false }))
    await pas('Interface web et dossiers de qBittorrent', () => {
      mkdirSync(dirname(ini), { recursive: true })
      const texte = lire()
      if (texte && !existsSync(`${ini}.avant-seance`)) copyFileSync(ini, `${ini}.avant-seance`)
      const tmp = `${ini}.seance`
      writeFileSync(tmp, reglerQb(texte, { identifiant: id, telechargements: join(config.media, 'downloads') }))
      renameSync(tmp, ini)
      const cat = join(dirname(ini), 'categories.json')
      writeFileSync(cat, reglerCategories(existsSync(cat) ? readFileSync(cat, 'utf8') : '', [config.categorie, config.categorieSeries], join(config.media, 'downloads')))
    })
    await pas('Démarrage de qBittorrent', () => demarrer('qbittorrent'))
    await pas('Connexion de Séance à qBittorrent', async () => {
      if (!(await connecter(id))) throw new Erreur('qBittorrent refuse l’identifiant que Séance vient de lui donner.')
    })
    return id
  }

  async function relierTout(t) {
    const { pas } = t
    const [qbS, prowlarr, radarr, sonarr] = ['qbittorrent', 'prowlarr', 'radarr', 'sonarr'].map(service)
    let qbId = null
    if (installe(qbS)) qbId = await preparerQb(t).catch(() => null)
    const prets = []
    for (const s of [prowlarr, radarr, sonarr].filter(installe)) {
      try {
        await pas(`${s.titre} prêt`, async () => {
          await demarrer(s.nom)
          if (!(await attendreApi(s))) throw new Erreur(`${s.titre} ne répond pas.`)
          await securiser(client(s), s.titre, garderIdentifiant)
        })
        prets.push(s.nom)
      } catch {
        // l'étape est marquée en échec, on continue avec les autres
      }
    }
    const ok = (s) => prets.includes(s.nom)
    const echecs = []
    const essayer = (texte, f) => pas(texte, f).catch((e) => echecs.push(e.message))
    if (ok(radarr)) await essayer('Radarr relié aux dossiers, aux sous-titres et à qBittorrent', () => relierRadarr(client(radarr), config, qbId))
    if (ok(sonarr)) await essayer('Sonarr relié aux dossiers, aux sous-titres et à qBittorrent', () => relierSonarr(client(sonarr), config, qbId))
    if (ok(prowlarr)) {
      const apps = [radarr, sonarr].filter(ok).map((s) => ({ nom: s.titre, base: s.adresse, prowlarr: prowlarr.adresse, cle: cleApi(s.fichierConfig) }))
      if (apps.length) await essayer('Prowlarr donne ses sources à Radarr et Sonarr', () => relierProwlarr(client(prowlarr), apps))
    }
    const manquants = [qbS, prowlarr, radarr, sonarr].filter((s) => !installe(s) || (s !== qbS && !ok(s)) || (s === qbS && !qbId))
    if (manquants.length || echecs.length) throw new Erreur(`Liaison incomplète : ${[...manquants.map((s) => s.titre), ...echecs].join(', ')}.`)
  }

  // ---------- Séance elle-même ----------
  async function infosSeance() {
    const n = sources.connue('node')
    return {
      nom: 'seance',
      titre: 'Séance',
      version: VERSION,
      node: process.versions.node,
      nodeDisponible: INSTALLEE && n && comparer(process.versions.node, n.version) < 0 ? n.version : null,
      avecWindows: avecWindows(),
      installee: INSTALLEE,
      dossier: INSTALLEE ? BASE : RACINE,
      media: config.media
    }
  }

  /** Séance va redémarrer d'elle-même : l'interface ne doit pas y voir une panne. */
  let relance = false
  /** Le nouveau Node.js est posé à côté (node-suivant) ; lancer.cmd l'échange au redémarrage. */
  async function mettreAJourNode(t) {
    if (!INSTALLEE) throw new Erreur('Séance tourne depuis le projet : Node.js se met à jour à part.', 400)
    const n = await t.pas('Dernière version de Node.js', () => sources.node(true))
    if (comparer(process.versions.node, n.version) >= 0) return t.note(`Node.js ${process.versions.node} est à jour.`)
    const zip = await telecharger({ titre: 'Node.js' }, n, t.pas)
    await t.pas('Préparation du nouveau moteur', async () => {
      const tmp = join(telechargements, 'node')
      await cmd.extraireZip(zip, tmp)
      const d = dossierDe(tmp, 'node.exe', 1)
      if (!d) throw new Erreur('Archive de Node.js inattendue.')
      rmSync(join(BASE, 'node-suivant'), { recursive: true, force: true })
      renameSync(d, join(BASE, 'node-suivant'))
      rmSync(tmp, { recursive: true, force: true })
      rmSync(zip, { force: true })
    })
    t.note('Séance redémarre pour utiliser le nouveau moteur.')
    // Le temps que l'interface l'apprenne : elle relit l'état toutes les 2 secondes.
    relance = true
    setTimeout(relancerSeance, 4000)
  }

  // ---------- surveillance ----------
  /** Au lancement de Séance : ce qui doit rester lancé démarre, sans attendre. */
  async function demarrerAuto() {
    for (const s of services) {
      if (!installe(s) || !auto(s.nom) || (await tourne(s, false))) continue
      await demarrer(s.nom, { attendrePort: false }).catch((e) => journaliser(`démarrage automatique de ${s.titre} : ${e.message}`))
    }
  }

  /** Un programme qui doit rester lancé et s'est arrêté seul est relancé, trois fois par heure au plus. */
  async function veiller() {
    if (fermeture || taches.occupee()) return
    for (const s of services) {
      if (!installe(s) || !auto(s.nom) || arretes.has(s.nom) || changements.has(s.nom) || (await tourne(s))) continue
      const recentes = (relances.get(s.nom) ?? []).filter((d) => Date.now() - d < 3600_000)
      if (recentes.length >= 3) continue
      relances.set(s.nom, [...recentes, Date.now()])
      journaliser(`${s.titre} s’est arrêté : relance`)
      await demarrer(s.nom, { attendrePort: false }).catch((e) => journaliser(`relance de ${s.titre} : ${e.message}`))
    }
  }
  function surveiller(ms = 30000) {
    rafraichirSousTitres()
    void demarrerAuto().then(() => verifierMisesAJour())
    const m = setInterval(() => void veiller(), ms)
    m.unref()
    return () => clearInterval(m)
  }

  // ---------- ce que voit l'interface ----------
  async function liste() {
    const p = await enCours()
    const versions = await cmd.versionsFichiers(services.filter(installe).map((s) => s.exe))
    void verifierMisesAJour()
    const programmes = services.map((s) => {
      const present = installe(s)
      const version = present ? (versions[s.exe] ?? null) : null
      const derniere = sources.connue(s.nom)?.version ?? null
      return {
        nom: s.nom,
        titre: s.titre,
        role: s.role,
        installe: present,
        version,
        enMarche: present && p.has(s.image.toLowerCase()),
        activite: activite(s.nom),
        auto: auto(s.nom),
        disponible: present && version && derniere && comparer(version, derniere) < 0 ? derniere : null,
        adresse: s.adresse
      }
    })
    return { services: [...programmes, sousTitres()], seance: await infosSeance(), tache: taches.etat() }
  }

  let memoListe = { date: 0, promesse: null }
  /** Pour l'état général (relu toutes les 2 secondes) : ce qui manque, ce qui est arrêté, l'opération en cours. */
  async function resume() {
    const avant = activites()
    if (!memoListe.promesse || Date.now() - memoListe.date > 3000) memoListe = { date: Date.now(), promesse: liste() }
    const l = await memoListe.promesse.catch(() => null)
    if (!l) return null
    const t = taches.etat()
    // Ce qui vient de finir compte encore : la liste a pu être lue pendant le changement.
    const apres = activites()
    const enChangement = [...apres, ...avant.filter((a) => !apres.some((b) => b.nom === a.nom))]
    return {
      activites: enChangement,
      manquants: l.services.filter((s) => !s.installe).map((s) => s.titre),
      arretes: l.services.filter((s) => s.installe && s.enMarche === false && !enChangement.some((a) => a.nom === s.nom)).map((s) => ({ nom: s.nom, titre: s.titre })),
      misesAJour: l.services.filter((s) => s.disponible).length + (l.seance.nodeDisponible ? 1 : 0),
      tache: t && { titre: t.titre, fin: t.fin, erreur: t.erreur, redemarre: relance }
    }
  }

  const lancer = (titre, travail) => {
    if (fermeture) throw new Erreur('Séance se ferme.', 409)
    memoListe.promesse = null
    return taches.lancer(titre, travail)
  }

  const routes = {
    'GET systeme': liste,
    'POST systeme/verifier': async () => {
      await verifierMisesAJour(true)
      return liste()
    },
    /** Tout : sous-titres, programmes (installés ou mis à jour), puis liaison. Lancé aussi par installer.ps1. */
    'POST systeme/installer': () =>
      lancer('Installation et mises à jour', async (t) => {
        const echecs = []
        const essayer = (titre, f) => f().catch((e) => echecs.push(`${titre} (${e.message})`))
        await essayer('Sous-titres', () => installerSousTitres(t))
        for (const s of services) await essayer(s.titre, () => installerService(s, t))
        await essayer('Liaison', () => relierTout(t))
        if (echecs.length) throw new Erreur(`Terminé avec des erreurs : ${echecs.join(' ; ')}`)
      }),
    'POST systeme/relier': () => lancer('Liaison des programmes', relierTout),
    'GET systeme/identifiants': async () => {
      const ids = await identifiants()
      return services.filter((s) => ids[s.titre]).map((s) => ({ titre: s.titre, adresse: s.adresse, utilisateur: ids[s.titre].utilisateur, motDePasse: ids[s.titre].motDePasse }))
    },
    'POST systeme/:nom/installer': ([nom]) => {
      if (nom === 'seance') return lancer('Mise à jour du moteur de Séance', mettreAJourNode)
      if (nom === 'soustitres') return lancer('Sous-titres', installerSousTitres)
      const s = service(nom)
      const neuf = !installe(s)
      return lancer(neuf ? `Installation de ${s.titre}` : `Mise à jour de ${s.titre}`, async (t) => {
        await installerService(s, t)
        if (neuf) await relierTout(t)
      })
    },
    'POST systeme/:nom/demarrer': async ([nom]) => void (await demarrer(nom)),
    'POST systeme/:nom/arreter': async ([nom]) => void (await arreter(nom)),
    'POST systeme/:nom/redemarrer': async ([nom]) => {
      if (nom === 'seance') return void setTimeout(relancerSeance, 200)
      if (taches.occupee()) throw new Erreur('Patiente : une opération est en cours.', 409)
      await pendant(service(nom).nom, 'Redémarrage…', async () => {
        await arreter(nom, { volontaire: false })
        await demarrer(nom)
      })
    },
    'PUT systeme/:nom': async ([nom], { auto: oui, avecWindows: auDemarrage }) => {
      if (nom === 'seance') return void (await reglerAvecWindows(auDemarrage === true))
      service(nom)
      const e = lireEtat()
      e.auto = { ...e.auto, [nom]: oui === true }
      mkdirSync(donnees, { recursive: true })
      writeFileSync(fichierEtat, JSON.stringify(e, null, 2))
      memoListe.promesse = null
    }
  }

  /** `f` est appelée quand un programme vient de changer d'état : ce qu'on savait de lui est à relire. */
  const surChangement = (f) => (prevenir = f)

  return { surChangement, routes, liste, resume, surveiller, demarrerAuto, veiller, demarrer, arreter, toutArreter, taches, identifiants }
}
