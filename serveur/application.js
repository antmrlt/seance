// Ce que l'interface peut demander. Chaque route renvoie du JSON.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { readFile, stat, statfs } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { creerArr, Erreur } from './arr.js'
import { creerAvis } from './avis.js'
import { creerDetails } from './details.js'
import { creerDossiers, dedans, dossiersVideos } from './dossiers.js'
import { creerDemandes } from './demandes.js'
import { creerEphemeres } from './ephemere.js'
import { estAdmin, verifierDroit } from './droits.js'
import { creerMenageAuto } from './menage.js'
import { apercu, champs, memeVersion, motif, correspond, dernierEtat, disponibilite, film, filmTrouve, menage, plusLegere, serie, suggestion, telechargements, telechargementsSeries, versions } from './modele.js'
import { creerFlux } from './decouverte.js'
import { creerListes } from './liste.js'
import { creerRemplacements } from './remplacement.js'
import { creerLivraisons } from './livraisons.js'
import { chercherPack, choisirEpisode, choisirVersion, cleLecture, creerLectures, episodeSuivant, fichierEpisode, fichierFilm, outilsVideo, placerFichiers, sourceFichier, sourceTorrent, VIDEO } from './lecture.js'
import { ecrireLangues, lireLangues } from './langues.js'
import { creerEssais } from './essais.js'
import { creerVpn } from './vpn.js'
import { creerSeries } from './series.js'
import { AVEC_QUALITE, nomDeFilm } from './noms.js'
import { creerSousTitres } from './soustitres.js'
import { creerTitres } from './titres.js'

const pause = (ms) => new Promise((ok) => setTimeout(ok, ms))
/** Langue voulue → langue du profil de Radarr, et le nom du profil jumeau qui la porte. */
const LANGUES = { vo: [{ id: -2, name: 'Original' }, 'VO'], vf: [{ id: 2, name: 'French' }, 'VF'], tous: [{ id: -1, name: 'Any' }, 'toutes langues'] }
const JUMEAU = ' · '
const FRANCAIS = 2
const ANGLAIS = 1
const lancer = (exe, args, options = {}) => spawn(exe, args, { detached: true, stdio: 'ignore', ...options }).on('error', () => {}).unref()

/** Garde une réponse quelques secondes : l'interface interroge le serveur en continu. */
function memo(ms, lire) {
  let date = 0
  let promesse = null
  const f = () => {
    if (!promesse || Date.now() - date > ms) {
      date = Date.now()
      promesse = lire()
      promesse.catch(() => (promesse = null))
    }
    return promesse
  }
  f.oublier = () => (promesse = null)
  return f
}

/** systeme : les programmes derrière Séance (serveur/systeme), facultatif dans les tests. imports : les sous-titres en Docker. */
export function creerApplication(config, qb, systeme = null, acces = null, imports = null) {
  const radarr = creerArr('Radarr', `${config.radarr}/api/v3`, config.configRadarr)
  const prowlarr = creerArr('Prowlarr', `${config.prowlarr}/api/v1`, config.configProwlarr)
  const sonarr = creerArr('Sonarr', `${config.sonarr}/api/v3`, config.configSonarr)
  const journal = join(config.outils, 'sous-titres.jsonl')
  const langues = () => lireLangues(config.outils, config.langueSousTitres)
  // En Docker, le VPN se place devant le conteneur de qBittorrent (docker-compose.vpn.yml).
  const vpn = config.docker ? null : creerVpn({ donnees: config.donnees, qb, cartes: config.cartesReseau })
  /** « Ouvrir le dossier » n'a de sens que sur le PC : en conteneur il n'y a pas d'explorateur. */
  const ouvrirDossier = config.docker
    ? () => {
        throw new Erreur('En Docker, ouvre le dossier des médias depuis ton ordinateur.', 400)
      }
    : lancer

  const films = memo(4000, () => radarr('GET', 'movie'))
  const sources = memo(8000, () => prowlarr('GET', 'indexer'))
  const catalogue = memo(3600_000, () => prowlarr('GET', 'indexer/schema', undefined, 60000))
  const etatQb = memo(4000, () => qb.etat())
  systeme?.surChangement?.(() => [films, sources, etatQb].forEach((m) => m.oublier()))
  /** Une source prête à être envoyée à Prowlarr : les valeurs choisies, sinon celles par défaut. */
  async function remplir(modele, valeurs) {
    const s = structuredClone(modele)
    const permis = new Map(champs(s).map((c) => [c.nom, c]))
    for (const f of s.fields) {
      const c = permis.get(f.name)
      if (!c || c.type === 'info') continue
      f.value = valeurs && Object.hasOwn(valeurs, f.name) ? valeurs[f.name] : c.valeur
    }
    const [profil] = await prowlarr('GET', 'appprofile')
    return { ...s, enable: true, appProfileId: profil.id }
  }
  const essais = creerEssais({
    dossier: config.donnees,
    async tester(modele) {
      try {
        await prowlarr('POST', 'indexer/test', await remplir(modele), 40000)
      } catch (e) {
        // Prowlarr fermé en cours de route : ce n'est pas la faute des sources.
        if (e.message === 'Prowlarr ne répond pas.') e.arret = true
        throw e
      }
    }
  })
  const modeleDe = async (n) => {
    const s = (await catalogue())[n]
    if (!s) throw new Erreur('Source inconnue.', 404)
    if (s.protocol === 'usenet') throw new Erreur('Site Usenet : Séance télécharge avec qBittorrent, qui ne lit que les torrents.', 400)
    return s
  }
  const importes = memo(15000, async () => {
    // 3 = import terminé
    const h = await radarr('GET', 'history?eventType=3&pageSize=500&sortKey=date&sortDirection=descending')
    return new Set(h.records.map((r) => (r.downloadId ?? '').toLowerCase()).filter(Boolean))
  })
  const lireSousTitres = async () => dernierEtat((await readFile(journal, 'utf8').catch(() => '')).split('\n').filter(Boolean))
  const file = async () => (await radarr('GET', 'queue?pageSize=200&includeMovie=true&includeUnknownMovieItems=true')).records

  const filmDe = async (id) => {
    const m = await radarr('GET', `movie/${id}`)
    if (!m.hasFile) throw new Erreur('Ce film n’a pas encore de fichier.', 400)
    return m
  }
  /** Les versions jugées par Radarr, gardées 10 minutes par film : rouvrir la liste est immédiat. */
  const releases = new Map()
  const releasesDe = (id, frais = false) => {
    const e = releases.get(id)
    if (!frais && e && Date.now() - e.date < 600_000) return e.promesse
    const promesse = radarr('GET', `release?movieId=${id}`, undefined, 120000)
    releases.set(id, { date: Date.now(), promesse })
    promesse.catch(() => releases.get(id)?.promesse === promesse && releases.delete(id))
    return promesse
  }
  /** Versions vues par les sources, pour pouvoir en envoyer une sans attendre Radarr. */
  const apercus = new Map()
  const garder = (r) => {
    apercus.set(r.guid, r)
    if (apercus.size > 2000) apercus.delete(apercus.keys().next().value)
  }

  /** Mode « le plus léger » : Séance prend elle-même la plus petite version acceptée, sinon Radarr cherche comme d'habitude. */
  /** Surveillé : Radarr le cherche (et le cherchera encore). Arrêté : il le laisse tranquille. */
  async function surveiller(id, oui) {
    const m = await radarr('GET', `movie/${id}`)
    if (m.monitored !== oui) await radarr('PUT', `movie/${id}`, { ...m, monitored: oui })
    films.oublier()
  }

  async function chercher(id, leger) {
    await surveiller(id, true)
    if (leger) {
      try {
        const choix = plusLegere(await releasesDe(id, true))
        if (choix) {
          await radarr('POST', 'release', { guid: choix.guid, indexerId: choix.indexerId }, 60000)
          releases.delete(id)
          return
        }
      } catch {
        // Radarr cherchera lui-même
      }
    }
    await radarr('POST', 'command', { name: 'MoviesSearch', movieIds: [id] })
  }

  /** Disponibilité des films et séries proposés : trois recherches à la fois, gardées 12 heures. Clés : f:tmdbId, s:tvdbId. */
  const listes = memo(3600_000, () => radarr('GET', 'importlist/movie?includeRecommendations=true&includeTrending=true&includePopular=true', undefined, 60000))
  // Gardée sur le disque (donnees/decouverte.json) : un redémarrage ne relance pas toutes les vérifications.
  const fichierDispos = config.donnees && join(config.donnees, 'decouverte.json')
  const dispos = new Map(
    (() => {
      try {
        return fichierDispos ? Object.entries(JSON.parse(readFileSync(fichierDispos, 'utf8'))).map(([k, v]) => [/^\d+$/.test(k) ? `f:${k}` : k, v]) : []
      } catch {
        return []
      }
    })()
  )
  const enregistrerDispos = () => {
    if (!fichierDispos) return
    try {
      mkdirSync(config.donnees, { recursive: true })
      writeFileSync(fichierDispos, JSON.stringify(Object.fromEntries([...dispos].filter(([, v]) => Date.now() - v.date < 12 * 3600_000))))
    } catch {
      // seulement un raccourci
    }
  }
  const aVerifier = new Map()
  let verification = null
  const verifierUn = async (cle, controle) => {
    try {
      dispos.set(cle, { date: Date.now(), ...(await controle()) })
    } catch {
      dispos.set(cle, { date: Date.now() - 11 * 3600_000, etat: 'inconnu' })
    }
    aVerifier.delete(cle)
    enregistrerDispos()
  }
  /** À vérifier si jamais vu ou vu il y a plus de 12 heures. La vérification démarre seule. */
  const planifier = (cle, controle) => {
    const d = dispos.get(cle)
    if (!aVerifier.has(cle) && (!d || Date.now() - d.date > 12 * 3600_000)) aVerifier.set(cle, controle)
    if (aVerifier.size) void verifier()
  }
  const dispoDe = (cle) => (aVerifier.has(cle) && !dispos.has(cle) ? null : dispos.get(cle))
  const controleFilm = (m) => async () => {
    const r = await prowlarr('GET', `search?query=${encodeURIComponent(`${m.title} ${m.year}`)}&type=movie&categories=2000&limit=100`, undefined, 90000)
    return disponibilite(r.filter((x) => correspond(x.title, [m.title], m.year)))
  }
  // Trois films à la fois : assez pour finir en une ou deux minutes, sans assaillir les sources.
  const verifier = () =>
    (verification ??= (async () => {
      const enCours = new Set()
      while (aVerifier.size) {
        const suivant = [...aVerifier].find(([id]) => !enCours.has(id))
        if (!suivant || enCours.size >= 3) {
          await pause(200)
          continue
        }
        enCours.add(suivant[0])
        void verifierUn(...suivant).finally(() => enCours.delete(suivant[0]))
        await pause(300)
      }
      verification = null
    })())

  /** Renommer : Radarr relit les titres si la langue change, déplace les dossiers, puis renomme les fichiers. */
  async function attendre(commande) {
    for (let i = 0; i < 300; i++) {
      const c = await radarr('GET', `command/${commande.id}`)
      if (!['queued', 'started'].includes(c.status)) return
      await pause(2000)
    }
  }
  async function toutRenommer(langueChangee, deplacer) {
    let liste = await radarr('GET', 'movie')
    if (langueChangee) {
      await attendre(await radarr('POST', 'command', { name: 'RefreshMovie', movieIds: liste.map((m) => m.id) }))
      liste = await radarr('GET', 'movie')
    }
    if (deplacer) {
      for (const racine of new Set(liste.map((m) => m.rootFolderPath).filter(Boolean)))
        await radarr('PUT', 'movie/editor', { movieIds: liste.filter((m) => m.rootFolderPath === racine).map((m) => m.id), rootFolderPath: racine, moveFiles: true }, 120000)
      // Le déplacement se fait après la réponse : renommer avant la fin viserait les anciens dossiers.
      for (let i = 0; i < 150; i++) {
        const commandes = await radarr('GET', 'command').catch(() => [])
        if (![commandes].flat().some((c) => /^(Bulk)?MoveMovie$/.test(c?.name) && ['queued', 'started'].includes(c.status))) break
        await pause(1000)
      }
    }
    const avecFichier = liste.filter((m) => m.hasFile).map((m) => m.id)
    if (avecFichier.length) await attendre(await radarr('POST', 'command', { name: 'RenameMovie', movieIds: avecFichier }))
    await titres.passer()
    films.oublier()
  }

  /** Le profil de qualité choisi, dans la langue voulue : un profil jumeau est créé la première fois (« HD-1080p · VF »). */
  async function profilPour(id, langue) {
    const voulue = LANGUES[langue]
    const profils = await radarr('GET', 'qualityprofile')
    const choisi = profils.find((p) => p.id === Number(id))
    if (!choisi) throw new Erreur('Profil de qualité inconnu.', 400)
    if (!voulue) return choisi.id
    const base = choisi.name.includes(JUMEAU) ? (profils.find((p) => p.name === choisi.name.split(JUMEAU)[0]) ?? choisi) : choisi
    const meme = (p) => p.language?.id === voulue[0].id
    if (meme(base)) return base.id
    const nom = `${base.name}${JUMEAU}${voulue[1]}`
    const jumeau = profils.find((p) => p.name === nom)
    if (jumeau) return jumeau.id
    const { id: _, ...copie } = base
    return (await radarr('POST', 'qualityprofile', { ...copie, name: nom, language: voulue[0] })).id
  }

  async function ajouter({ tmdbId, profil, langue, recherche }) {
    const m = await radarr('GET', `movie/lookup/tmdb?tmdbId=${Number(tmdbId)}`, undefined, 30000)
    if (m.id) return { id: m.id, nouveau: false }
    const dossiers = await radarr('GET', 'rootfolder')
    if (!dossiers.length) throw new Erreur('Aucun dossier de films n’est réglé dans Radarr.', 400)
    const voulu = resolve(config.films).toLowerCase()
    const dossier = dossiers.find((d) => resolve(d.path).toLowerCase() === voulu) ?? dossiers[0]
    const r = await radarr('POST', 'movie', {
      ...m,
      qualityProfileId: await profilPour(profil, langue),
      rootFolderPath: dossier.path,
      monitored: true,
      minimumAvailability: 'released',
      addOptions: { searchForMovie: recherche }
    })
    films.oublier()
    return { id: r.id, nouveau: true }
  }

  /** Une version précise : Radarr la retrouve dans sa recherche et la prend même si ses réglages la refusent, sinon il la reçoit. */
  async function prendre(id, guid, indexerId) {
    const connue = Number.isInteger(indexerId) ? { indexerId } : (await releasesDe(id).catch(() => [])).find((r) => r.guid === guid)
    if (connue) await radarr('POST', 'release', { guid, indexerId: connue.indexerId }, 60000)
    else {
      const b = apercus.get(guid)
      if (!b) throw new Erreur('Cette version n’est plus proposée. Rouvre la liste.', 400)
      const f = await radarr('GET', `movie/${id}`)
      // Radarr refuse qu'on lui pousse une version pour un film qu'il ne surveille plus.
      if (f.monitored === false) await surveiller(id, true)
      // Une fiche de film donne « tt3498820 », une version attend le nombre seul : sinon Radarr répond 400.
      const imdbId = Number(f.imdbId?.replace(/^tt/, '')) || 0
      const r = await radarr('POST', 'release/push', { movieId: id, tmdbId: f.tmdbId, imdbId,title: b.title, downloadUrl: b.downloadUrl ?? b.magnetUrl, magnetUrl: b.magnetUrl, infoUrl: b.infoUrl, guid: b.guid, protocol: b.protocol, publishDate: b.publishDate, size: b.size, indexer: b.indexer, seeders: b.seeders, leechers: b.leechers }, 60000)
      const d = Array.isArray(r) ? r[0] : r
      if (d?.rejected) {
        const raison = motif(d.rejections?.[0]?.reason ?? d.rejections?.[0])
        // Un envoi direct ne permet pas de passer outre le fichier déjà là : seule la liste de Radarr le peut.
        const conseil = raison === 'Pas mieux que ton fichier actuel' ? '. Pour remplacer, prends une version vérifiée par Radarr.' : ''
        throw new Erreur(`Radarr refuse cette version : ${raison}${conseil}`, 400)
      }
    }
    releases.delete(id)
  }

  const remplacements = creerRemplacements({ dossier: config.donnees, radarr, sonarr, apres: () => films.oublier() })

  const series = creerSeries({ config, sonarr, radarr, prowlarr, memo, garder, apercus, planifier, dispoDe, lancer: ouvrirDossier, remplacements })
  /** Les torrents des films et des séries : chacun sa catégorie dans qBittorrent. */
  const tousTorrents = async () => (await Promise.all([qb.torrents(config.categorie), qb.torrents(config.categorieSeries)])).flat()
  const torrentsConnus = async () => ((await etatQb()) === 'ok' ? tousTorrents() : null)
  /** Sonarr éteint ou absent : ni sa file ni ses imports ne comptent. */
  const fileSeries = () => series.file().catch(() => [])
  const tousImportes = async () => new Set([...(await importes()), ...(await series.importes().catch(() => []))])

  /**
   * Pour le ménage automatique, personne ne relit la liste : l'historique est lu avant la file (un rangement en cours
   * y est encore), et un service qui ne répond pas, ou une file trop longue pour être lue en entier, ne supprime rien.
   */
  async function rangees() {
    const lire = async (categorie, historique, queue) => {
      historique.oublier()
      const ranges = await historique()
      const enFile = await queue()
      return enFile.length >= 200 ? [] : menage(await qb.torrents(categorie), enFile, ranges)
    }
    const r = await Promise.allSettled([lire(config.categorie, importes, file), lire(config.categorieSeries, series.importes, series.file)])
    return r.flatMap((x) => x.value ?? [])
  }
  const menageAuto = creerMenageAuto({ dossier: config.donnees, rangees, supprimer: qb.supprimer, patience: config.patienceMenage })

  async function etat(_, __, ___, u) {
    const [f, l, s, q, st, disque, fs, ls, sys] = await Promise.allSettled([file(), films(), sources(), etatQb(), lireSousTitres(), statfs(config.media), series.file(), series.liste(), systeme?.resume() ?? null])
    const connexion = q.status === 'fulfilled' ? q.value : 'eteint'
    let torrents = null
    let transfert = null
    if (connexion === 'ok') [torrents, transfert] = await Promise.all([tousTorrents(), qb.transfert()]).catch(() => [null, null])
    const records = f.status === 'fulfilled' ? f.value : []
    const choix = langues()
    const recordsSeries = fs.status === 'fulfilled' ? fs.value : []
    const enCours = new Set(records.map((r) => r.movieId))
    const seriesEnCours = new Set(recordsSeries.map((r) => r.seriesId))
    const aSupprimer = torrents && f.status === 'fulfilled' ? menage(torrents, [...records, ...recordsSeries], await tousImportes().catch(() => new Set())) : []
    const admin = estAdmin(u)
    /** Ce que ce compte peut en faire, et si le titre ne fait que passer par le serveur. */
    const droits = (type) => (x) => ({ ...x, gerable: demandes.gerable(u, type, x.id), passage: demandes.passage(type, x.id) })
    return {
      utilisateur: u ? { nom: u.nom, admin: u.admin, droit: u.droit } : null,
      services: { radarr: f.status === 'fulfilled', prowlarr: s.status === 'fulfilled', qbittorrent: connexion, sonarr: fs.status === 'fulfilled' },
      telechargements: [...telechargements(records, torrents), ...telechargementsSeries(recordsSeries, torrents)],
      films: l.status === 'fulfilled' ? l.value.map((m) => film(m, enCours, st.value ?? {}, choix)).sort((a, b) => b.ajoute.localeCompare(a.ajoute)).map(droits('films')) : null,
      series: ls.status === 'fulfilled' && fs.status === 'fulfilled' ? ls.value.map((x) => serie(x, seriesEnCours)).sort((a, b) => b.ajoute.localeCompare(a.ajoute)).map(droits('series')) : null,
      sources: s.status === 'fulfilled' ? s.value.length : null,
      vitesse: transfert ? { actuelle: transfert.dl_info_speed, limite: transfert.dl_rate_limit } : null,
      disque: disque.status === 'fulfilled' ? { libre: disque.value.bavail * disque.value.bsize, total: disque.value.blocks * disque.value.bsize } : null,
      menage: !admin ? null : { nombre: aSupprimer.length, taille: aSupprimer.reduce((a, t) => a + t.taille, 0), elements: aSupprimer, auto: menageAuto.actif() },
      systeme: admin && sys.status === 'fulfilled' ? sys.value : null,
      docker: Boolean(config.docker),
      jellyfin: Boolean(config.docker?.jellyfin),
      vpn: (admin && vpn?.resume()) || null,
      /** ffmpeg est là : on peut regarder un film ici, même pendant son téléchargement. */
      regarder: await lectures.disponible().catch(() => false)
    }
  }

  const source = (i) => ({ id: i.id, nom: i.name, active: i.enable, acces: i.privacy, langue: i.language, description: i.description ?? '' })

  /** Le chemin d'une vidéo des dossiers de films et de séries, ou null : rien d'autre ne sort de Séance. */
  function videoAdmise(brut) {
    const chemin = resolve(brut)
    return dossiersVideos(config).some((d) => dedans(chemin, d)) && /\.(mkv|mp4|m4v|avi|mov|ts|webm|wmv)$/i.test(chemin) ? chemin : null
  }
  // En Docker seulement : là, Séance sait quand les sous-titres d'un fichier sont finis.
  const livraisons = config.docker && imports && creerLivraisons({ films, series: () => series.liste(), sonarr, imports, journal, admise: videoAdmise })

  const details = creerDetails(config.details)
  const avis = creerAvis({ dossier: config.donnees, ...config.avis })

  const titres = creerTitres({ radarr, journal, imports, admise: videoAdmise, apres: () => films.oublier() })

  const demandes = creerDemandes({
    dossier: config.donnees,
    radarr,
    sonarr,
    films,
    series: () => series.liste(),
    fileFilms: file,
    fileSeries: series.file,
    torrents: torrentsConnus,
    supprimerTorrents: qb.supprimer,
    admise: videoAdmise,
    oublier: () => (films.oublier(), series.liste.oublier()),
    appareilPossible: Boolean(config.docker),
    patience: config.patienceEnvoi
  })
  /** Le titre qu'apporte un téléchargement de la file, ou 0. */
  const titreDe = async (type, id) => {
    const q = (await (type === 'films' ? file() : series.file())).find((x) => x.id === id)
    return (type === 'films' ? q?.movieId : q?.seriesId) ?? 0
  }

  // ---------- regarder maintenant ----------
  /**
   * Comme un service de streaming : ce qu'une lecture a fait venir seulement pour être regardé (ephemere.js) est retiré à la
   * fin. Jamais ce qui était déjà là ou en route, ni ce que quelqu'un d'autre a demandé entre-temps. Rend true quand c'est fait.
   */
  async function retirerEphemere(x) {
    const type = x.type === 'film' ? 'films' : 'series'
    if (demandes.demandePar(type, x.titre).some((c) => c !== x.compte)) return true
    const hashes = new Set(x.hashes)
    const nous = (q) => hashes.has(String(q.downloadId ?? '').toLowerCase()) || x.versions.includes(q.title)
    /** Retirée de la file avec son torrent et ses données ; un pack n'est retiré qu'une fois pour tous ses épisodes. */
    const retirerDeLaFile = async (arr, l) => {
      const vus = new Set()
      for (const q of l.filter(nous)) {
        const h = String(q.downloadId ?? '').toLowerCase()
        if (h) hashes.add(h)
        if (h && vus.has(h)) continue
        vus.add(h)
        await arr('DELETE', `queue/${q.id}?removeFromClient=true&blocklist=false`)
      }
    }
    /** Déjà rangé, le torrent peut encore être dans qBittorrent. */
    const restes = async () => {
      for (const h of hashes) if (await qb.torrent(h).catch(() => null)) await qb.supprimer([h])
    }
    if (x.type === 'film') {
      const m = (await radarr('GET', 'movie')).find((f) => f.id === x.titre)
      if (!m) return true
      await retirerDeLaFile(radarr, (await file()).filter((q) => q.movieId === x.titre))
      // Rangé entre-temps : le fichier part aussi (le film n'en avait pas, et personne d'autre ne l'attendait).
      if (m.hasFile && m.movieFile?.id) await radarr('DELETE', `moviefile/${m.movieFile.id}`)
      releases.delete(x.titre)
      await restes()
      if (x.ajoute) {
        await radarr('DELETE', `movie/${x.titre}?deleteFiles=true&addImportExclusion=false`)
        demandes.oublierTitre('films', x.titre, x.compte)
      } else if (x.suivi) await surveiller(x.titre, false)
      films.oublier()
      return true
    }
    // La version n'est plus « en train d'être prise » : regardé de nouveau, l'épisode en reprendra une.
    prisesEpisodes.delete(`${x.titre}:${x.episode}`)
    if (!(await sonarr('GET', 'series')).some((t) => t.id === x.titre)) return true
    await retirerDeLaFile(sonarr, (await series.file()).filter((q) => q.seriesId === x.titre))
    const e = await sonarr('GET', `episode/${x.episode}`).catch(() => null)
    const fichierEp = e?.hasFile && (e.episodeFileId || e.episodeFile?.id)
    if (fichierEp) await sonarr('DELETE', `episodefile/${fichierEp}`)
    await restes()
    if (x.suivi) await series.lecture.suivreEpisodes(x.titre, [x.episode], false)
    if (x.ajoute) {
      // Ajoutée pour regarder : elle part quand plus rien n'y est suivi, rangé ou en route.
      const [eps, enFile] = await Promise.all([sonarr('GET', `episode?seriesId=${x.titre}`), series.file()])
      if (!eps.some((y) => y.hasFile || y.monitored) && !enFile.some((q) => q.seriesId === x.titre)) {
        await series.lecture.retirer(x.titre)
        demandes.oublierTitre('series', x.titre, x.compte)
      }
    }
    series.liste.oublier()
    return true
  }
  const ephemeres = creerEphemeres({ dossier: config.donnees, retirer: retirerEphemere, grace: () => config.graceEphemere ?? 3 * 60_000, demarrage: config.demarrageEphemere ?? 10 * 60_000 })
  // spawnLecture : un faux ffmpeg, pour les tests.
  const lectures = creerLectures({ dossier: config.dossierLecture ?? join(tmpdir(), 'seance-lecture'), outils: () => outilsVideo(config), spawn: (...a) => (config.spawnLecture ?? spawn)(...a), max: config.lecturesMax ?? 3, conversions: config.conversionsMax ?? 1, fin: (id) => ephemeres.finir(id), enPlus: (id) => ephemeres.etat(id) })
  /**
   * Le torrent d'un titre déjà dans la file de qBittorrent : la vidéo arrive dans l'ordre, et la lecture lit ce qui est là.
   * choisir(fichiers placés) : le fichier à lire (la plus grosse vidéo pour un film). prioriser : un épisode, peut-être dans un
   * pack : son fichier passe en tête, les autres restent à télécharger ensuite pour que le pack se termine.
   */
  const patienceSources = () => config.patienceSources ?? 60_000
  const sansSources = () => Object.assign(new Erreur('Personne ne partage cette version.', 504), { sansSources: true })
  /** Combien de versions essayer quand elles n'ont pas de sources, avant de renoncer. */
  const ESSAIS = 3
  /** Une version sans sources quitte la file, va dans la liste noire, et n'est pas remplacée par Radarr ou Sonarr d'eux-mêmes. */
  const abandonner = (arr, q) => arr('DELETE', `queue/${q.id}?removeFromClient=true&blocklist=true&skipRedownload=true`).catch(() => {})

  const nomNu = (t) => String(t).toLowerCase().replace(/\.(mkv|mp4|m4v|avi|ts)$/, '').replace(/[^a-z0-9]+/g, '')
  /**
   * Envoie la version choisie par Radarr ou Sonarr. qBittorrent peut la refuser parce qu'il l'a déjà : un reste d'un essai
   * précédent que plus personne ne suit. Vide et sans sources, ce reste est retiré ; la version est de toute façon écartée.
   */
  async function envoyerVersion(arr, choix, categorie) {
    try {
      await arr('POST', 'release', { guid: choix.guid, indexerId: choix.indexerId }, 60000)
      return true
    } catch {
      const reste = (await qb.torrents(categorie).catch(() => [])).find((t) => nomNu(t.name) === nomNu(choix.title) && !t.progress && !(t.num_seeds || t.num_leechs))
      if (reste) await qb.supprimer([reste.hash]).catch(() => {})
      return false
    }
  }

  async function preparerTorrent(brut, { etape, arrete, noter }, { choisir = fichierFilm, prioriser = false } = {}) {
    const hash = brut.toLowerCase()
    etape('attente')
    let t = null
    let fichiers = []
    const depart = Date.now()
    // Un lien magnet doit d'abord recevoir la liste des fichiers des autres pairs. Personne au bout d'une minute : la version
    // annonçait des sources qu'elle n'a pas (certaines sources gonflent ces nombres), on n'attend pas plus.
    let enOrdre = false
    for (let i = 0; !arrete(); i++) {
      t = await qb.torrent(hash).catch(() => null)
      // Dans l'ordre, début et fin d'abord, dès que qBittorrent a le torrent, avant même sa liste de fichiers : sinon il
      // prend des morceaux au hasard, et le début du fichier peut rester absent longtemps.
      if (t && !enOrdre) enOrdre = await qb.dansLOrdre(hash).then(() => true, () => false)
      fichiers = t ? await qb.fichiers(hash).catch(() => []) : []
      if (t && fichiers.length) break
      if (t && Date.now() - depart > patienceSources() && !(t.num_seeds || t.num_leechs)) throw sansSources()
      if (i >= 300) throw new Erreur('qBittorrent n’a pas encore reçu ce torrent. Réessaie dans un moment.', 504)
      await pause(2000)
    }
    if (arrete()) return null
    if (/^(paused|stopped)/i.test(t.state)) await qb.reprendre(hash)
    await qb.dansLOrdre(hash)
    const { piece_size: taillePiece } = await qb.proprietes(hash)
    // Sa place dans le torrent dit quels morceaux contiennent le fichier.
    const places = placerFichiers(fichiers, taillePiece)
    const choisi = choisir(places)
    if (!choisi) throw new Erreur(prioriser && places.some((f) => VIDEO.test(f.name)) ? 'Cet épisode est introuvable dans ce téléchargement.' : 'Ce téléchargement ne contient pas de vidéo.', 400)
    const chemin = videoAdmise(join(t.save_path, choisi.name))
    if (!chemin) throw new Erreur('Ce téléchargement est hors du dossier des médias : Séance ne peut pas le lire.', 400)
    const autres = places.filter((f) => f.index !== choisi.index)
    if (prioriser && autres.length) {
      // Priorité maximale : en téléchargement dans l'ordre, qBittorrent prend ces morceaux avant tous les autres. Un épisode
      // regardé avant celui-ci dans le même pack repasse en priorité normale.
      if (choisi.priority !== 7) await qb.prioriteFichiers(hash, [choisi.index], 7)
      const avant = autres.filter((f) => f.priority === 7).map((f) => f.index)
      if (avant.length) await qb.prioriteFichiers(hash, avant, 1)
    }
    const total = places.reduce((a, f) => a + f.size, 0)
    const source = sourceTorrent({ qb, hash, chemin, info: { decalage: choisi.decalage, taille: choisi.size, taillePiece }, parFichier: prioriser && choisi.size < 0.9 * total, index: choisi.index, relance: { delai: config.relanceDebut ?? 20_000 } })
    noter({ suivi: source })
    etape('debut')
    // Les premiers morceaux : rien de reçu en deux minutes, la version ne vaut pas mieux qu'un torrent sans sources.
    const debut = Date.now()
    while (!arrete() && !(existsSync(source.chemin) && (await source.prets(0)) > 0)) {
      // Le reste du torrent arrive mais pas le début : qBittorrent est relancé, puis la lecture renonce.
      await source.manque(0)
      if (source.erreur) throw new Erreur(source.erreur, 504)
      if (Date.now() - debut > 2 * patienceSources()) {
        const x = await qb.torrent(hash).catch(() => null)
        if (x && !x.downloaded && !x.dlspeed) throw sansSources()
      }
      await pause(1500)
    }
    return source
  }

  /** Ce que lit un film : son fichier s'il est là, son téléchargement en cours, sinon la version la mieux partagée, prise tout de suite. */
  const preparerFilm = (id, u, nouveau = false) => async ({ id: lecture, etape, arrete, noter }) => {
    let envoye = false
    const cle = `f:${id}`
    try {
      const m = await radarr('GET', `movie/${id}`)
      noter({ titre: m.title })
      // Déjà venu pour une lecture finie il y a un instant (rouverte, reprise après une veille) : il est à celle-ci.
      ephemeres.adopter(lecture, { cle })
      if (m.hasFile) {
        const chemin = videoAdmise(m.movieFile.path)
        const infos = chemin && (await stat(chemin).catch(() => null))
        if (!infos?.isFile()) throw new Erreur('Le fichier est introuvable sur le PC.', 404)
        noter({ version: m.movieFile.sceneName ?? m.movieFile.relativePath ?? '' })
        return sourceFichier(chemin, infos.size)
      }
      if ((await qb.etat()) !== 'ok') throw new Erreur('Connecte qBittorrent dans Séance pour regarder un film pendant qu’il se télécharge.', 409)
      const essayees = new Set()
      /** Pas voulu avant (ni suivi, ni dans la liste) : ce qui est pris pour le regarder sera retiré, sauf « Garder ». */
      const suiviAvant = Boolean(m.monitored) && !nouveau
      // Une version abandonnée peut rester un instant dans la file de Radarr : elle n'est pas reprise.
      const dansLaFile = async () => (await file().catch(() => [])).find((q) => q.movieId === id && q.downloadId && !essayees.has(q.title))
      for (let essai = 1; ; essai++) {
        let q = await dansLaFile()
        if (!q) {
          if (!nouveau && !demandes.gerable(u, 'films', id)) throw new Erreur('Quelqu’un d’autre a demandé ce film : seul l’administrateur peut lancer son téléchargement.', 403)
          const toutes = await releasesDe(id, true)
          let choix = null
          for (let n = 0; n < ESSAIS && !arrete(); n++) {
            choix = choisirVersion(toutes.filter((r) => !essayees.has(r.title)), m.runtime)
            if (!choix) break
            if (!m.monitored) await surveiller(id, true)
            m.monitored = true
            if (await envoyerVersion(radarr, choix, config.categorie ?? 'radarr')) break
            essayees.add(choix.title)
            choix = null
          }
          if (!choix) throw new Erreur(essayees.size ? 'Les versions les mieux partagées n’ont en fait personne pour les envoyer. Réessaie plus tard.' : 'Aucune version acceptée par ton profil n’est assez partagée pour la regarder tout de suite.', 400)
          if (!suiviAvant) ephemeres.noter(lecture, { cle, type: 'film', titre: id, compte: u?.id ?? null, versions: [choix.title], suivi: true, ajoute: nouveau })
          envoye = true
          if (arrete()) return null
          noter({ version: choix.title })
          releases.delete(id)
          films.oublier()
          etape('envoi')
          // Radarr passe le torrent à qBittorrent, puis l'inscrit dans sa file : quelques secondes.
          for (let i = 0; i < 60 && !q && !arrete(); i++) {
            await pause(2000)
            q = await dansLaFile()
          }
          if (!q) throw new Erreur('Radarr n’a pas encore transmis le téléchargement à qBittorrent. Réessaie dans un moment.', 504)
        } else ephemeres.adopter(lecture, { cle, hash: q.downloadId })
        ephemeres.torrent(cle, q.downloadId)
        noter({ version: q.title })
        try {
          return await preparerTorrent(q.downloadId, { etape, arrete, noter })
        } catch (e) {
          if (!e.sansSources || essai >= ESSAIS) throw e
          essayees.add(q.title)
          await abandonner(radarr, q)
          releases.delete(id)
          etape('autre')
        }
      }
    } finally {
      // Un film ajouté pour être regardé, puis rien de pris : il ne reste pas dans la liste.
      if (nouveau && !envoye) await radarr('DELETE', `movie/${id}?deleteFiles=false&addImportExclusion=false`).catch(() => {}).then(() => films.oublier())
    }
  }
  /** hauteur : 720 pour un téléphone. audio : la langue d'interface à préférer (fr, en, es, de). debut : reprendre à cette seconde. */
  const optionsLecture = ({ hauteur, audio, debut }) => ({ hauteur: hauteur === 720 ? 720 : 1080, langue: ['fr', 'en', 'es', 'de'].includes(audio) ? audio : '', debut: Math.max(0, Math.floor(Number(debut) || 0)) })

  // Les épisodes : la même lecture, par Sonarr. Un épisode d'un pack de saison se lit dans le pack, son fichier en tête.
  const N2 = (n) => String(n).padStart(2, '0')
  /** Les épisodes dont une version vient d'être prise (ou est en train de l'être) : l'enchaînement et la lecture ne la reprennent pas. */
  const prisesEpisodes = new Map()

  /**
   * Prend pour l'épisode e la version la mieux partagée, par Sonarr, pour qu'il arrive dans la bibliothèque comme les autres.
   * Les packs de la saison ne sont cherchés que si aucun épisode seul n'est assez partagé et que la saison est entièrement
   * diffusée. Seul cet épisode devient suivi. Rend la version prise, ou null.
   */
  function prendreEpisode(serieId, e, eps, s, arrete = () => false, exclues = new Set()) {
    const cle = `${serieId}:${e.id}`
    if (exclues.size) prisesEpisodes.delete(cle)
    const deja = prisesEpisodes.get(cle)
    if (deja) return deja
    const permises = (l) => l.filter((r) => !exclues.has(r.title))
    const oublier = () => prisesEpisodes.get(cle) === promesse && prisesEpisodes.delete(cle)
    const promesse = (async () => {
      const saison = e.seasonNumber
      const deLaSaison = eps.filter((x) => x.seasonNumber === saison)
      const regle = { saison, episode: e.episodeNumber, duree: s.runtime || 0, episodes: deLaSaison.length }
      const seuls = await series.lecture.releasesDe(serieId, saison, true, e.id)
      const diffusee = deLaSaison.every((x) => x.hasFile || (x.airDateUtc && Date.parse(x.airDateUtc) <= Date.now()))
      let packs = null
      let suivi = false
      // Une version que qBittorrent refuse (il l'a déjà, d'un essai précédent) : la suivante.
      for (let n = 0; n < ESSAIS && !arrete(); n++) {
        let choix = choisirEpisode(permises(seuls), regle)
        if (chercherPack(choix) && diffusee && !arrete()) {
          packs ??= await series.lecture.releasesDe(serieId, saison, true).catch(() => [])
          choix = choisirEpisode(permises([...seuls, ...packs]), regle)
        }
        if (!choix || arrete()) return null
        if (!suivi) await series.lecture.suivreEpisodes(serieId, [e.id])
        suivi = true
        if (await envoyerVersion(sonarr, choix, config.categorieSeries ?? 'sonarr')) {
          series.lecture.oublier(serieId, saison, e.id)
          return choix
        }
        exclues.add(choix.title)
      }
      return null
    })()
    prisesEpisodes.set(cle, promesse)
    // Gardée deux minutes : le temps que Sonarr inscrive le téléchargement dans sa file.
    promesse.then((choix) => (choix ? setTimeout(oublier, 120_000).unref() : oublier()), oublier)
    return promesse
  }
  const dansLaFileSeries = async (serieId, episode, exclues = new Set()) => (await series.file().catch(() => [])).find((q) => q.seriesId === serieId && q.episodeId === episode && q.downloadId && !exclues.has(q.title))

  /**
   * Ce que lit un épisode : son fichier s'il est là, son téléchargement en cours (seul ou dans un pack), sinon la version la
   * mieux partagée, prise tout de suite. cible : { id } ou { saison, numero }. nouveau : la série vient d'être ajoutée pour ça ;
   * rien de pris, elle est retirée.
   */
  const preparerEpisode = (serieId, cible, nouveau = false, u = null) => async ({ id: lecture, etape, arrete, noter }) => {
    let aGarder = false
    try {
      const [s, eps] = await Promise.all([sonarr('GET', `series/${serieId}`), nouveau ? series.lecture.serieChargee(serieId) : series.lecture.episodesDe(serieId)])
      const e = eps.find((x) => (cible.id ? x.id === cible.id : x.seasonNumber === cible.saison && x.episodeNumber === cible.numero))
      if (!e) throw new Erreur('Épisode introuvable.', 404)
      const cle = `e:${serieId}:${e.id}`
      // L'épisode suivant préparé pendant le précédent, ou une lecture rouverte : ce qu'elle avait pris est à celle-ci.
      ephemeres.adopter(lecture, { cle })
      noter({ titre: `${s.title} S${N2(e.seasonNumber)}E${N2(e.episodeNumber)}` })
      const n = episodeSuivant(eps, e)
      noter({ suivant: n && { serie: serieId, id: n.id, saison: n.seasonNumber, numero: n.episodeNumber, titre: n.title ?? '', serieTitre: s.title, pret: Boolean(n.hasFile) } })
      if (e.hasFile) {
        const chemin = videoAdmise(await series.fichier(serieId, e.id))
        const infos = chemin && (await stat(chemin).catch(() => null))
        if (!infos?.isFile()) throw new Erreur('Le fichier est introuvable sur le PC.', 404)
        aGarder = true
        noter({ version: basename(chemin) })
        return sourceFichier(chemin, infos.size)
      }
      if ((await qb.etat()) !== 'ok') throw new Erreur('Connecte qBittorrent dans Séance pour regarder un épisode pendant qu’il se télécharge.', 409)
      const essayees = new Set()
      for (let essai = 1; ; essai++) {
        // Déjà en route, seul ou dans un pack : Sonarr inscrit chaque épisode d'un pack dans sa file, avec le même torrent.
        let q = await dansLaFileSeries(serieId, e.id, essayees)
        if (!q) {
          const choix = await prendreEpisode(serieId, e, eps, s, arrete, essayees)
          // Prise (même si le lecteur vient de se fermer) : la série reste le temps de la lecture. Pas voulu avant : retiré à la fin.
          if (choix) aGarder = true
          if (choix && (nouveau || !e.monitored)) ephemeres.noter(lecture, { cle, type: 'episode', titre: serieId, episode: e.id, compte: u?.id ?? null, versions: [choix.title], suivi: !e.monitored, ajoute: nouveau })
          if (arrete()) return null
          if (!choix) throw new Erreur(essayees.size ? 'Les versions les mieux partagées n’ont en fait personne pour les envoyer. Réessaie plus tard.' : 'Aucune version acceptée par ton profil n’est assez partagée pour regarder cet épisode tout de suite.', 400)
          noter({ version: choix.title })
          etape('envoiSonarr')
          for (let i = 0; i < 60 && !q && !arrete(); i++) {
            await pause(2000)
            q = await dansLaFileSeries(serieId, e.id, essayees)
          }
          if (!q) throw new Erreur('Sonarr n’a pas encore transmis le téléchargement à qBittorrent. Réessaie dans un moment.', 504)
        } else ephemeres.adopter(lecture, { cle, hash: q.downloadId })
        ephemeres.torrent(cle, q.downloadId)
        aGarder = true
        noter({ version: q.title })
        try {
          return await preparerTorrent(q.downloadId, { etape, arrete, noter }, { choisir: (fichiers) => fichierEpisode(fichiers, e.seasonNumber, e.episodeNumber), prioriser: true })
        } catch (err) {
          if (!err.sansSources || essai >= ESSAIS) throw err
          essayees.add(q.title)
          await abandonner(sonarr, q)
          etape('autre')
        }
      }
    } finally {
      // Ajoutée pour cet épisode, puis rien de pris : elle ne reste pas dans la liste.
      if (nouveau && !aGarder) await series.lecture.retirer(serieId)
    }
  }

  const flux = creerFlux({ config, radarr, sonarr, prowlarr, films, series: series.liste })
  const listesLetterboxd = creerListes({ dossier: config.donnees, radarr, films, planifier, dispoDe, controleFilm, ...config.letterboxd })
  const routes = {
    'GET etat': etat,
    ...(livraisons && { 'GET livraisons': async (_, __, params) => livraisons(params) }),

    'GET recherche': async (_, __, params) => {
      const q = (params.get('q') ?? '').trim()
      if (!q) return []
      const connus = new Map((await films()).map((m) => [m.tmdbId, m.id]))
      const r = await radarr('GET', `movie/lookup?term=${encodeURIComponent(q)}`, undefined, 30000)
      return r.slice(0, 30).map((m) => filmTrouve(m, connus.get(m.tmdbId)))
    },
    /** Un titre seul, pour une fiche ouverte par son adresse. */
    'GET films/lookup/:id': async ([id]) => filmTrouve(await radarr('GET', `movie/lookup/tmdb?tmdbId=${id}`, undefined, 30000)),
    'GET profils': async () => (await radarr('GET', 'qualityprofile')).filter((p) => !p.name.includes(JUMEAU)).map((p) => ({ id: p.id, nom: p.name })),
    /** recherche: false ajoute le film sans lancer la recherche. taille: 'leger' prend la plus petite. langue: vo, vf ou tous. */
    'POST films': async (_, { tmdbId, profil, recherche, taille, langue }) => {
      const r = await ajouter({ tmdbId, profil, langue, recherche: recherche !== false && taille !== 'leger' })
      if (recherche !== false && taille === 'leger') void chercher(r.id, true).catch(() => {})
      return { id: r.id }
    },
    /** Choisir une version d'un film pas encore ajouté : il n'est ajouté qu'à ce moment, et retiré si Radarr refuse. */
    'POST versions/choisir': async (_, { tmdbId, profil, langue, guid }) => {
      if (typeof guid !== 'string' || !guid) throw new Erreur('Version inconnue.', 400)
      const { id, nouveau } = await ajouter({ tmdbId, profil, langue, recherche: false })
      try {
        await prendre(id, guid)
      } catch (e) {
        if (nouveau) await radarr('DELETE', `movie/${id}?deleteFiles=false&addImportExclusion=false`).catch(() => {})
        films.oublier()
        throw e
      }
      return { id }
    },
    'GET films/:id/versions': async ([id]) => {
      const [liste, m] = await Promise.all([releasesDe(id), radarr('GET', `movie/${id}`).catch(() => null)])
      let actuelle = m?.movieFile?.sceneName
      // Radarr oublie la version d'un fichier renommé (titres.js) ; son historique, non.
      if (m?.hasFile && !actuelle) {
        const h = await radarr('GET', `history/movie?movieId=${id}&eventType=downloadFolderImported`).catch(() => [])
        actuelle = [h].flat().sort((a, b) => Date.parse(b.date) - Date.parse(a.date))[0]?.sourceTitle
      }
      return versions(liste, (r) => ({ actuelle: memeVersion(r.title, actuelle) }))
    },
    /** Une source à la fois : l'interface affiche chaque réponse dès qu'elle arrive. */
    'GET versions/apercu': async (_, __, params) => {
      const titres = params.getAll('titre').map((t) => t.trim()).filter(Boolean).slice(0, 2)
      const annee = Number(params.get('annee')) || 0
      const source = Number(params.get('source'))
      if (!titres.length || !Number.isInteger(source)) throw new Erreur('Recherche invalide.', 400)
      const vus = new Set()
      const trouves = []
      for (const r of await Promise.all(titres.map((t) => prowlarr('GET', `search?query=${encodeURIComponent(annee ? `${t} ${annee}` : t)}&type=movie&categories=2000&indexerIds=${source}&limit=100`, undefined, 60000))))
        for (const x of r) if (x.guid && !vus.has(x.guid) && correspond(x.title, titres, annee)) vus.add(x.guid) && trouves.push(x)
      trouves.forEach(garder)
      return apercu(trouves)
    },
    /** indexerId vient de la liste de Radarr ; sans lui, la version vient d'une source et Radarr la retrouve, ou la reçoit. */
    'POST films/:id/versions': async ([id], { guid, indexerId }) => {
      if (typeof guid !== 'string' || !guid) throw new Erreur('Version inconnue.', 400)
      if (indexerId !== undefined && !Number.isInteger(indexerId)) throw new Erreur('Version inconnue.', 400)
      const avant = await radarr('GET', `movie/${id}`)
      await prendre(id, guid, indexerId)
      if (avant.hasFile) {
        remplacements.noter({ type: 'film', id })
        // Plus surveillé : Radarr ne reprendra pas de lui-même la version que tu viens d'écarter.
        await surveiller(id, false)
      }
    },
    'POST films/:id/chercher': async ([id], { taille }) => void (await chercher(id, taille === 'leger')),
    /** Regarder un film de la liste : tout de suite s'il est là, sinon pendant qu'il arrive. */
    'POST films/:id/regarder': async ([id], corps, __, u) => ({ lecture: await lectures.ouvrir(cleLecture(u), preparerFilm(id, u), optionsLecture(corps)) }),
    /** Regarder un film pas encore ajouté : il est ajouté, la version la mieux partagée est prise ; il repart à la fin, sauf « Garder ». */
    'POST versions/regarder': async (_, { tmdbId, profil, langue, ...corps }, __, u) => {
      if (!(await lectures.disponible())) throw new Erreur('ffmpeg est introuvable : impossible de préparer la vidéo.', 400)
      const { id, nouveau } = await ajouter({ tmdbId, profil, langue, recherche: false })
      return { id, lecture: await lectures.ouvrir(cleLecture(u), preparerFilm(id, u, nouveau), optionsLecture(corps)) }
    },
    /** Regarder un épisode d'une série de la liste : tout de suite s'il est là, sinon pendant qu'il arrive. */
    'POST series/:id/episodes/:e/regarder': async ([id, e], corps, __, u) => ({ lecture: await lectures.ouvrir(cleLecture(u), preparerEpisode(id, { id: e }, false, u), optionsLecture(corps)) }),
    /** L'épisode suivant se prépare pendant qu'on regarde celui-ci : sa version est prise s'il n'est ni là ni en route. */
    'POST series/:id/episodes/:e/precharger': async ([id, ep], _, __, u) => {
      const eps = await series.lecture.episodesDe(id)
      const e = eps.find((x) => x.id === ep)
      if (!e) throw new Erreur('Épisode introuvable.', 404)
      if (e.hasFile) return { etat: 'pret' }
      if (await dansLaFileSeries(id, e.id)) return { etat: 'route' }
      const choix = await prendreEpisode(id, e, eps, await sonarr('GET', `series/${id}`))
      // Pas voulu avant : préparé pour la lecture en cours, il part avec elle s'il n'est pas regardé.
      if (choix && !e.monitored) ephemeres.noter(lectures.deCompte(cleLecture(u)), { cle: `e:${id}:${e.id}`, type: 'episode', titre: id, episode: e.id, compte: u?.id ?? null, versions: [choix.title], suivi: true, precharge: true })
      return { etat: choix ? 'envoye' : 'introuvable' }
    },
    /** Regarder un épisode d'une série pas encore ajoutée : elle est ajoutée, cet épisode seul suivi, comme « Télécharger un épisode ». */
    'POST versions/regarder-serie': async (_, { tvdbId, profil, langue, episodes, ...corps }, __, u) => {
      const v = Array.isArray(episodes) ? episodes[0] : null
      if (!Number.isInteger(v?.saison) || !Number.isInteger(v?.numero)) throw new Erreur('Choisis au moins un épisode.', 400)
      if (!(await lectures.disponible())) throw new Erreur('ffmpeg est introuvable : impossible de préparer la vidéo.', 400)
      const { id, nouveau } = await series.lecture.ajouter({ tvdbId, profil, langue, recherche: false, aLaPiece: true })
      try {
        return { id, lecture: await lectures.ouvrir(cleLecture(u), preparerEpisode(id, { saison: v.saison, numero: v.numero }, nouveau, u), optionsLecture(corps)) }
      } catch (e) {
        if (nouveau) await series.lecture.retirer(id)
        throw e
      }
    },
    'GET lecture/:session': ([s], _, params, u) => lectures.etat(s, cleLecture(u), Math.max(0, Number(params.get('position')) || 0)),
    'DELETE lecture/:session': ([s], _, __, u) => lectures.fermer(s, cleLecture(u)),
    /** « Garder » : ce que cette lecture a fait venir reste dans la bibliothèque après sa fin. */
    'POST lecture/:session/garder': ([s], _, __, u) => {
      if (!lectures.sienne(s, cleLecture(u))) throw new Erreur('Cette lecture est terminée.', 404)
      ephemeres.garder(s)
      films.oublier()
      series.liste.oublier()
    },

    'GET decouverte': async () => {
      const connus = new Set((await films()).map((m) => m.tmdbId))
      const l = (await listes()).filter((m) => !m.isExisting && !m.isExcluded && !connus.has(m.tmdbId))
      const rang = (m) => (m.isTrending ? 0 : m.isPopular ? 1 : 2)
      for (const m of [...l].sort((a, b) => rang(a) - rang(b))) if (m.status === 'released') planifier(`f:${m.tmdbId}`, controleFilm(m))
      return l.map((m) => suggestion(m, dispoDe(`f:${m.tmdbId}`)))
    },

    /** Numéro TMDB pour un film, TheTVDB pour une série : la fiche peut être celle d'un titre pas encore ajouté. */
    'GET avis/films/:id': ([id]) => avis.fiche('film', id),
    'GET avis/series/:id': ([id]) => avis.fiche('serie', id),
    'GET details/films/:id': ([id], _, params) => details('film', id, params.get('langue')),
    'GET details/series/:id': ([id]) => details('serie', id),
    'GET details/series/:id/saisons/:n': ([id, n]) => details.saison(id, n),
    /** Les cartes de Découvrir. titres : « f » + numéro TMDB ou « s » + numéro TheTVDB, les plus en vue d'abord. */
    'POST avis/notes': async (_, { titres }) => avis.notes(Array.isArray(titres) ? titres.slice(0, 5000) : []),

    'GET reglages/langues': async () => langues(),
    'PUT reglages/langues': async (_, corps) => ecrireLangues(config.outils, corps),
    'GET reglages/noms': async () => {
      const [n, ui] = await Promise.all([radarr('GET', 'config/naming'), radarr('GET', 'config/ui')])
      return { renommer: n.renameMovies && [nomDeFilm(false), nomDeFilm(true)].includes(n.standardMovieFormat), francais: ui.movieInfoLanguage === FRANCAIS }
    },
    'PUT reglages/noms': async (_, { renommer, francais }) => {
      const [n, ui] = await Promise.all([radarr('GET', 'config/naming'), radarr('GET', 'config/ui')])
      const nom = nomDeFilm(francais === true)
      await radarr('PUT', 'config/naming', { ...n, renameMovies: true, standardMovieFormat: renommer === true ? nom : nom + AVEC_QUALITE, movieFolderFormat: nom })
      const langueChangee = (ui.movieInfoLanguage === FRANCAIS) !== (francais === true)
      if (langueChangee) await radarr('PUT', 'config/ui', { ...ui, movieInfoLanguage: francais === true ? FRANCAIS : ANGLAIS })
      void toutRenommer(langueChangee, langueChangee || n.movieFolderFormat !== nom).catch(() => {})
    },
    'DELETE films/:id': async ([id], __, params) => {
      await radarr('DELETE', `movie/${id}?deleteFiles=${params.get('fichiers') === 'oui'}&addImportExclusion=false`)
      films.oublier()
    },
    'POST films/:id/ouvrir': async ([id]) => {
      const m = await filmDe(id)
      ouvrirDossier('explorer.exe', [`/select,"${m.movieFile.path}"`], { windowsVerbatimArguments: true })
    },
    'POST telechargements/:hash/pause': ([h]) => qb.pause(h).then(() => null),
    'POST telechargements/:hash/reprendre': ([h]) => qb.reprendre(h).then(() => null),
    /** Annuler arrête aussi la recherche du film : sinon Radarr repartirait aussitôt en chercher un autre. */
    'DELETE telechargements/:id': async ([id], __, params) => {
      await radarr('DELETE', `queue/${id}?removeFromClient=true&blocklist=false`)
      const film = Number(params.get('film'))
      if (Number.isInteger(film) && film > 0) await surveiller(film, false)
    },
    'POST vitesse': async (_, { limite }) => {
      const n = Number(limite)
      if (!Number.isInteger(n) || n < 0) throw new Erreur('Limite de vitesse invalide.', 400)
      await qb.limiter(n)
    },
    'POST qbittorrent/connexion': async (_, { utilisateur, motDePasse }) => {
      if (!utilisateur || !motDePasse) throw new Erreur('Saisis l’identifiant et le mot de passe.', 400)
      await qb.connecter({ utilisateur: String(utilisateur), motDePasse: String(motDePasse) })
      etatQb.oublier()
    },
    'POST qbittorrent/demarrer': async () => {
      if (config.docker) throw new Erreur('En Docker : docker compose restart qbittorrent.', 400)
      if (!existsSync(config.qbittorrentExe)) throw new Erreur('qBittorrent est introuvable sur ce PC.', 400)
      if (systeme) await systeme.demarrer('qbittorrent')
      else lancer(config.qbittorrentExe, [])
      etatQb.oublier()
    },
    /** Seuls les torrents affichés à l'utilisateur sont supprimés, et seulement s'ils sont toujours éligibles. */
    'POST menage': async (_, { hashes }) => {
      const torrents = await torrentsConnus()
      if (!torrents) throw new Erreur('Connecte qBittorrent pour faire le ménage.', 409)
      importes.oublier()
      series.importes.oublier()
      const permis = new Set(menage(torrents, [...(await file()), ...(await fileSeries())], await tousImportes()).map((t) => t.hash))
      const choisis = (Array.isArray(hashes) ? hashes : []).filter((h) => permis.has(h))
      if (choisis.length) await qb.supprimer(choisis)
      return { nombre: choisis.length }
    },

    /** Un titre demandé par un compte limité à son appareil : finalement, il reste sur le serveur. */
    'POST films/:id/garder': ([id]) => demandes.garder('films', id),
    'POST series/:id/garder': ([id]) => demandes.garder('series', id),
    'PUT menage': async (_, { auto }) => {
      if (typeof auto !== 'boolean') throw new Erreur('Réglage invalide.', 400)
      menageAuto.regler(auto)
    },

    'GET sources': async () => {
      const [l, statuts] = await Promise.all([prowlarr('GET', 'indexer'), prowlarr('GET', 'indexerstatus').catch(() => [])])
      const enPanne = new Map(statuts.map((s) => [s.indexerId, s.disabledTill]))
      return l.map((i) => ({ ...source(i), enPanneJusqua: enPanne.get(i.id) ?? null })).sort((a, b) => a.nom.localeCompare(b.nom))
    },
    /** Le catalogue de Prowlarr, avec de quoi filtrer comme lui. Sans l'Usenet : qBittorrent ne lit que les torrents. */
    'GET sources/catalogue': async () => {
      const [modeles, ajoutees] = await Promise.all([catalogue(), sources().catch(() => [])])
      // Plusieurs modèles « génériques » partagent leur definitionName : seul le nom les distingue alors.
      const partages = new Map()
      for (const s of modeles) partages.set(s.definitionName, (partages.get(s.definitionName) ?? 0) + 1)
      const ajoutee = (s) => ajoutees.some((a) => a.name === s.name || (s.definitionName && partages.get(s.definitionName) === 1 && a.definitionName === s.definitionName))
      // Comme Prowlarr : les catégories propres à un site (100000 et plus) ne servent pas à filtrer.
      const aPlat = (c) => [c, ...(c.subCategories ?? []).flatMap(aPlat)]
      const noms = new Map()
      const liste = []
      const usenet = []
      modeles.forEach((s, n) => {
        if (s.protocol === 'usenet') return usenet.push(s.name)
        const categories = (s.capabilities?.categories ?? []).filter((c) => c.id < 100000).flatMap(aPlat)
        for (const c of categories) noms.set(c.id, c.name)
        liste.push({ n, nom: s.name, acces: s.privacy, langue: s.language, description: s.description ?? '', categories: [...new Set(categories.map((c) => c.id))], ajoutee: ajoutee(s) })
      })
      return { sources: liste, categories: [...noms], usenet }
    },
    'GET sources/catalogue/:n': async ([n]) => {
      const s = await modeleDe(n)
      return { n, nom: s.name, acces: s.privacy, description: s.description ?? '', champs: champs(s) }
    },
    'POST sources': async (_, { n, valeurs }) => {
      const s = await modeleDe(Number(n))
      await prowlarr('POST', 'indexer', await remplir(s, valeurs), 110000)
      // Prowlarr la teste avant de l'accepter.
      essais.noter(s.name, true)
      sources.oublier()
    },
    /** Quelles sources du catalogue fonctionnent. Seules les publiques se testent : les autres demandent un compte. */
    'GET essais-sources': () => essais.etat(),
    'POST essais-sources': async (_, { n }) => {
      const voulues = new Set(Array.isArray(n) ? n : [])
      const deja = new Set((await sources().catch(() => [])).map((s) => s.name))
      essais.lancer((await catalogue()).filter((s, i) => voulues.has(i) && s.protocol !== 'usenet' && s.privacy === 'public' && !deja.has(s.name)))
      return essais.etat()
    },
    'DELETE essais-sources': () => (essais.arreter(), essais.etat()),
    'POST sources/:id/tester': async ([id]) => void (await prowlarr('POST', 'indexer/test', await prowlarr('GET', `indexer/${id}`), 110000)),
    'PUT sources/:id': async ([id], { active }) => {
      await prowlarr('PUT', `indexer/${id}`, { ...(await prowlarr('GET', `indexer/${id}`)), enable: active === true }, 110000)
      sources.oublier()
    },
    'DELETE sources/:id': async ([id]) => {
      await prowlarr('DELETE', `indexer/${id}`)
      sources.oublier()
    },
    ...flux.routes,
    ...listesLetterboxd.routes,
    ...series.routes,
    ...creerSousTitres({ config, filmDe, admise: videoAdmise, enCours: async (id) => { const e = (await lireSousTitres())[id]; return e?.etat === 'debut' && Date.now() - Date.parse(e.date) < 1800_000 }, oublier: () => films.oublier() }).routes,
    ...creerDossiers({ config, radarr, sonarr, oublier: () => (films.oublier(), series.liste.oublier()) }).routes,
    ...systeme?.routes,
    ...acces?.routes,
    ...vpn?.routes
  }

  /** :hash → empreinte de torrent, :nom → nom de service, sinon un nombre. */
  const MOTIFS = { hash: '([0-9a-fA-F]{40,64})', nom: '([a-z]+)', session: '([0-9a-f]{32})' }
  const table = Object.entries(routes).map(([cle, action]) => {
    const [methode, chemin] = cle.split(' ')
    const noms = [...chemin.matchAll(/:(\w+)/g)].map((m) => m[1])
    const motif = chemin.replace(/:(\w+)/g, (_, nom) => MOTIFS[nom] ?? '(\\d+)')
    return { methode, motif: new RegExp(`^${motif}$`), action, convertir: (valeurs) => valeurs.map((v, i) => (MOTIFS[noms[i]] ? v : Number(v))) }
  })

  /** La vidéo d'un film ou d'un épisode, pour la télécharger depuis un autre appareil. Jamais un chemin venu du navigateur. */
  async function fichier(type, id, episode) {
    const brut = type === 'films' ? (await filmDe(id)).movieFile.path : await series.fichier(id, episode)
    const chemin = videoAdmise(brut)
    if (!chemin) throw new Erreur('Ce fichier n’est pas une vidéo du dossier des médias.', 400)
    return chemin
  }

  return {
    journal,
    films,
    series: series.liste,
    fichier,
    remplacements,
    titres,
    decouverte: { surveiller: flux.surveiller, liste: listesLetterboxd },
    menage: menageAuto,
    demandes,
    vpn,
    lectures,
    ephemeres,
    /** utilisateur : qui le demande, null s'il n'y a pas de comptes (démonstration, tests). */
    async traiter(methode, chemin, corps, params, utilisateur = null) {
      for (const r of table) {
        const m = r.methode === methode && r.motif.exec(chemin)
        if (!m) continue
        await verifierDroit(utilisateur, methode, chemin, params, { gerable: demandes.gerable, titreDe })
        const noter = await demandes.preparer(utilisateur, methode, chemin, corps)
        const reponse = (await r.action(r.convertir(m.slice(1)), corps ?? {}, params, utilisateur)) ?? null
        noter?.(reponse)
        return reponse
      }
      throw new Erreur('Adresse inconnue.', 404)
    }
  }
}
