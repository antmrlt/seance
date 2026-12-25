// Le vrai gestionnaire des programmes (serveur/systeme), branché sur un faux Windows : rien n'est lancé, téléchargé ni installé.
// Les « programmes » sont des fichiers texte qui contiennent leur version.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { creerSysteme } from '../serveur/systeme/systeme.js'
import { reglerQb } from '../serveur/systeme/liaison.js'

const pause = (ms) => new Promise((ok) => setTimeout(ok, ms))

export function systemeFaux({ config, qb, cle, enMarche = ['qbittorrent.exe', 'radarr.exe', 'prowlarr.exe', 'sonarr.exe'], dernieres = {} }) {
  const bin = join(config.media, 'programmes')
  const exe = (titre) => join(bin, titre, `${titre}.exe`)
  const poser = (titre, version) => {
    mkdirSync(dirname(exe(titre)), { recursive: true })
    writeFileSync(exe(titre), version)
  }
  poser('qBittorrent', '4.6.3')
  poser('Prowlarr', '3.2.1.5871')
  poser('Radarr', '7.1.2.11103')
  poser('Sonarr', '4.0.14.2939')
  const arr = (nom, titre, api, port) => ({ nom, titre, role: { Prowlarr: 'Cherche dans les sources', Radarr: 'Trouve, range et renomme les films', Sonarr: 'Trouve, range et renomme les séries' }[titre], api, github: `${titre}/${titre}`, motifZip: /x64\.zip$/, image: `${titre}.exe`, exe: exe(titre), fichierConfig: cle, adresse: config[nom], port })
  const services = [
    { nom: 'qbittorrent', titre: 'qBittorrent', role: 'Télécharge les versions choisies', image: 'qbittorrent.exe', exe: exe('qBittorrent'), adresse: config.qbittorrent, port: 1 },
    arr('prowlarr', 'Prowlarr', 'v1', 2),
    arr('radarr', 'Radarr', 'v3', 3),
    arr('sonarr', 'Sonarr', 'v3', 4)
  ]
  const tournent = new Set(enMarche)
  const appels = []
  /** `rythme.attendre` : une promesse qui retient les programmes au démarrage et l'installeur de qBittorrent. */
  const rythme = { attendre: null }
  const versions = { qbittorrent: '5.3.0', prowlarr: '3.2.1.5871', radarr: '7.1.2.11103', sonarr: '4.0.20.3014', ...dernieres }
  const url = (s) => (s.nom === 'qbittorrent' ? `https://exemple.test/qbittorrent_${versions.qbittorrent}_x64_setup.exe` : `https://exemple.test/${s.titre}.main.${versions[s.nom]}.win-x64.zip`)

  const cmd = {
    pause,
    processus: async () => new Map([...tournent].map((n) => [n, [1]])),
    detacher: (programme, args = []) => {
      appels.push(['detacher', basename(programme), ...args])
      const s = services.find((x) => programme === x.exe || args.join(' ').includes(x.exe))
      if (s) tournent.add(s.image.toLowerCase())
    },
    tuer: async (image, force) => {
      appels.push(['tuer', image, Boolean(force)])
      if (force) tournent.delete(image.toLowerCase())
    },
    portOuvert: async (port) => {
      await rythme.attendre
      return services.some((s) => s.port === port && tournent.has(s.image.toLowerCase()))
    },
    attendre: async (condition) => {
      for (let i = 0; i < 10; i++) {
        try {
          if (await condition()) return true
        } catch {
          // pas encore
        }
        await pause(10)
      }
      return false
    },
    versionsFichiers: async (chemins) => Object.fromEntries(chemins.map((c) => [c, readFileSync(c, 'utf8')])),
    telecharger: async (adresse, fichier, { progression } = {}) => {
      appels.push(['telecharger', adresse])
      progression?.(50, 100)
      mkdirSync(dirname(fichier), { recursive: true })
      writeFileSync(fichier, basename(new URL(adresse).pathname))
      return fichier
    },
    /** Le « zip » contient Titre/Titre.exe, à la version écrite dans son nom. */
    extraireZip: async (zip, dossier) => {
      const [, titre, version] = /^(\w+)\.\w+\.([\d.]+)\.win/.exec(readFileSync(zip, 'utf8'))
      mkdirSync(join(dossier, titre), { recursive: true })
      writeFileSync(join(dossier, titre, `${titre}.exe`), version)
      return dossier
    },
    eleve: async (programme, args) => {
      await rythme.attendre
      appels.push(['eleve', basename(programme), ...args])
      const v = /qbittorrent_([\d.]+)_x64/.exec(readFileSync(programme, 'utf8'))?.[1]
      if (v) poser('qBittorrent', v)
      return 0
    },
    /** Seul npm install passe par ici : il « installe » ffmpeg. */
    executer: async (programme, args = [], { cwd } = {}) => {
      appels.push(['executer', ...args.map((x) => basename(String(x)))])
      if (cwd && args.includes('install')) {
        mkdirSync(join(cwd, 'node_modules', 'ffmpeg-static'), { recursive: true })
        writeFileSync(join(cwd, 'node_modules', 'ffmpeg-static', 'ffmpeg.exe'), '')
      }
      return { code: 0, sortie: '', erreur: '' }
    }
  }

  const cache = new Map()
  const sources = {
    derniere: async (s) => {
      const v = { version: versions[s.nom], url: url(s) }
      cache.set(s.nom, v)
      return v
    },
    node: async () => ({ version: '99.0.0', url: 'https://exemple.test/node.zip', sha256: 'x' }),
    connue: (nom) => cache.get(nom)
  }

  // qBittorrent est déjà réglé avec l'identifiant que le faux qBittorrent accepte.
  const qbIni = join(config.media, 'qBittorrent', 'qBittorrent.ini')
  const identifiant = { utilisateur: 'admin', motDePasse: 'bon' }
  mkdirSync(dirname(qbIni), { recursive: true })
  writeFileSync(qbIni, reglerQb('', { identifiant, telechargements: join(config.media, 'downloads') }))
  let coffre = { qBittorrent: identifiant }
  let avecWindows = true
  const systeme = creerSysteme({
    config,
    donnees: join(config.media, 'donnees'),
    qb,
    coffre: { lire: async () => coffre, ecrire: async (v) => (coffre = v) },
    cmd,
    sources,
    services,
    qbIni,
    windows: { avecWindows: () => avecWindows, reglerAvecWindows: async (v) => (avecWindows = v), relancerSeance: () => appels.push(['relancer']) }
  })
  return { systeme, rythme, appels, tournent, exe, poser, coffre: () => coffre, qbIni }
}
