// Ce que l'interface déduit de l'état renvoyé par le serveur : arrivées, étapes, rangées.
import { S } from './langue.js'
import { accord, debit, duree, pct } from './outils.js'

export const ETAPES = ['Recherche', 'Téléchargement', 'Rangement', 'Sous-titres']
/** Un film ajouté depuis moins de 15 minutes sans version : Séance est sans doute encore en train de chercher. */
const RECHERCHE_MS = 15 * 60_000
/** Un film reste « arrivé » 12 heures après être devenu prêt. */
const ARRIVE_MS = 12 * 3600_000

export const enRecherche = (f) => f.etat === 'introuvable' && Date.now() - Date.parse(f.ajoute) < RECHERCHE_MS
/** Clé unique dans une liste qui mêle films et séries (leurs numéros se recoupent). */
export const cle = (f) => `${f.type === 'serie' ? 's' : 'f'}${f.id}`

/**
 * Un film en route : sa ligne de téléchargement s'il y en a une, et l'étape où il en est.
 * etat de chaque étape : 'fait' | 'encours' | 'bloque' | 'avenir'
 */
export function arrivees(etat) {
  const films = new Map((etat.films ?? []).map((f) => [f.id, f]))
  const series = new Map((etat.series ?? []).map((s) => [s.id, s]))
  const liste = []
  const vus = new Set()
  for (const t of etat.telechargements) {
    const serie = t.type === 'serie'
    const f = serie ? series.get(t.serieId) : films.get(t.filmId)
    vus.add(serie ? `s${t.serieId}` : `f${t.filmId}`)
    const n = t.etape === 'telechargement' ? 1 : 2
    liste.push({
      cle: `t${serie ? 's' : 'f'}${t.id}`,
      film: f ?? { id: 0, type: serie ? 'serie' : 'film', titre: t.titre, affiche: t.affiche, annee: 0 },
      telechargement: t,
      etapes: ETAPES.map((nom, i) => ({ nom, etat: i < n ? 'fait' : i === n ? (t.etape === 'bloque' ? 'bloque' : 'encours') : 'avenir' })),
      texte: texteTelechargement(t),
      bloque: t.etape === 'bloque'
    })
  }
  for (const f of [...(etat.films ?? []), ...(etat.series ?? [])]) {
    if (vus.has(cle(f))) continue
    if (f.sousTitres?.etat === 'encours') {
      liste.push({ cle: `st${cle(f)}`, film: f, telechargement: null, etapes: ETAPES.map((nom, i) => ({ nom, etat: i < 3 ? 'fait' : 'encours' })), texte: 'Recherche des sous-titres', bloque: false })
    } else if (enRecherche(f)) {
      liste.push({ cle: `r${cle(f)}`, film: f, telechargement: null, etapes: ETAPES.map((nom, i) => ({ nom, etat: i === 0 ? 'encours' : 'avenir' })), texte: f.type === 'serie' ? 'Recherche des épisodes' : 'Recherche d’une version', bloque: false })
    }
  }
  return liste
}

export function texteTelechargement(t) {
  if (t.etape === 'rangement') return t.type === 'serie' ? 'Rangement dans tes séries' : 'Rangement dans tes films'
  if (t.etape === 'bloque') return S(t.message) || 'Rangement bloqué'
  if (t.enPause) return `${pct(t.progression)} · en pause`
  const parts = [pct(t.progression)]
  if (t.vitesse) parts.push(debit(t.vitesse))
  if (t.reste) parts.push(`${duree(t.reste)} restantes`)
  if (t.sansSource && !t.vitesse) parts.push('en attente de sources')
  return parts.join(' · ')
}

/** L'état d'une série : ce qui manque compte plus que ce qui est là. */
function texteSerie(f, t) {
  if (t?.etape === 'bloque') return 'Rangement bloqué'
  if (f.etat === 'telechargement') return t ? `En route · ${t.episode ? `${S(t.episode)} · ` : ''}${pct(t.progression)}` : 'En route'
  if (f.etat === 'arrete') return 'Arrêtée'
  if (f.etat === 'attente') return f.fichiers ? 'À jour' : 'Pas encore diffusée'
  if (f.etat === 'pret') return f.statut === 'ended' && f.saisons.every((s) => s.fichiers >= s.total) ? 'Complète' : 'À jour'
  if (enRecherche(f)) return 'Recherche des épisodes'
  const manque = f.voulus - f.fichiers
  return manque > 0 ? accord(manque, 'épisode manquant', 'épisodes manquants') : 'Aucun épisode trouvé'
}

/** L'état d'un film (ou d'une série) en quelques mots, toujours écrit (jamais la couleur seule). */
export function texteEtat(f, telechargement) {
  if (f.type === 'serie') return texteSerie(f, telechargement)
  if (telechargement?.etape === 'bloque') return 'Rangement bloqué'
  if (f.etat === 'telechargement') return telechargement ? `En route · ${pct(telechargement.progression)}` : 'En route'
  if (f.etat === 'attente') return 'Pas encore sorti'
  if (f.etat === 'arrete') return 'Arrêté'
  if (f.etat === 'introuvable') return enRecherche(f) ? 'Recherche d’une version' : 'Aucune version trouvée'
  const st = f.sousTitres?.etat
  if (st === 'encours') return 'Recherche des sous-titres'
  return st === 'ok' ? 'Prêt · sous-titré' : 'Prêt · sans sous-titres'
}

/** 'pret' | 'route' | 'souci' | 'avenir' : sert aux filtres et au ton du texte d'état. */
export function categorie(f, telechargement) {
  if (telechargement?.etape === 'bloque') return 'souci'
  if (f.etat === 'pret') return f.sousTitres?.etat === 'encours' ? 'route' : 'pret'
  if (f.type === 'serie' && f.etat === 'introuvable' && f.fichiers > 0 && !enRecherche(f)) return 'souci'
  if (f.etat === 'telechargement') return 'route'
  if (f.etat === 'attente') return 'avenir'
  return enRecherche(f) ? 'route' : 'souci'
}

/**
 * Retient quand chaque film est devenu prêt, pour que son affiche s'illumine à son arrivée.
 * Au tout premier lancement, les films déjà prêts sont considérés comme anciens.
 */
export function memoriserPrets(films) {
  let vus
  try {
    vus = JSON.parse(localStorage.getItem('seance.prets') ?? 'null')
  } catch {
    vus = null
  }
  const premier = vus === null
  vus ??= {}
  const maintenant = Date.now()
  for (const f of films) if (f.etat === 'pret' && !(f.id in vus)) vus[f.id] = premier ? 0 : maintenant
  localStorage.setItem('seance.prets', JSON.stringify(vus))
  return (id) => Boolean(vus[id]) && maintenant - vus[id] < ARRIVE_MS
}
