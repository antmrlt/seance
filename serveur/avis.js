// Les notes d'AlloCiné, lues quand une fiche s'ouvre : jamais en masse, et gardées une semaine.
// AlloCiné n'a pas d'API ouverte et interdit sa recherche aux robots, pas ses fiches : c'est Wikidata qui donne le
// numéro de la fiche. Letterboxd refuse les programmes (contrôle Cloudflare) : l'interface n'y met qu'un lien.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const JOUR = 24 * 3600_000
/** Une note bouge peu ; un titre sans note, souvent trop récent, est redemandé le lendemain. */
const GARDE = 7 * JOUR
const GARDE_VIDE = JOUR
/** Un site qui refuse ou ne répond pas est laissé tranquille un moment. */
const REPOS = 10 * 60_000

/** Une note sur 5, écrite « 4,1 » ou « 4.24 ». */
const surCinq = (texte) => {
  const n = Number(String(texte ?? '').replace(',', '.'))
  return n > 0 && n <= 5 ? n : null
}

/** Les moyennes de la presse et des spectateurs. Chacune peut manquer, et la page contient aussi les notes de chaque critique. */
export function lireAllocine(html) {
  const notes = { presse: null, spectateurs: null }
  for (const bloc of html.split(/<div class="rating-item">/).slice(1)) {
    const titre = /rating-title[^>]*>\s*(Presse|Spectateurs)\s*</.exec(bloc)?.[1].toLowerCase()
    if (titre) notes[titre] ??= surCinq(/^[\s\S]{0,1500}?stareval-note">\s*([\d,.]+)/.exec(bloc)?.[1])
  }
  return notes
}

export function creerAvis({ dossier, allocine = 'https://www.allocine.fr', wikidata = 'https://query.wikidata.org' }) {
  const fichier = dossier && join(dossier, 'avis.json')
  const perime = (e) => !(Date.now() - e.date < (e.valeur ? GARDE : GARDE_VIDE))
  let connus = new Map()
  try {
    if (fichier) connus = new Map(Object.entries(JSON.parse(readFileSync(fichier, 'utf8'))).filter(([, e]) => !perime(e)))
  } catch {
    // premier lancement, ou fichier abîmé : tout sera relu
  }
  const enregistrer = () => {
    if (!fichier) return
    try {
      mkdirSync(dossier, { recursive: true })
      writeFileSync(`${fichier}.tmp`, JSON.stringify(Object.fromEntries([...connus].filter(([, e]) => !perime(e)))))
      renameSync(`${fichier}.tmp`, fichier)
    } catch {
      // seulement un raccourci
    }
  }

  const repos = new Map()
  /** null si la page n'existe pas. */
  async function lire(site, url, accept = 'text/html') {
    if (Date.now() < (repos.get(site) ?? 0)) throw new Error(`${site} se repose.`)
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'Seance', Accept: accept }, signal: AbortSignal.timeout(15000) })
      if (r.status === 404) return null
      if (!r.ok) throw new Error(`${site} : ${r.status}`)
      return await r.text()
    } catch (e) {
      repos.set(site, Date.now() + REPOS)
      throw e
    }
  }

  async function surAllocine(type, id) {
    // Propriétés de Wikidata : numéros TMDB et AlloCiné d'un film, numéros TheTVDB et AlloCiné d'une série.
    const [connu, voulu] = type === 'serie' ? ['P4835', 'P1267'] : ['P4947', 'P1265']
    const requete = `SELECT ?n WHERE { ?t wdt:${connu} "${id}"; wdt:${voulu} ?n } LIMIT 1`
    const r = JSON.parse((await lire('wikidata', `${wikidata}/sparql?query=${encodeURIComponent(requete)}`, 'application/sparql-results+json')) ?? '{}')
    const numero = r.results?.bindings?.[0]?.n?.value
    if (!/^\d+$/.test(numero ?? '')) return null
    const page = type === 'serie' ? `/series/ficheserie_gen_cserie=${numero}.html` : `/film/fichefilm_gen_cfilm=${numero}.html`
    const notes = lireAllocine((await lire('allocine', allocine + page)) ?? '')
    return notes.presse || notes.spectateurs ? { ...notes, lien: `https://www.allocine.fr${page}` } : null
  }

  const enCours = new Map()
  /** Une panne n'est pas gardée : seule une vraie réponse, même vide, l'est. Une ancienne note vaut mieux que rien. */
  function garder(cle, chercher) {
    const e = connus.get(cle)
    if (e && !perime(e)) return e.valeur
    if (!enCours.has(cle)) {
      const promesse = chercher()
        .then((valeur) => {
          connus.set(cle, { date: Date.now(), valeur })
          enregistrer()
          return valeur
        }, () => e?.valeur ?? null)
        .finally(() => enCours.delete(cle))
      enCours.set(cle, promesse)
    }
    return enCours.get(cle)
  }

  /** type : film (numéro TMDB) ou serie (numéro TheTVDB). */
  return async function avis(type, id) {
    return { allocine: await garder(`allocine:${type}:${id}`, () => surAllocine(type, id)) }
  }
}
