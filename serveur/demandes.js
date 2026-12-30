// Qui a demandé quoi, et ce qui ne fait que passer par le serveur. Demandé « ici » (toujours, pour un compte limité à son appareil), le
// serveur le télécharge, l'envoie, puis le supprime. Jamais avant que chaque appareil qui l'attend l'ait reçu en
// entier, et jamais ce qui était déjà là ou ce que quelqu'un d'autre garde sur le serveur.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import { join } from 'node:path'

/** Entre la fin de l'envoi et la suppression : le temps de recommencer si l'appareil n'a pas pu l'enregistrer. */
const PATIENCE = 5 * 60_000
const ENTIERE = 'tout'
const plein = (o) => Object.keys(o).length > 0
const minuscules = (l) => [...new Set(l.map((h) => (h ?? '').toLowerCase()).filter(Boolean))]

/**
 * appareilPossible  Séance sait quand un fichier est définitif (Docker) : on peut demander « ici »
 * torrents  () => les torrents connus, ou null si qBittorrent n'est pas joignable
 * oublier   les listes de films et de séries ont changé
 */
export function creerDemandes({ dossier, radarr, sonarr, films, series, fileFilms, fileSeries, torrents, supprimerTorrents, admise, appareilPossible = true, oublier = () => {}, patience = PATIENCE }) {
  const fichier = dossier && join(dossier, 'demandes.json')
  /**
   * neuf : le compte qui a fait venir ce titre. qui : tous ceux qui l'ont demandé. passage : à supprimer après envoi.
   * attend : { compte: 'tout' ou [épisodes] }. recu : { épisode (0 pour un film): { compte: { version, le } } }.
   * partiel : { épisode: { compte: { version, jusqua } } }. faits : les épisodes envoyés puis supprimés.
   */
  let v = { films: {}, series: {} }
  try {
    if (fichier) v = { ...v, ...JSON.parse(readFileSync(fichier, 'utf8')) }
  } catch {
    // aucune demande enregistrée
  }
  const enregistrer = () => {
    if (!fichier) return
    try {
      mkdirSync(dossier, { recursive: true })
      writeFileSync(`${fichier}.nouveau`, JSON.stringify(v))
      renameSync(`${fichier}.nouveau`, fichier)
    } catch (e) {
      console.error(`demandes : ${e.message}`)
    }
  }
  /** Les envois en cours, par « type:id ». */
  const envois = new Map()

  const surAppareil = (u) => Boolean(u && !u.admin && u.droit === 'appareil')
  const veut = (e, compte, episode) => e.attend[compte] === ENTIERE || Boolean(e.attend[compte]?.includes(episode))
  const attendu = (e, episode) => Object.keys(e.attend).filter((c) => veut(e, c, episode))
  const oublierRecu = (e, episodes) => {
    for (const n of episodes) {
      delete e.recu[n]
      delete e.partiel[n]
    }
    e.faits = e.faits.filter((n) => !episodes.includes(n))
  }

  /** neuf : le titre n'était pas dans la liste. episodes : ceux d'une série déjà là que personne n'attendait. */
  function noter(type, id, u, { neuf = false, episodes = [], ici } = {}) {
    if (!u || !id) return
    const vide = { neuf: neuf ? u.id : null, qui: [], passage: false, attend: {}, recu: {}, partiel: {}, faits: [] }
    const e = (v[type][id] = neuf ? vide : (v[type][id] ?? vide))
    if (!e.qui.includes(u.id)) e.qui.push(u.id)
    // Relancer ou changer de version ne dit pas où : ça reste où il l'avait demandé.
    if (!surAppareil(u) && !(appareilPossible && (ici ?? Boolean(e.attend[u.id])))) {
      // Demandé pour le serveur : il reste.
      e.passage = false
      e.attend = {}
    } else if (neuf) Object.assign(e, { passage: true, attend: { [u.id]: ENTIERE } })
    else if (type === 'films') {
      if (e.passage) e.attend[u.id] = ENTIERE
    } else if (episodes.length && e.attend[u.id] !== ENTIERE) {
      e.passage = true
      e.attend[u.id] = [...new Set([...(e.attend[u.id] ?? []), ...episodes])]
    }
    oublierRecu(e, type === 'films' ? [0] : episodes)
    enregistrer()
  }

  /** Avant une demande : l'état des lieux. Renvoie ce qu'il faut noter une fois la demande acceptée. */
  async function preparer(u, methode, route, corps) {
    if (!u || methode === 'GET') return null
    const ajout = /^(films|series|versions\/(choisir|regarder)(-serie)?)$/.test(route)
    const ici = corps?.ici === true || (ajout ? false : undefined)
    const quoi = `${methode} ${route}`
    if (quoi === 'POST films' || quoi === 'POST versions/choisir' || quoi === 'POST versions/regarder') {
      const deja = (await films()).find((m) => m.tmdbId === Number(corps?.tmdbId))
      return (r) => noter('films', r?.id, u, { neuf: !deja, ici })
    }
    const film = /^POST films\/(\d+)\/(?:versions|chercher)$/.exec(quoi) ?? /^PUT films\/(\d+)\/pistes$/.exec(quoi)
    if (film) return () => noter('films', Number(film[1]), u)
    const m = /^(?:POST|PUT) series\/(\d+)\/(?:(saisons|episodes)\/(\d+)(?:\/chercher)?|versions|chercher)$/.exec(quoi)
    if (!ajout && !m) return null
    if (methode === 'PUT' && corps?.suivie !== true && corps?.suivi !== true) return null
    const deja = ajout ? (await series()).find((s) => s.tvdbId === Number(corps?.tvdbId)) : { id: Number(m[1]) }
    if (!deja) return (r) => noter('series', r?.id, u, { neuf: true, ici })
    const saisons = m?.[2] === 'saisons' ? [Number(m[3])] : (corps?.saisons ?? [corps?.saison]).map(Number)
    const voulu = (e) =>
      m?.[2] === 'episodes' ? e.id === Number(m[3]) : Array.isArray(corps?.episodes) ? corps.episodes.some((x) => x?.saison === e.seasonNumber && x?.numero === e.episodeNumber) : saisons.includes(e.seasonNumber)
    const connue = v.series[deja.id]
    // Un épisode déjà là, ou que le serveur attendait déjà, reste au serveur.
    const libres = (await sonarr('GET', `episode?seriesId=${deja.id}`)).filter((e) => voulu(e) && ((!e.hasFile && !e.monitored) || (connue?.passage && attendu(connue, e.id).length)))
    return () => noter('series', deja.id, u, { episodes: libres.map((e) => e.id), ici })
  }

  const versionDe = async (chemin) => {
    const s = chemin && (await stat(chemin).catch(() => null))
    return s?.isFile() ? `${s.size}:${Math.floor(s.mtimeMs)}` : null
  }

  /**
   * Un fichier part vers l'appareil de ce compte. null si ce n'est pas lui qui l'attend. Reçu en entier : un envoi qui va jusqu'au
   * dernier octet, commencé au début ou là où le précédent s'était arrêté (reprise du navigateur).
   */
  function envoi(u, type, id, episode = 0) {
    const e = v[type][id]
    if (!u || !e?.passage || !veut(e, u.id, episode)) return null
    const cle = `${type}:${id}`
    return {
      debuter(infos) {
        const version = `${infos.size}:${Math.floor(infos.mtimeMs)}`
        envois.set(cle, (envois.get(cle) ?? 0) + 1)
        // Il le redemande : ce qu'on croyait reçu ne l'est peut-être pas.
        if (e.recu[episode]?.[u.id]) {
          delete e.recu[episode][u.id]
          enregistrer()
        }
        return ({ debut, fin, lus, complet }) => {
          const reste = envois.get(cle) - 1
          if (reste) envois.set(cle, reste)
          else envois.delete(cle)
          if (v[type][id] !== e) return
          const avant = e.partiel[episode]?.[u.id]
          const jusque = avant?.version === version ? avant.jusqua : 0
          if (debut <= jusque) {
            const jusqua = Math.max(jusque, complet ? fin + 1 : Math.min(debut + lus, infos.size - 1))
            ;(e.partiel[episode] ??= {})[u.id] = { version, jusqua }
            if (complet && jusqua >= infos.size) (e.recu[episode] ??= {})[u.id] = { version, le: Date.now() }
          }
          enregistrer()
        }
      }
    }
  }

  /** Tous ceux qui attendent ce fichier, et eux seuls, l'ont reçu tel qu'il est, depuis assez longtemps. */
  function parti(e, episode, version) {
    const comptes = attendu(e, episode)
    return Boolean(version) && comptes.length > 0 && comptes.every((c) => e.recu[episode]?.[c]?.version === version && Date.now() - e.recu[episode][c].le >= patience)
  }

  /** Les torrents d'abord : s'ils échouent, on recommencera au prochain passage. */
  async function retirerTorrents(hashes) {
    if (!hashes.length) return
    const la = await torrents()
    if (!la) throw new Error('qBittorrent n’est pas joignable')
    const voulus = la.filter((t) => hashes.includes(t.hash.toLowerCase())).map((t) => t.hash)
    if (voulus.length) await supprimerTorrents(voulus)
  }

  async function passeFilm(id, e) {
    if (!plein(e.recu)) return
    const m = await radarr('GET', `movie/${id}`)
    const chemin = m.hasFile && admise(m.movieFile?.path)
    if (!parti(e, 0, await versionDe(chemin))) return
    if ((await fileFilms()).some((q) => q.movieId === id)) return
    const h = [await radarr('GET', `history/movie?movieId=${id}`)].flat()
    // Redemandé ou en cours de renvoi pendant ces lectures : on ne touche à rien.
    if (envois.has(`films:${id}`) || !e.passage || !e.recu[0]) return
    await retirerTorrents(minuscules(h.map((x) => x.downloadId)))
    await radarr('DELETE', `movie/${id}?deleteFiles=true&addImportExclusion=false`)
    delete v.films[id]
    console.log(`envoyé puis supprimé : ${m.title}`)
    return true
  }

  async function passeSerie(id, e) {
    if (!plein(e.recu) && !e.faits.length) return
    const [episodes, fichiers] = await Promise.all([sonarr('GET', `episode?seriesId=${id}`), sonarr('GET', `episodefile?seriesId=${id}`)])
    let change = false
    for (const f of fichiers) {
      // Un même fichier peut contenir deux épisodes : il part quand les deux ont été demandés et envoyés.
      const dedans = episodes.filter((x) => x.episodeFileId === f.id)
      const version = await versionDe(admise(f.path))
      const recus = dedans.some((x) => parti(e, x.id, version))
      if (!recus || !dedans.every((x) => attendu(e, x.id).length && attendu(e, x.id).every((c) => dedans.some((y) => e.recu[y.id]?.[c]?.version === version))) || envois.has(`series:${id}`) || !e.passage) continue
      const ids = dedans.map((x) => x.id)
      // Plus suivi d'abord : sinon Sonarr le chercherait de nouveau.
      await sonarr('PUT', 'episode/monitor', { episodeIds: ids, monitored: false })
      await sonarr('DELETE', `episodefile/${f.id}`)
      oublierRecu(e, ids)
      e.faits.push(...ids)
      for (const x of dedans) Object.assign(x, { hasFile: false, monitored: false })
      change = true
      enregistrer()
    }
    if (!e.faits.length) return change
    // Un pack ne part que lorsque tous les épisodes qu'il a apportés sont partis.
    const file = await fileSeries()
    const parTorrent = new Map()
    for (const x of [await sonarr('GET', `history/series?seriesId=${id}`)].flat()) {
      const h = (x.downloadId ?? '').toLowerCase()
      if (h && x.episodeId) parTorrent.set(h, [...(parTorrent.get(h) ?? []), x.episodeId])
    }
    const enFile = new Set(file.map((q) => (q.downloadId ?? '').toLowerCase()))
    await retirerTorrents([...parTorrent].filter(([h, eps]) => !enFile.has(h) && eps.every((n) => e.faits.includes(n))).map(([h]) => h))
    // La série n'était là que pour ça, et plus rien n'est attendu.
    if (e.neuf && e.passage && !episodes.some((x) => x.hasFile || x.monitored) && !file.some((q) => q.seriesId === id)) {
      await sonarr('DELETE', `series/${id}?deleteFiles=false&addImportListExclusion=false`)
      delete v.series[id]
      change = true
    }
    return change
  }

  let enCours = null
  const passe = () =>
    (enCours ??= (async () => {
      let change = false
      for (const [type, liste, traiter] of [['films', films, passeFilm], ['series', series, passeSerie]]) {
        if (!plein(v[type])) continue
        const connus = await liste().then((l) => new Set(l.map((x) => x.id)), () => null)
        // Radarr ou Sonarr muet : on repassera.
        if (!connus) continue
        for (const [cle, e] of Object.entries(v[type])) {
          const id = Number(cle)
          if (!connus.has(id)) {
            // Tout juste ajouté, il n'est peut-être pas encore dans la liste gardée : au deuxième passage seulement.
            if (e.absent) delete v[type][cle]
            else e.absent = true
            continue
          }
          delete e.absent
          if (!e.passage || envois.has(`${type}:${cle}`)) continue
          try {
            if (await traiter(id, e)) change = true
          } catch (x) {
            console.error(`envoi puis suppression (${type} ${cle}) : ${x.message}`)
          }
        }
      }
      if (change) oublier()
      enregistrer()
    })().finally(() => (enCours = null)))

  return {
    preparer,
    envoi,
    passe,
    /** Ce titre est à lui seul : il peut le changer ou le retirer. */
    gerable(u, type, id) {
      const e = v[type][id]
      return !u || u.admin || Boolean(e && e.neuf === u.id && e.qui.length === 1)
    },
    /** Les comptes qui ont demandé ce titre. */
    demandePar: (type, id) => [...(v[type][id]?.qui ?? [])],
    /** Un titre retiré après avoir été regardé : sa demande part aussi, si personne d'autre ne l'avait faite. */
    oublierTitre(type, id, compte) {
      const e = v[type][id]
      if (!e || e.qui.some((c) => c !== compte)) return
      delete v[type][id]
      enregistrer()
    },
    /** Ce titre sera supprimé du serveur une fois envoyé. */
    passage: (type, id) => Boolean(v[type][id]?.passage),
    /** L'administrateur décide de le garder. */
    garder(type, id) {
      const e = v[type][id]
      if (!e) return
      Object.assign(e, { passage: false, attend: {}, recu: {}, partiel: {} })
      enregistrer()
    },
    surveiller(ms = 60_000) {
      const m = setInterval(() => void passe(), ms)
      m.unref()
      return () => clearInterval(m)
    }
  }
}
