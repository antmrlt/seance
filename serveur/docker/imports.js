// Les sous-titres en conteneur. Sous Windows, Radarr et Sonarr lancent eux-mêmes le script après un import ; leurs
// images Docker n'ont ni Node ni ffmpeg. C'est donc Séance qui suit leur historique et lance le script chez elle.
// Rien n'est perdu si elle était arrêtée au moment de l'import : l'historique l'attend.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

/** Un fichier à la fois, jusqu'au bout. Le script écrit son journal ; s'il ne démarre même pas, ça se voit ici. */
const lancerScript = (script) => (fichier, id, app) =>
  new Promise((ok) => {
    let erreur = ''
    const p = spawn(process.execPath, [script, fichier, String(id), app], { stdio: ['ignore', 'ignore', 'pipe'] })
    p.stderr.on('data', (d) => (erreur = (erreur + d).slice(-2000)))
    p.on('error', ok)
    p.on('close', (code) => {
      if (code) console.error(`sous-titres : le script s’est arrêté (code ${code}).\n${erreur}`)
      ok()
    })
  })

/**
 * @param sources  { radarr, sonarr } : les clients de leurs API
 * @param lancer   traite un fichier (remplacé dans les tests)
 */
export function creerImports({ donnees, sources, script, lancer = lancerScript(script), journaliser = console.log }) {
  const fichier = join(donnees, 'imports.json')
  let memoire
  const lire = () => {
    if (memoire) return memoire
    try {
      memoire = JSON.parse(readFileSync(fichier, 'utf8'))
    } catch {
      // Première fois : ce qui a été importé avant Séance n'est pas repris.
      memoire = { depuis: new Date().toISOString(), faits: {} }
      ecrire()
    }
    return memoire
  }
  const ecrire = () => {
    mkdirSync(dirname(fichier), { recursive: true })
    writeFileSync(fichier, JSON.stringify(memoire))
  }

  /** Le fichier a pu être renommé depuis l'import. */
  async function cheminDe(app, api, e) {
    const chemin = e.data?.importedPath
    if (chemin && existsSync(chemin)) return chemin
    if (app !== 'radarr') return null
    const actuel = (await api('GET', `movie/${e.movieId}`)).movieFile?.path
    return actuel && existsSync(actuel) ? actuel : null
  }

  /** Les imports dont les sous-titres ne sont pas finis, du plus ancien au plus récent. */
  async function aTraiter(app) {
    const vus = lire()
    // 3 = import terminé
    const h = await sources[app]('GET', 'history?eventType=3&pageSize=200&sortKey=date&sortDirection=descending')
    const faits = new Set(vus.faits[app] ?? [])
    return h.records.filter((e) => Date.parse(e.date) > Date.parse(vus.depuis) && !faits.has(e.id)).reverse()
  }

  /** Les fichiers que le script va encore réécrire, peut-être : ils ne sont pas prêts à être envoyés. */
  const enAttente = async (app) =>
    (await aTraiter(app)).map((e) => ({ filmId: e.movieId, serieId: e.seriesId, episodeId: e.episodeId, chemin: e.data?.importedPath }))

  async function passeDe(app) {
    const api = sources[app]
    const vus = lire()
    const nouveaux = await aTraiter(app)
    for (const e of nouveaux) {
      const chemin = await cheminDe(app, api, e).catch(() => null)
      if (chemin) {
        journaliser(`sous-titres : ${chemin}`)
        await lancer(chemin, app === 'radarr' ? e.movieId : e.seriesId, app)
      }
      // Noté une fois fini : un redémarrage en cours de route reprend ce fichier.
      vus.faits[app] = [...(vus.faits[app] ?? []), e.id].slice(-1000)
      ecrire()
    }
    return nouveaux.length
  }

  let encours = null
  const passe = () =>
    (encours ??= (async () => {
      lire()
      // Radarr ou Sonarr pas encore prêt : on repassera.
      for (const app of Object.keys(sources)) await passeDe(app).catch(() => {})
    })().finally(() => (encours = null)))

  function surveiller(ms = 15000) {
    void passe()
    const m = setInterval(() => void passe(), ms)
    m.unref()
    return () => clearInterval(m)
  }

  return { passe, surveiller, enAttente }
}
