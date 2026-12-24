// Réglages. Les clés API sont lues dans les fichiers de Radarr, Sonarr et Prowlarr : rien à recopier ici.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const racine = join(import.meta.dirname, '..')
const programData = process.env.ProgramData ?? 'C:\\ProgramData'

/** Le dossier de l'application (serveur, interface, outils). */
export const RACINE = racine
/**
 * Installée par installer.ps1, Séance vit dans %LOCALAPPDATA%\Seance : app\ (ce dossier), node\, donnees\ et lancer.cmd.
 * Les données restent à côté de l'application : une mise à jour remplace app\ sans les toucher.
 */
export const BASE = join(racine, '..')
export const INSTALLEE = existsSync(join(BASE, 'lancer.cmd')) && existsSync(join(BASE, 'node', 'node.exe'))
export const DONNEES = process.env.SEANCE_DONNEES ?? join(INSTALLEE ? BASE : racine, 'donnees')
export const VERSION = (() => {
  try {
    return JSON.parse(readFileSync(join(racine, 'package.json'), 'utf8')).version
  } catch {
    return '0.0.0'
  }
})()

const defaut = {
  port: 7900,
  media: 'C:\\Media',
  radarr: 'http://127.0.0.1:7878',
  sonarr: 'http://127.0.0.1:8989',
  prowlarr: 'http://127.0.0.1:9696',
  qbittorrent: 'http://127.0.0.1:8090',
  qbittorrentExe: join(process.env.ProgramFiles ?? 'C:\\Program Files', 'qBittorrent', 'qbittorrent.exe'),
  categorie: 'radarr',
  categorieSeries: 'sonarr',
  langueSousTitres: 'fre',
  configRadarr: join(programData, 'Radarr', 'config.xml'),
  configSonarr: join(programData, 'Sonarr', 'config.xml'),
  configProwlarr: join(programData, 'Prowlarr', 'config.xml')
}

/** `donnees/config.json` (facultatif) remplace les valeurs par défaut. Ex. : { "media": "D:\\Media" } */
export function lireConfig() {
  const f = join(DONNEES, 'config.json')
  const c = { ...defaut, ...(existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {}) }
  return { ...c, films: join(c.media, 'films'), series: join(c.media, 'series'), outils: join(c.media, 'outils') }
}

export function cleApi(fichier) {
  try {
    return /<ApiKey>([^<]+)</.exec(readFileSync(fichier, 'utf8'))?.[1] ?? ''
  } catch {
    return ''
  }
}
