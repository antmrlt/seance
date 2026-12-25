// Les notes d'AlloCiné : celle des spectateurs est la note de référence de Séance. Lues quand une fiche s'ouvre et, pour
// les cartes de Découvrir, une à une en arrière-plan, celles qu'on a sous les yeux d'abord. Gardées une semaine.
// AlloCiné n'a pas d'API ouverte et interdit sa recherche aux robots, pas ses fiches : c'est Wikidata qui donne le
// numéro de la fiche. Letterboxd refuse les programmes (contrôle Cloudflare) : ses notes ne sont pas lues.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const JOUR = 24 * 3600_000
/** Une note bouge peu ; un titre sans note, souvent trop récent, est redemandé le lendemain. */
const GARDE = 7 * JOUR
const GARDE_VIDE = JOUR
/** Un site qui refuse ou ne répond pas est laissé tranquille un moment. */
const REPOS = 10 * 60_000
/** Entre deux pages lues pour les cartes : tout le catalogue y passe, sans presser le site. */
const PAUSE = 2500
const ECRITURE = 10_000
/** Wikidata répond pour plusieurs titres à la fois. */
const LOT = 100

/** Une note sur 5, écrite « 4,1 » ou « 4.24 ». */
const surCinq = (texte) => {
  const n = Number(String(texte ?? '').replace(',', '.'))
  return n > 0 && n <= 5 ? n : null
}

/** Les moyennes de la presse et des spectateurs. Chacune peut manquer, et la page contient aussi les notes de chaque critique. */
export function lireAllocine(html) {
  const notes = { presse: null, spectateurs: null, votes: 0 }
  for (const bloc of html.split(/<div class="rating-item">/).slice(1)) {
    const titre = /rating-title[^>]*>\s*(Presse|Spectateurs)\s*</.exec(bloc)?.[1].toLowerCase()
    if (!titre || notes[titre]) continue
    notes[titre] = surCinq(/^[\s\S]{0,1500}?stareval-note">\s*([\d,.]+)/.exec(bloc)?.[1])
    if (titre === 'spectateurs') notes.votes = Number(/stareval-review[^>]*>\s*(\d+) notes?\b/.exec(bloc)?.[1] ?? 0)
  }
  return notes
}

export function creerAvis({ dossier, allocine = 'https://www.allocine.fr', wikidata = 'https://query.wikidata.org', pause = PAUSE }) {
  const fichier = dossier && join(dossier, 'avis.json')
  const perime = (e) => !(Date.now() - e.date < (e.valeur ? GARDE : GARDE_VIDE))
  let connus = new Map()
  try {
    if (fichier) connus = new Map(Object.entries(JSON.parse(readFileSync(fichier, 'utf8'))).filter(([, e]) => !perime(e) && (!e.valeur || 'votes' in e.valeur)))
  } catch {
    // premier lancement, ou fichier abîmé : tout sera relu
  }
  let ecrit = 0
  let prevu = null
  /** Au plus une écriture toutes les dix secondes, quand les notes s'enchaînent. */
  const enregistrer = () => {
    const attente = ecrit + ECRITURE - Date.now()
    if (attente <= 0) ecrire()
    else prevu ??= setTimeout(ecrire, attente).unref()
  }
  const ecrire = () => {
    clearTimeout(prevu)
    prevu = null
    ecrit = Date.now()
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

  /** Les numéros AlloCiné de ces titres. Ceux que Wikidata ne relie pas manquent. */
  async function numeros(type, ids) {
    // Propriétés de Wikidata : numéros TMDB et AlloCiné d'un film, numéros TheTVDB et AlloCiné d'une série.
    const [connu, voulu] = type === 'serie' ? ['P4835', 'P1267'] : ['P4947', 'P1265']
    const requete = `SELECT ?i ?n WHERE { VALUES ?i { ${ids.map((i) => `"${i}"`).join(' ')} } ?t wdt:${connu} ?i; wdt:${voulu} ?n }`
    const r = JSON.parse((await lire('wikidata', `${wikidata}/sparql?query=${encodeURIComponent(requete)}`, 'application/sparql-results+json')) ?? '{}')
    return new Map((r.results?.bindings ?? []).filter((b) => /^\d+$/.test(b.n?.value ?? '')).map((b) => [Number(b.i?.value), b.n.value]))
  }

  async function surAllocine(type, numero) {
    if (!numero) return null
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

  /** « f27205 » : un film (numéro TMDB) ; « s81189 » : une série (numéro TheTVDB). */
  const lireCle = (c) => {
    const m = /^([fs])(\d{1,9})$/.exec(c)
    return m && { type: m[1] === 's' ? 'serie' : 'film', id: Number(m[2]) }
  }
  const cleDe = ({ type, id }) => `allocine:${type}:${id}`
  const aLire = (t) => !connus.has(cleDe(t)) || perime(connus.get(cleDe(t)))

  let file = []
  let travail = null
  /** Les numéros déjà demandés à Wikidata : l'ordre de la file change, pas eux. */
  const trouves = new Map()
  async function preparer() {
    while (file.length) {
      const t = file.shift()
      if (!aLire(t)) continue
      if (!trouves.has(cleDe(t))) {
        const lot = [t, ...file.filter((x) => x.type === t.type && !trouves.has(cleDe(x))).slice(0, LOT - 1)]
        const n = await numeros(t.type, lot.map((x) => x.id))
        for (const x of lot) {
          trouves.set(cleDe(x), n.get(x.id) ?? null)
          if (!n.has(x.id)) connus.set(cleDe(x), { date: Date.now(), valeur: null })
        }
        enregistrer()
        file = file.filter(aLire)
      }
      const numero = trouves.get(cleDe(t))
      if (!numero) continue
      await garder(cleDe(t), () => surAllocine(t.type, numero))
      trouves.delete(cleDe(t))
      // Le site refuse : on n'insiste pas, la page redemandera à sa prochaine ouverture.
      if (Date.now() < (repos.get('allocine') ?? 0)) return
      if (file.length) await new Promise((ok) => setTimeout(ok, pause).unref())
    }
  }

  return {
    async fiche(type, id) {
      return { allocine: await garder(cleDe({ type, id }), async () => surAllocine(type, (await numeros(type, [id])).get(id))) }
    },
    /** Ce qu'on sait déjà de ces titres, [note des spectateurs, nombre de notes] ; ceux qui manquent sont préparés, dans l'ordre reçu. */
    notes(cles) {
      const titres = cles.map((c) => ({ c, ...lireCle(String(c)) })).filter((t) => t.id)
      // La dernière demande donne l'ordre : ce qu'on regarde maintenant passe devant.
      file = titres.filter(aLire)
      const reste = file.length
      const repose = [...repos.values()].some((fin) => Date.now() < fin)
      if (!travail && reste && !repose)
        travail = preparer().catch(() => repos.set('wikidata', Date.now() + REPOS)).finally(() => {
          file = []
          trouves.clear()
          travail = null
        })
      const notes = {}
      for (const t of titres) {
        const v = connus.get(cleDe(t))?.valeur
        if (v?.spectateurs) notes[t.c] = [v.spectateurs, v.votes]
      }
      return { notes, reste }
    }
  }
}
