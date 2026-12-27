// Où vont les films et les séries, et sous quels noms de dossiers. Le choix est gardé dans donnees/config.json ;
// Radarr et Sonarr déplacent eux-mêmes ce qui est déjà là. En Docker, le dossier dépend du montage : .env le décide.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { mkdtemp, readdir, rmdir, stat, statfs } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, resolve, sep } from 'node:path'
import { Erreur } from './arr.js'
import { filmsPourJellyfin, RANGEMENT_SERIES, seriesPourJellyfin } from './noms.js'

const pause = (ms) => new Promise((ok) => setTimeout(ok, ms))
const plat = (c) => resolve(c).toLowerCase().replace(/[\\/]+$/, '')
/** dedans('D:\\Films\\x', 'D:\\Films') : le même dossier compte aussi. */
export const dedans = (chemin, dossier) => plat(chemin) === plat(dossier) || plat(chemin).startsWith(plat(dossier) + sep)

/** Tous les dossiers où Séance a rangé des vidéos : ce qui n'a pas été déplacé reste lisible. */
export const dossiersVideos = (config) => [config.media, config.films, config.series, ...(config.anciensDossiers ?? [])]

const libre = async (chemin) => {
  try {
    const s = await statfs(chemin)
    return s.bavail * s.bsize
  } catch {
    return null
  }
}

export function creerDossiers({ config, radarr, sonarr, oublier = () => {} }) {
  const LOGICIELS = {
    films: { app: radarr, liste: 'movie', editeur: 'movie/editor', ids: 'movieIds', poids: (m) => m.sizeOnDisk ?? m.movieFile?.size ?? 0 },
    series: { app: sonarr, liste: 'series', editeur: 'series/editor', ids: 'seriesIds', poids: (s) => s.statistics?.sizeOnDisk ?? 0 }
  }
  let rangement = false

  /** Un déplacement est-il en cours ? */
  const deplace = async (type) => {
    const l = await LOGICIELS[type].app('GET', 'command').catch(() => [])
    return [l].flat().some((c) => /^(Bulk)?Move(Movie|Series)$/.test(c?.name) && ['queued', 'started'].includes(c.status))
  }

  function verifier(type, brut) {
    if (typeof brut !== 'string' || !isAbsolute(brut.trim())) throw new Erreur('Donne un chemin complet, par exemple D:\\Films.', 400)
    const chemin = resolve(brut.trim())
    if (dirname(chemin) === chemin) throw new Erreur('Choisis un dossier, pas un disque entier.', 400)
    const autre = config[type === 'films' ? 'series' : 'films']
    if (dedans(chemin, autre) || dedans(autre, chemin)) throw new Erreur('Les films et les séries doivent être dans deux dossiers séparés.', 400)
    const { SystemRoot, ProgramFiles, ProgramData, LOCALAPPDATA, APPDATA } = process.env
    const systeme = [SystemRoot, ProgramFiles, process.env['ProgramFiles(x86)'], ProgramData, LOCALAPPDATA && join(LOCALAPPDATA, 'Seance'), APPDATA].filter(Boolean)
    const prives = [join(config.media, 'downloads'), config.outils, config.donnees].filter(Boolean)
    if (systeme.some((d) => dedans(chemin, d)) || prives.some((d) => dedans(chemin, d) || dedans(d, chemin))) throw new Erreur('Ce dossier sert déjà à Windows ou à Séance. Choisis-en un autre.', 400)
    return chemin
  }

  async function preparer(chemin) {
    try {
      mkdirSync(chemin, { recursive: true })
      await rmdir(await mkdtemp(join(chemin, '.seance-')))
    } catch {
      throw new Erreur('Séance ne peut pas écrire dans ce dossier.', 400)
    }
  }

  function retenir(valeurs) {
    const f = join(config.donnees, 'config.json')
    const avant = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {}
    mkdirSync(config.donnees, { recursive: true })
    writeFileSync(`${f}.tmp`, JSON.stringify({ ...avant, ...valeurs }, null, 2))
    renameSync(`${f}.tmp`, f)
    Object.assign(config, valeurs)
  }

  async function changer(type, brut, deplacer) {
    const { app, liste, editeur, ids, poids } = LOGICIELS[type]
    const ancien = config[type]
    const chemin = verifier(type, brut)
    if (plat(chemin) === plat(ancien)) return { deplaces: 0 }
    if (await deplace(type)) throw new Erreur('Un déplacement est déjà en cours. Attends qu’il finisse.', 409)
    await preparer(chemin)
    const aDeplacer = deplacer ? (await app('GET', liste)).filter((x) => x.path && dedans(x.path, ancien)) : []
    const total = aDeplacer.reduce((a, x) => a + poids(x), 0)
    // Sur le même disque, rien n'est copié.
    const disque = (c) => stat(c).then((s) => s.dev, () => null)
    const place = await libre(chemin)
    if (total && place !== null && place < total && (await disque(ancien)) !== (await disque(chemin))) throw new Erreur('Il n’y a pas assez de place sur ce disque pour tout déplacer.', 400)
    if (!(await app('GET', 'rootfolder')).some((d) => plat(d.path) === plat(chemin))) await app('POST', 'rootfolder', { path: chemin })
    if (aDeplacer.length) await app('PUT', editeur, { [ids]: aDeplacer.map((x) => x.id), rootFolderPath: chemin, moveFiles: true }, 120000)
    const anciens = [...new Set([...(config.anciensDossiers ?? []), ancien])].filter((d) => !dedans(d, config.media) && plat(d) !== plat(chemin))
    retenir({ [type]: chemin, anciensDossiers: anciens })
    oublier()
    return { deplaces: aDeplacer.length }
  }

  /** Les séries déjà là prennent les nouveaux noms : leur dossier d'abord, puis les saisons et les fichiers. */
  async function renommerSeries() {
    const series = await sonarr('GET', 'series')
    for (const racine of new Set(series.map((s) => s.rootFolderPath ?? dirname(s.path))))
      await sonarr('PUT', 'series/editor', { seriesIds: series.filter((s) => (s.rootFolderPath ?? dirname(s.path)) === racine).map((s) => s.id), rootFolderPath: racine, moveFiles: true }, 120000)
    for (let i = 0; i < 600 && (await deplace('series')); i++) await pause(1000)
    if (series.length) await sonarr('POST', 'command', { name: 'RenameSeries', seriesIds: series.map((s) => s.id) })
    oublier()
  }

  const routes = {
    'GET dossiers': async () => {
      const un = async (type, conforme) => {
        const naming = await LOGICIELS[type].app('GET', 'config/naming').catch(() => null)
        return { chemin: config[type], libre: await libre(config[type]), jellyfin: naming && conforme(naming), deplacement: await deplace(type) }
      }
      const [films, series] = await Promise.all([un('films', filmsPourJellyfin), un('series', seriesPourJellyfin)])
      return { films, series: { ...series, deplacement: series.deplacement || rangement }, modifiable: !config.docker }
    },
    /** Les dossiers d'un dossier, pour choisir sans taper. Sans chemin : les disques. */
    'GET dossiers/parcourir': async (_, __, params) => {
      if (config.docker) throw new Erreur('En Docker, le dossier des médias se règle avec le script d’installation.', 400)
      const demande = params.get('chemin') ?? ''
      if (!demande && process.platform === 'win32') {
        const disques = await Promise.all([...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(async (l) => ((await stat(`${l}:\\`).catch(() => null)) ? { nom: `${l}:`, chemin: `${l}:\\` } : null)))
        return { chemin: '', parent: null, racine: false, libre: null, dossiers: disques.filter(Boolean) }
      }
      if (demande && !isAbsolute(demande)) throw new Erreur('Donne un chemin complet, par exemple D:\\Films.', 400)
      let chemin = resolve(demande || '/')
      // Un dossier pas encore créé : on montre celui qui le contiendra.
      while (!existsSync(chemin) && dirname(chemin) !== chemin) chemin = dirname(chemin)
      const contenu = await readdir(chemin, { withFileTypes: true }).catch(() => {
        throw new Erreur('Séance ne peut pas ouvrir ce dossier.', 400)
      })
      const racine = dirname(chemin) === chemin
      return {
        chemin,
        racine,
        parent: racine ? (process.platform === 'win32' ? '' : null) : dirname(chemin),
        libre: await libre(chemin),
        dossiers: contenu.filter((d) => d.isDirectory() && !/^[.$]|^System Volume Information$/.test(d.name)).map((d) => ({ nom: basename(d.name), chemin: join(chemin, d.name) })).sort((a, b) => a.nom.localeCompare(b.nom)).slice(0, 500)
      }
    },
    'PUT dossiers': async (_, { type, chemin, deplacer }) => {
      if (config.docker) throw new Erreur('En Docker, le dossier des médias se règle avec le script d’installation.', 400)
      if (!Object.hasOwn(LOGICIELS, type)) throw new Erreur('Demande illisible.', 400)
      return changer(type, chemin, deplacer === true)
    },
    'POST dossiers/jellyfin': async () => {
      if (rangement || (await deplace('series'))) throw new Erreur('Un déplacement est déjà en cours. Attends qu’il finisse.', 409)
      const n = await sonarr('GET', 'config/naming')
      await sonarr('PUT', `config/naming/${n.id}`, { ...n, renameEpisodes: true, ...RANGEMENT_SERIES })
      rangement = true
      void renommerSeries().catch(() => {}).finally(() => (rangement = false))
    }
  }
  return { routes }
}
