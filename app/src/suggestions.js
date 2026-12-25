// La page Découvrir : réunir les listes et ce que les sources ont, puis en faire des rangées et des filtres. Sans React.
import { S } from './langue.js'
import { genreBrut } from './outils.js'

export const cleDe = (s) => (s.type === 'serie' ? `s${s.tvdbId}` : `f${s.tmdbId}`)
const valeur = (d) => (d.etat === 'ok' ? (d.francais ? 2 : 1) : 0)

/** Un titre présent des deux côtés garde sa place dans les listes, avec la meilleure disponibilité des deux. */
export function fusionner(listes, sources) {
  const par = new Map(listes.map((s) => [cleDe(s), s]))
  for (const t of sources) {
    const s = par.get(cleDe(t))
    if (!s) par.set(cleDe(t), t)
    else par.set(cleDe(t), { ...s, votes: t.votes, ...(valeur(t.dispo) > valeur(s.dispo) ? { dispo: t.dispo, saison: t.saison, sorti: true } : {}) })
  }
  return [...par.values()]
}

/** notes : { f27205: [4.5, 119283] }, reçues d'AlloCiné. */
export const avecNotes = (titres, notes) => titres.map((s) => (notes[cleDe(s)] ? { ...s, allocine: notes[cleDe(s)] } : s))
/** Les titres dont on veut la note d'AlloCiné, les plus en vue d'abord : ceux des listes, puis les plus connus. */
export const aNoter = (titres) => {
  const enListe = titres.filter((s) => s.listes.length)
  return [...enListe, ...alterner(titres.filter((s) => !s.listes.length))].map(cleDe)
}
/** La note à montrer, toujours sur 5. source : celle qu'on préfère ; l'origine n'est dite que pour une autre. */
export function noteDe(s, source = 'allocine') {
  const allocine = s.allocine && { note: s.allocine[0], origine: source === 'allocine' ? '' : 'AlloCiné' }
  const autre = s.note > 0 && { note: s.note / 2, origine: s.type === 'serie' ? 'TV' : source === 'tmdb' ? '' : 'TMDB' }
  return (source === 'tmdb' ? autre || allocine : allocine || autre) || null
}

/** Peu de choix, mais larges : les sources donnent une trentaine de genres. La fiche garde les genres précis. */
const FAMILLES = {
  action: ['action', 'aventure', 'guerre', 'western', 'martial arts'],
  comédie: ['comédie'],
  'policier et thriller': ['policier', 'thriller', 'mystère', 'suspense', 'espionnage', 'judiciaire'],
  'science-fiction et fantastique': ['science-fiction', 'fantastique', 'surnaturel'],
  animation: ['animation', 'anime'],
  horreur: ['horreur'],
  drame: ['drame', 'romance', 'histoire', 'musique', 'musical'],
  documentaire: ['documentaire']
}
const FAMILLE_DE = new Map(Object.entries(FAMILLES).flatMap(([f, l]) => l.map((g) => [g, f])))
export const genresDe = (s) => [...new Set((s.genres ?? []).map((g) => FAMILLE_DE.get(genreBrut(g))).filter(Boolean))]

const connus = (a, b) => (b.votes ?? 0) - (a.votes ?? 0)
/** Une note ne compte que si assez de monde l'a donnée. Sur 10, celle qu'on préfère d'abord, l'autre si elle manque. */
function notee(s, source) {
  const allocine = s.allocine && (s.allocine[1] >= 100 ? s.allocine[0] * 2 : 0)
  const autre = s.note > 0 && ((s.votes ?? 0) >= (s.type === 'serie' ? 2000 : 500) ? s.note : 0)
  const l = source === 'tmdb' ? [autre, allocine] : [allocine, autre]
  return l.find((n) => typeof n === 'number') ?? 0
}

const parNote = (l, source) => [...l].sort((a, b) => notee(b, source) - notee(a, source) || connus(a, b))

/** Films et séries un sur deux : leurs nombres de votes ne se comparent pas. */
function alterner(titres) {
  const films = titres.filter((s) => s.type !== 'serie').sort(connus)
  const series = titres.filter((s) => s.type === 'serie').sort(connus)
  return Array.from({ length: Math.max(films.length, series.length) }, (_, i) => [films[i], series[i]]).flat().filter(Boolean)
}

/** Les tris de la grille. */
export const TRIS = [
  ['connus', 'Les plus connus', alterner],
  ['notes', 'Les mieux notés', parNote],
  ['recents', 'Les plus récents', (l) => alterner(l).sort((a, b) => (b.annee ?? 0) - (a.annee ?? 0))]
]

export const majuscule = (s) => s.charAt(0).toUpperCase() + s.slice(1)

/** Les rangées possibles, dans l'ordre : d'abord les listes du moment, puis ce qu'on tire des sources. */
export function definitions(annee = new Date().getFullYear(), source = 'allocine') {
  const liste = (type, cle, titre) => ({ cle, titre, officielle: true, prend: (s) => (s.type ?? 'film') === type && s.listes[0] === cle })
  const film = (s) => s.type !== 'serie'
  return [
    liste('film', 'tendance', 'Films tendance de la semaine'),
    liste('serie', 'moment', 'Séries du moment'),
    // La moitié sont aussi en tendance : ceux-là reviennent en fin de rangée, sinon il n'en reste que quelques-uns.
    { ...liste('film', 'populaire', 'Films populaires en ce moment'), prend: (s) => film(s) && s.listes.includes('populaire'), reprend: true },
    liste('serie', 'nouvelle', 'Nouvelles séries'),
    liste('film', 'pourToi', 'D’après ta bibliothèque'),
    { cle: 'recents', titre: 'Sortis récemment', prend: (s) => film(s) && s.annee >= annee - 1, ordre: alterner },
    { cle: 'series-connues', titre: 'Les séries les plus suivies', prend: (s) => s.type === 'serie', ordre: alterner },
    { cle: 'notes', titre: 'Les films les mieux notés', prend: (s) => film(s) && notee(s, source) >= 7.3, ordre: (l) => parNote(l, source) },
    { cle: 'series-notees', titre: 'Les séries les mieux notées', prend: (s) => s.type === 'serie' && notee(s, source) >= 8, ordre: (l) => parNote(l, source) },
    { cle: 'classiques', titre: 'Les classiques', prend: (s) => film(s) && s.annee > 0 && s.annee <= annee - 20, ordre: alterner },
    ...Object.keys(FAMILLES).map((g) => ({ cle: `genre-${g}`, titre: majuscule(S(g)), prend: (s) => genresDe(s).includes(g), ordre: alterner })),
    { cle: 'reste', titre: 'Tout ce que tes sources ont', prend: () => true, ordre: alterner }
  ]
}

/**
 * Chaque titre n'apparaît que dans une rangée (sauf celles qui « reprennent »), et une rangée en montre au plus `maximum`.
 * « total » compte tout ce qui correspond : c'est ce que montre « Tout voir ».
 */
export function composer(titres, maximum = 24, annee, source) {
  const pris = new Set()
  const rangees = []
  for (const d of definitions(annee, source)) {
    const tous = titres.filter(d.prend)
    const libres = tous.filter((s) => !pris.has(cleDe(s)))
    const montres = [...(d.ordre ? d.ordre(libres) : libres), ...(d.reprend ? tous.filter((s) => pris.has(cleDe(s))) : [])].slice(0, maximum)
    if (!montres.length || (!d.officielle && d.cle !== 'reste' && montres.length < 6)) continue
    for (const s of montres) pris.add(cleDe(s))
    rangees.push({ cle: d.cle, titre: d.titre, titres: montres, total: tous.length })
  }
  return rangees
}
