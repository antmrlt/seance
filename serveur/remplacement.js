// Changer la version d'un film ou d'une saison qu'on a déjà : Radarr et Sonarr refusent de ranger une version
// qu'ils jugent « pas meilleure » que l'actuelle. C'est toi qui l'as choisie : Séance la range quand même.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** Absent de la file pendant ce délai : rangé, annulé ou échoué. Une file vide un instant (démarrage) ne suffit pas. */
const OUBLI = 2 * 3600_000
/** Le temps laissé à un ordre de rangement avant d'en redonner un. */
const PATIENCE = 2 * 60_000
/** Terminé, mais le rangement est refusé. */
const refuse = (r) => r.status === 'completed' && r.trackedDownloadStatus === 'warning' && ['importPending', 'importBlocked'].includes(r.trackedDownloadState)

export function creerRemplacements({ dossier, radarr, sonarr, apres = () => {}, delai = 15000 }) {
  const fichier = dossier && join(dossier, 'remplacements.json')
  let attentes = []
  try {
    if (fichier) attentes = JSON.parse(readFileSync(fichier, 'utf8'))
  } catch {
    // aucune attente enregistrée
  }
  // L'absence se compte depuis le démarrage, pas depuis avant l'arrêt du PC.
  for (const a of attentes) delete a.absent
  let minuteur = null
  let enCours = null

  const enregistrer = () => {
    if (!fichier) return
    try {
      mkdirSync(dossier, { recursive: true })
      writeFileSync(fichier, JSON.stringify(attentes))
    } catch {
      // l'attente reste en mémoire
    }
  }
  const surveiller = () => {
    if (attentes.length && !minuteur) (minuteur = setInterval(() => void verifier(), delai)).unref()
    else if (!attentes.length && minuteur) {
      clearInterval(minuteur)
      minuteur = null
    }
  }
  const cle = (a) => `${a.type}:${a.id}:${a.saison ?? ''}`

  /** Range à la main les fichiers d'un téléchargement refusé : ce rangement-là remplace l'ancien fichier. */
  async function ranger(a, arr, downloadId) {
    const film = a.type === 'film'
    const trouves = await arr('GET', `manualimport?downloadId=${downloadId}&${film ? 'movieId' : 'seriesId'}=${a.id}&filterExistingFiles=false`, undefined, 60000)
    const commun = (c) => ({ path: c.path, quality: c.quality, languages: c.languages, releaseGroup: c.releaseGroup, downloadId })
    // Un film : la plus grosse vidéo (pas un bonus). Une série : chaque épisode reconnu.
    const files = film
      ? [...trouves].sort((x, y) => y.size - x.size).slice(0, 1).map((c) => ({ ...commun(c), movieId: a.id }))
      : trouves.filter((c) => c.episodes?.length).map((c) => ({ ...commun(c), seriesId: a.id, episodeIds: c.episodes.map((e) => e.id) }))
    if (!files.length) return false
    await arr('POST', 'command', { name: 'ManualImport', files, importMode: 'auto' })
    return true
  }

  async function traiter(a) {
    const film = a.type === 'film'
    const arr = film ? radarr : sonarr
    const file = (await arr('GET', `queue?pageSize=500${film ? '' : '&includeEpisode=true'}`)).records
    const miens = file.filter(
      (r) => (film ? r.movieId === a.id : r.seriesId === a.id && (r.seasonNumber ?? r.episode?.seasonNumber) === a.saison) && (!r.added || Date.parse(r.added) >= a.date - 60_000)
    )
    if (!miens.length) return Date.now() - (a.absent ??= Date.now()) < OUBLI
    delete a.absent
    if (Date.now() - (a.essai ?? 0) < PATIENCE) return true
    for (const downloadId of new Set(miens.filter(refuse).map((r) => r.downloadId))) {
      // Trois essais : au-delà, c'est autre chose qu'un refus de mise à niveau, qu'Arrivées montre.
      if ((a.essais ?? 0) >= 3) return false
      if (await ranger(a, arr, downloadId)) {
        a.essais = (a.essais ?? 0) + 1
        a.essai = Date.now()
        apres()
      }
    }
    return true
  }

  function verifier() {
    return (enCours ??= (async () => {
      for (const a of [...attentes]) {
        const garder = await traiter(a).catch(() => true)
        if (!garder) attentes = attentes.filter((x) => x !== a)
      }
      enregistrer()
      surveiller()
    })().finally(() => (enCours = null)))
  }

  surveiller()
  return {
    verifier,
    /** Une version vient d'être choisie pour remplacer un fichier existant. */
    noter(attente) {
      attentes = [...attentes.filter((a) => cle(a) !== cle(attente)), { ...attente, date: Date.now() }]
      enregistrer()
      surveiller()
    }
  }
}
