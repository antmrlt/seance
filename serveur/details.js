// Ce que Radarr et Sonarr savent d'un titre mais ne donnent pas dans leur API : distribution, réalisation, image paysage,
// bande-annonce. Lu là où ils le lisent eux-mêmes, quand une fiche s'ouvre, et gardé en mémoire pour la journée.
const JOUR = 24 * 3600_000
const MAXIMUM = 300
const ACTEURS = 16

const image = (images, type) => images?.find((i) => (i.CoverType ?? i.coverType)?.toLowerCase() === type)
/** Une image de TMDB à la taille voulue. Rien d'une autre adresse ne sort. */
const tmdb = (url, taille) => (/^https:\/\/image\.tmdb\.org\/t\/p\/\w+\//.test(url ?? '') ? url.replace(/\/t\/p\/\w+\//, `/t/p/${taille}/`) : '')
const tvdb = (url) => (/^https:\/\/artworks\.thetvdb\.com\//.test(url ?? '') ? url : '')

export function detailsFilm(m) {
  const equipe = m.Credits?.Crew ?? []
  const francais = m.Translations?.find((t) => t.Language === 'fr-FR')
  return {
    fond: tmdb(image(m.Images, 'fanart')?.Url, 'w1920_and_h1080_bestv2'),
    resume: francais?.Overview ?? '',
    realisation: [...new Set(equipe.filter((p) => p.Job === 'Director').map((p) => p.Name))].slice(0, 3),
    distribution: (m.Credits?.Cast ?? []).slice(0, ACTEURS).map((a) => ({ nom: a.Name ?? '', role: a.Character ?? '', photo: tmdb(image(a.Images, 'headshot')?.Url, 'w276_and_h350_face') })),
    bandeAnnonce: /^[\w-]{11}$/.test(m.YoutubeTrailerId ?? '') ? `https://www.youtube.com/watch?v=${m.YoutubeTrailerId}` : ''
  }
}

export function detailsSerie(s) {
  return {
    fond: tvdb(image(s.images, 'fanart')?.url),
    resume: '',
    realisation: [],
    distribution: (s.actors ?? []).slice(0, ACTEURS).map((a) => ({ nom: a.name ?? '', role: a.character ?? '', photo: tvdb(a.image) })),
    bandeAnnonce: ''
  }
}

const RIEN = { fond: '', resume: '', realisation: [], distribution: [], bandeAnnonce: '' }

export function creerDetails({ films = 'https://api.radarr.video/v1/movie', series = 'https://skyhook.sonarr.tv/v1/tvdb/shows/en' } = {}) {
  const connus = new Map()
  /** type : film (numéro TMDB) ou serie (numéro TheTVDB). Une panne n'empêche pas la fiche de s'ouvrir, et n'est pas gardée. */
  return async function details(type, id) {
    const cle = `${type}:${id}`
    const e = connus.get(cle)
    if (e && Date.now() - e.date < JOUR) return e.valeur
    try {
      const r = await fetch(`${type === 'serie' ? series : films}/${id}`, { headers: { 'User-Agent': 'Seance', Accept: 'application/json' }, signal: AbortSignal.timeout(15000) })
      if (!r.ok) return RIEN
      const valeur = (type === 'serie' ? detailsSerie : detailsFilm)(await r.json())
      connus.delete(cle)
      connus.set(cle, { date: Date.now(), valeur })
      if (connus.size > MAXIMUM) connus.delete(connus.keys().next().value)
      return valeur
    } catch {
      return RIEN
    }
  }
}
