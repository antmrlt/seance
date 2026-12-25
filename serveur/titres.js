// « La Mule (2018).mkv » → « La Mule.mkv ». Radarr refuse un format de nom sans l'année : Séance la retire elle-même,
// une fois le film prêt, puis Radarr relit le dossier. L'année reste sur le dossier : c'est à elle qu'il reconnaît le film.
import { existsSync, renameSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { basename, dirname, extname, join } from 'node:path'
import { nomDeFilm } from './noms.js'

/** Un film tout juste rangé attend encore ses sous-titres. */
const REPOS = 2 * 60_000
/** Entre deux films, le script des sous-titres a un court moment sans rien en cours. */
const SILENCE = 10_000
/** Des sous-titres commencés et jamais finis sont abandonnés. */
const ABANDON = 30 * 60_000
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms))

/** Le nom sans l'année, ou null s'il n'y a rien à retirer. */
export function sansAnnee(nom, annee) {
  const ext = extname(nom)
  const fin = ` (${annee})${ext}`
  if (!annee || !nom.endsWith(fin)) return null
  const titre = nom.slice(0, -fin.length).replace(/[ .]+$/, '')
  return titre ? titre + ext : null
}

/** admise : le chemin d'une vidéo du dossier des médias, ou null. */
export function creerTitres({ radarr, journal, imports, admise, apres = () => {}, delai = 30_000 }) {
  /** Ce qui n'a pas marché n'est pas retenté avant le prochain démarrage. */
  const rates = new Set()
  let enCours = null

  async function sousTitresAuRepos() {
    const derniere = (await readFile(journal, 'utf8').catch(() => '')).trimEnd().split('\n').at(-1)
    if (!derniere) return true
    try {
      const e = JSON.parse(derniere)
      return Date.now() - Date.parse(e.date) > (e.etat === 'debut' ? ABANDON : SILENCE)
    } catch {
      return false
    }
  }

  async function relire(id) {
    const c = await radarr('POST', 'command', { name: 'RescanMovie', movieId: id })
    for (let i = 0; i < 60; i++) {
      if (!['queued', 'started'].includes((await radarr('GET', `command/${c.id}`)).status)) break
      await pause(500)
    }
    return (await radarr('GET', `movie/${id}`)).movieFile
  }

  async function raccourcir(m) {
    const avant = m.movieFile
    const ancien = admise(avant.path)
    const nom = ancien && sansAnnee(basename(ancien), m.year)
    if (!nom) return
    const nouveau = join(dirname(ancien), nom)
    if (existsSync(nouveau)) return void rates.add(avant.path)
    try {
      renameSync(ancien, nouveau)
    } catch {
      return // film en cours de lecture : au prochain passage
    }
    let trouve = null
    try {
      trouve = await relire(m.id)
    } catch {
      // Radarr s'est arrêté
    }
    if (!trouve || basename(trouve.relativePath ?? '') !== nom) {
      renameSync(nouveau, ancien)
      rates.add(avant.path)
      await relire(m.id).catch(() => {})
      return
    }
    // Radarr a deviné la qualité d'après un nom qui ne la dit plus : on lui rend ce qu'il savait.
    const { quality, languages, edition = '', releaseGroup = '', sceneName, indexerFlags } = avant
    const connu = { ...trouve, quality, languages, edition, releaseGroup, sceneName, indexerFlags }
    for (let i = 0; i < 3; i++) {
      try {
        await radarr('PUT', `moviefile/${trouve.id}`, connu)
        break
      } catch {
        await pause(1000)
      }
    }
  }

  async function passe() {
    const n = await radarr('GET', 'config/naming')
    if (!n.renameMovies || ![nomDeFilm(false), nomDeFilm(true)].includes(n.standardMovieFormat)) return
    const attente = imports ? await imports.enAttente('radarr') : []
    const liste = (await radarr('GET', 'movie')).filter(
      (m) => m.hasFile && m.movieFile && sansAnnee(basename(m.movieFile.path), m.year) && !rates.has(m.movieFile.path) &&
        Date.now() - Date.parse(m.movieFile.dateAdded) > REPOS && !attente.some((e) => e.filmId === m.id || e.chemin === m.movieFile.path)
    )
    for (const m of liste) {
      if (!(await sousTitresAuRepos())) return
      await raccourcir(m)
      apres()
    }
  }
  const passer = () => (enCours ??= passe().catch(() => {}).finally(() => (enCours = null)))

  return {
    passer,
    surveiller() {
      void passer()
      setInterval(() => void passer(), delai).unref()
    }
  }
}
