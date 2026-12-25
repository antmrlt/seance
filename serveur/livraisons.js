// Pour les films et les séries qu'un navigateur attend : quels fichiers sont là, et lesquels sont définitifs.
// L'appareil les enregistre alors chez lui : Séance ne dit « prêt » d'aucun fichier que les sous-titres vont réécrire.
import { readFile, stat } from 'node:fs/promises'

/** Un fichier tout juste rangé n'est peut-être pas encore dans l'historique. */
const REPOS = 15_000
/** Comme sur les fiches : au-delà, des sous-titres commencés et jamais finis sont abandonnés. */
const ABANDON = 30 * 60_000

const numeros = (texte) => [...new Set(String(texte ?? '').split(',').map(Number).filter((n) => Number.isSafeInteger(n) && n > 0))].slice(0, 200)

/** admise : le chemin d'une vidéo du dossier des médias, ou null. */
export function creerLivraisons({ films, series, sonarr, imports, journal, admise }) {
  /** Le script ne traite qu'un fichier à la fois : seule la dernière ligne du journal peut être en cours. */
  async function enCours() {
    const derniere = (await readFile(journal, 'utf8').catch(() => '')).trimEnd().split('\n').at(-1)
    try {
      const e = JSON.parse(derniere)
      return e.etat === 'debut' && Date.now() - Date.parse(e.date) < ABANDON ? e : null
    } catch {
      return null
    }
  }

  /** Demandé après avoir lu les fichiers : un import vu là est forcément dans l'historique lu ensuite. */
  async function examen(app) {
    // Radarr ou Sonarr muet : dans le doute, rien n'est prêt.
    const [attente, script] = await Promise.all([imports.enAttente(app).catch(() => null), enCours()])
    return async (fichier, concerne) => {
      const age = Math.max(0, Date.now() - Date.parse(fichier.dateAdded)) || 0
      const chemin = admise(fichier.path)
      const pret =
        age >= REPOS &&
        Boolean(chemin) &&
        attente !== null &&
        !attente.some((e) => concerne(e) || e.chemin === fichier.path) &&
        !(script && (script.fichier === chemin || (app === 'radarr' && concerne(script)))) &&
        Boolean((await stat(chemin).catch(() => null))?.isFile())
      return { age, pret }
    }
  }

  async function lesFilms(ids) {
    if (!ids.length) return []
    const tous = await films()
    const juger = await examen('radarr')
    return Promise.all(
      ids.map(async (id) => {
        const m = tous.find((x) => x.id === id)
        if (!m) return { id, connu: false }
        const base = { id, connu: true, titre: m.title }
        return m.hasFile && m.movieFile ? { ...base, ...(await juger(m.movieFile, (e) => e.filmId === id)) } : base
      })
    )
  }

  async function laSerie(id, toutes) {
    const s = toutes.find((x) => x.id === id)
    if (!s) return { id, connu: false }
    const [episodes, fichiers] = await Promise.all([sonarr('GET', `episode?seriesId=${id}`), sonarr('GET', `episodefile?seriesId=${id}`)])
    const juger = await examen('sonarr')
    const parId = new Map(fichiers.map((f) => [f.id, f]))
    const presents = episodes.filter((e) => e.seasonNumber > 0 && e.hasFile && parId.has(e.episodeFileId))
    return {
      id,
      connu: true,
      titre: s.title,
      saisons: (s.seasons ?? []).map((x) => x.seasonNumber).filter((n) => n > 0),
      episodes: await Promise.all(presents.map(async (e) => ({ id: e.id, saison: e.seasonNumber, numero: e.episodeNumber, ...(await juger(parId.get(e.episodeFileId), (x) => x.episodeId === e.id)) })))
    }
  }

  return async function livraisons(params) {
    const idsSeries = numeros(params.get('series'))
    // Sonarr éteint ne doit pas retenir les films, ni l'inverse.
    const [f, s] = await Promise.all([
      lesFilms(numeros(params.get('films'))).catch(() => []),
      idsSeries.length ? series().then((toutes) => Promise.all(idsSeries.map((id) => laSerie(id, toutes).catch(() => null))), () => []) : []
    ])
    return { films: f, series: s.filter(Boolean) }
  }
}
