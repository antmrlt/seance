// La découverte par les sources : ce qu'elles ont, reconnu titre par titre par Radarr et Sonarr.
// Une trentaine de recherches larges remplacent des milliers de recherches une par une : chaque version
// trouvée dit à la fois que le titre existe et qu'il est disponible.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { CHOIX, disponibilite, dispoSerie, ficheFilm, ficheSerie, identite, cleNom, reconnaitre } from './modele.js'

const HEURE = 3600_000
const JOUR = 24 * HEURE

/** Les recherches faites sur les sources. Les nouveautés sont relues deux fois par jour, le reste chaque semaine. */
export function recherches(annee = new Date().getFullYear(), langues = []) {
  const film = (q, age) => ({ cle: `film:${q}`, type: 'film', q, age })
  const serie = (q, age) => ({ cle: `serie:${q}`, type: 'serie', q, age })
  const recent = 12 * HEURE
  const ancien = 7 * JOUR
  /** Les sources françaises répondent surtout en français : une autre langue se demande. */
  const mots = { en: ['ENGLISH', '1080p WEB'], es: ['SPANISH', 'CASTELLANO'], de: ['GERMAN', `GERMAN ${annee}`] }
  return [
    ...['', 'MULTi', 'FRENCH'].flatMap((q) => [film(q, recent), serie(q, recent)]),
    ...['TRUEFRENCH', `MULTi ${annee}`, `MULTi ${annee - 1}`, `FRENCH ${annee - 1}`].map((q) => film(q, recent)),
    serie('VOSTFR', recent),
    ...['VFF', 'VF2', 'MULTi 1080p', 'FRENCH 1080p', '2160p'].map((q) => film(q, ancien)),
    ...['MULTi S01', 'FRENCH S01', 'S01 COMPLETE', 'MULTi S02'].map((q) => serie(q, ancien)),
    // Les années passées, pour les films qu'on connaît déjà.
    ...[annee - 2, annee - 3, annee - 4, 2019, 2016, 2013, 2010, 2005, 2001, 1999, 1994, 1985].filter((a, i, l) => l.indexOf(a) === i).map((a) => film(`MULTi ${a}`, ancien)),
    ...langues.flatMap((l) => mots[l]).flatMap((q) => [film(q, recent), serie(q, recent)])
  ]
}

/** films, series : la bibliothèque, pour ne pas reproposer ce qui y est déjà. */
export function creerFlux({ config, radarr, sonarr, prowlarr, films, series }) {
  const fichier = config.donnees && join(config.donnees, 'flux.json')
  const pause = (ms) => new Promise((ok) => setTimeout(ok, ms).unref())
  const garde = (() => {
    try {
      const j = JSON.parse(readFileSync(fichier, 'utf8'))
      if (j.version === 1) return j
    } catch {
      // premier passage
    }
    return { version: 1, recherches: {}, fiches: {} }
  })()
  let version = Date.now()
  let brut = null
  let calcul = null
  let travail = null
  let avancement = null
  const rates = new Map()
  /** Les langues demandées depuis le lancement, en plus des recherches habituelles. */
  const demandees = new Set()

  let enregistre = 0
  const enregistrer = (tout = false) => {
    if (!fichier || (!tout && Date.now() - enregistre < 5000)) return
    enregistre = Date.now()
    try {
      mkdirSync(config.donnees, { recursive: true })
      writeFileSync(`${fichier}.tmp`, JSON.stringify(garde))
      renameSync(`${fichier}.tmp`, fichier)
    } catch {
      // seulement un raccourci
    }
  }

  const aChercher = () =>
    recherches(undefined, [...demandees]).filter((r) => !(Date.now() - (garde.recherches[r.cle]?.date ?? 0) < r.age) && !recent(r.cle))

  /** Les versions trouvées, rangées par titre annoncé. Recalculé seulement quand une recherche arrive. */
  function agreger() {
    if (brut) return brut
    brut = new Map()
    const vues = new Set()
    for (const r of recherches(undefined, Object.keys(CHOIX))) {
      for (const [title, size, seeders] of garde.recherches[r.cle]?.versions ?? []) {
        const id = identite(title, r.type)
        if (!id || vues.has(`${title}|${size}`)) continue
        vues.add(`${title}|${size}`)
        const cle = `${r.type}|${cleNom(id.noms[0])}|${id.annee || ''}`
        let e = brut.get(cle)
        if (!e) brut.set(cle, (e = { cle, type: r.type, ...id, versions: [], poids: 0 }))
        e.versions.push({ title, size, seeders })
        e.poids += Math.min(seeders, 100)
      }
    }
    return brut
  }

  const connue = (cle) => {
    const f = garde.fiches[cle]
    // Un titre inconnu, ou pas encore sorti, est redemandé quelques jours plus tard.
    return f && (f.fiche?.sorti || Date.now() - f.date < 3 * JOUR)
  }
  const recent = (cle) => Date.now() - (rates.get(cle) ?? 0) < 5 * 60_000
  /** Reste à reconnaître, les titres les plus partagés d'abord : ce sont ceux qu'on veut voir en premier. */
  const aReconnaitre = (type, passes = new Set()) =>
    [...agreger().values()].filter((e) => e.type === type && !connue(e.cle) && !passes.has(e.cle) && !recent(e.cle) && e.versions.some((v) => v.seeders >= 2)).sort((a, b) => b.poids - a.poids)

  async function reconnaitreUn(e) {
    let trouve = null
    for (const nom of e.noms) {
      const terme = encodeURIComponent(e.annee ? `${nom} ${e.annee}` : nom)
      const r = e.type === 'film' ? await radarr('GET', `movie/lookup?term=${terme}`, undefined, 30000) : await sonarr('GET', `series/lookup?term=${terme}`, undefined, 30000)
      trouve = reconnaitre(r, e.noms, e.annee)
      if (trouve) break
    }
    garde.fiches[e.cle] = { date: Date.now(), fiche: trouve && (e.type === 'film' ? ficheFilm(trouve) : ficheSerie(trouve)) }
  }

  async function travailler(liste) {
    let chercheEncore = true
    avancement = { fait: 0, total: liste.length, reste: 0 }
    // Une recherche à la fois : chacune interroge toutes les sources.
    const chercheur = (async () => {
      for (const r of liste) {
        try {
          const l = await prowlarr('GET', `search?query=${encodeURIComponent(r.q)}&type=${r.type === 'film' ? 'movie' : 'search'}&categories=${r.type === 'film' ? 2000 : 5000}&limit=100`, undefined, 90000)
          const versions = l.filter((x) => (x.seeders ?? 0) >= 1 && x.protocol !== 'usenet').map((x) => [x.title, x.size ?? 0, x.seeders])
          // Rien du tout : plutôt des sources en panne qu'un vrai vide. On garde ce qu'on avait et on redemande dans une heure.
          garde.recherches[r.cle] = versions.length ? { date: Date.now(), versions } : { date: Date.now() - r.age + HEURE, versions: garde.recherches[r.cle]?.versions ?? [] }
          brut = null
          version++
          enregistrer()
        } catch {
          rates.set(r.cle, Date.now())
        }
        avancement.fait++
        await pause(config.pauseFlux ?? 1500)
      }
      chercheEncore = false
    })()

    // Trois films et trois séries à la fois, chacun de leur côté : une réponse lente ne retient pas l'autre.
    const reste = { film: 0, serie: 0 }
    const reconnaitreTout = async (type) => {
      const passes = new Set()
      const enCours = new Set()
      let file = []
      let pannes = 0
      let faits = 0
      // Radarr ou Sonarr en panne : ses titres attendront le prochain passage.
      while (pannes < 5) {
        if (!file.length || faits >= 30) {
          file = aReconnaitre(type, passes)
          faits = 0
        }
        reste[type] = file.length + enCours.size
        avancement.reste = reste.film + reste.serie
        if (!file.length && !enCours.size && !chercheEncore) break
        if (!file.length || enCours.size >= 3) {
          await (enCours.size ? Promise.race(enCours) : pause(300))
          continue
        }
        const e = file.shift()
        if (passes.has(e.cle)) continue
        passes.add(e.cle)
        faits++
        const p = reconnaitreUn(e)
          .then(
            () => {
              pannes = 0
              version++
              enregistrer()
            },
            () => {
              pannes++
              rates.set(e.cle, Date.now())
            }
          )
          .finally(() => enCours.delete(p))
        enCours.add(p)
      }
      await Promise.all(enCours)
      reste[type] = 0
    }
    await Promise.all([reconnaitreTout('film'), reconnaitreTout('serie')])
    await chercheur
  }

  /** Démarre l'exploration s'il y a du neuf à lire ; sans attendre la fin. */
  let encore = false
  function explorer(langue) {
    if (langue in CHOIX && !demandees.has(langue)) {
      demandees.add(langue)
      encore = Boolean(travail)
    }
    if (travail) return
    const liste = aChercher()
    if (!liste.length && !aReconnaitre('film').length && !aReconnaitre('serie').length) return
    travail = travailler(liste)
      .catch((e) => console.error(e))
      .finally(() => {
        // Les titres qu'aucune recherche ne montre plus sont oubliés au bout d'un mois.
        const vus = agreger()
        for (const [cle, f] of Object.entries(garde.fiches)) if (!vus.has(cle) && Date.now() - f.date > 30 * JOUR) delete garde.fiches[cle]
        enregistrer(true)
        travail = null
        avancement = null
        version++
        if (encore) {
          encore = false
          explorer()
        }
      })
  }

  /** Les titres reconnus et vraiment disponibles, les plus connus d'abord. Plusieurs noms peuvent désigner le même. */
  function titres() {
    if (calcul?.version === version) return calcul.titres
    const par = new Map()
    for (const e of agreger().values()) {
      const fiche = garde.fiches[e.cle]?.fiche
      if (!fiche?.sorti) continue
      const id = e.type === 'film' ? `f${fiche.tmdbId}` : `s${fiche.tvdbId}`
      const deja = par.get(id)
      if (deja) deja.versions.push(...e.versions)
      else par.set(id, { fiche, versions: [...e.versions] })
    }
    const l = []
    for (const { fiche, versions } of par.values()) {
      if (fiche.type === 'serie') {
        const s = dispoSerie(versions, fiche.langue)
        if (s) l.push({ ...fiche, listes: [], saison: s.saison, dispo: s.dispo })
      } else {
        const dispo = disponibilite(versions, undefined, fiche.langue)
        if (dispo.etat === 'ok') l.push({ ...fiche, listes: [], dispo })
      }
    }
    l.sort((a, b) => b.votes - a.votes)
    calcul = { version, titres: l }
    return l
  }

  return {
    routes: {
      /** v : la version déjà reçue par l'interface ; rien n'est renvoyé tant qu'elle n'a pas changé. langue : en, es ou de, à chercher aussi. */
      'GET decouverte/sources': async (_, __, params) => {
        const [f, s] = await Promise.all([films().catch(() => null), series().catch(() => null)])
        explorer(params?.get('langue'))
        const ids = new Set([...(f ?? []).map((m) => `f${m.tmdbId}`), ...(s ?? []).map((x) => `s${x.tvdbId}`)])
        const v = `${version}.${ids.size}`
        const reponse = { version: v, avancement: avancement && { ...avancement } }
        if (params?.get('v') === v) return { ...reponse, titres: null }
        // Sans Radarr (ou Sonarr), on ne sait pas ce qui est déjà là : rien de ce type n'est proposé.
        return { ...reponse, titres: titres().filter((t) => (t.type === 'serie' ? s && !ids.has(`s${t.tvdbId}`) : f && !ids.has(`f${t.tmdbId}`))) }
      }
    }
  }
}
