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
  portTelephone: 7911,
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

/** En conteneur (docker compose), les programmes sont à côté, sur le réseau Docker, et rien de Windows n'existe. */
const defautDocker = {
  media: '/data',
  radarr: 'http://radarr:7878',
  sonarr: 'http://sonarr:8989',
  prowlarr: 'http://prowlarr:9696',
  qbittorrent: 'http://qbittorrent:8090',
  qbittorrentExe: '',
  configRadarr: '/config-arr/radarr/config.xml',
  configSonarr: '/config-arr/sonarr/config.xml',
  configProwlarr: '/config-arr/prowlarr/config.xml'
}
/** Réglages que docker-compose.yml peut donner par l'environnement (en Docker seulement). */
const ENVIRONNEMENT = {
  port: 'SEANCE_PORT',
  portTelephone: 'SEANCE_PORT_TELEPHONE',
  media: 'SEANCE_MEDIA',
  radarr: 'SEANCE_RADARR',
  sonarr: 'SEANCE_SONARR',
  prowlarr: 'SEANCE_PROWLARR',
  qbittorrent: 'SEANCE_QBITTORRENT',
  configRadarr: 'SEANCE_CONFIG_RADARR',
  configSonarr: 'SEANCE_CONFIG_SONARR',
  configProwlarr: 'SEANCE_CONFIG_PROWLARR'
}
const liste = (texte) => String(texte ?? '').split(/[\s,]+/).filter(Boolean)
/** « https://Films.exemple.fr/ » est compris ; une adresse en chiffres ou un nom sans point, non : pas de certificat. */
function domaine(texte) {
  if (!texte) return null
  const nom = texte.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '')
  if (!/^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/.test(nom)) throw new Error(`SEANCE_DOMAINE : « ${texte} » n’est pas un nom de domaine (ex. films.exemple.fr).`)
  return nom
}

/** `donnees/config.json` (facultatif) remplace les valeurs par défaut. Ex. : { "media": "D:\\Media" }. Les dossiers choisis dans l'interface (films, series) y sont aussi. */
export function lireConfig(env = process.env) {
  const docker = env.SEANCE_DOCKER === '1'
  const f = join(DONNEES, 'config.json')
  const c = { ...defaut, ...(docker ? defautDocker : {}), ...(existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {}) }
  if (docker) for (const [cle, nom] of Object.entries(ENVIRONNEMENT)) if (env[nom]) c[cle] = cle.startsWith('port') ? Number(env[nom]) : env[nom]
  // En conteneur, seul le dossier monté existe : pas de choix à part.
  if (docker) for (const cle of ['films', 'series', 'anciensDossiers']) delete c[cle]
  const dossiers = { ...c, films: c.films ?? join(c.media, 'films'), series: c.series ?? join(c.media, 'series'), outils: join(c.media, 'outils') }
  if (!docker) return dossiers
  return {
    ...dossiers,
    // Le journal des sous-titres reste avec les données de Séance, et le script est celui de l'image.
    outils: join(DONNEES, 'outils'),
    scriptSousTitres: join(racine, 'outils', 'sous-titres.js'),
    docker: {
      /** Les ports vus de l'extérieur du conteneur. */
      port: Number(env.SEANCE_PORT_PUBLIC) || c.port,
      portTelephone: Number(env.SEANCE_PORT_TELEPHONE_PUBLIC) || c.portTelephone,
      /** Adresses du serveur sur le réseau local, pour le téléphone. */
      adresses: liste(env.SEANCE_ADRESSE),
      /** Adresses supplémentaires admises sans code (la passerelle du réseau Docker l'est déjà). */
      sources: liste(env.SEANCE_SOURCES),
      accesReseau: env.SEANCE_ACCES_RESEAU === '1',
      /** Le nom sur Internet, derrière le relais HTTPS (docker-compose.internet.yml). */
      domaine: domaine(env.SEANCE_DOMAINE),
      /** Jellyfin fait partie de la pile (docker-compose.jellyfin.yml). Sans lui, l'appareil qui demande un film l'enregistre chez lui. */
      jellyfin: env.SEANCE_JELLYFIN === '1',
      /** Les pages des programmes, telles que le navigateur les ouvre. */
      pages: { qbittorrent: env.SEANCE_OUVRIR_QBITTORRENT, prowlarr: env.SEANCE_OUVRIR_PROWLARR, radarr: env.SEANCE_OUVRIR_RADARR, sonarr: env.SEANCE_OUVRIR_SONARR }
    }
  }
}

export function cleApi(fichier) {
  try {
    return /<ApiKey>([^<]+)</.exec(readFileSync(fichier, 'utf8'))?.[1] ?? ''
  } catch {
    return ''
  }
}
