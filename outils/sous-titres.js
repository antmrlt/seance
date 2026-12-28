// Appelé par Radarr (films) et Sonarr (épisodes) après chaque import : cherche les sous-titres,
// les synchronise et les intègre au fichier. Le travail se fait en arrière-plan (un fichier à la fois).
// Les langues à ajouter et les pistes à garder se règlent dans Séance (langues.json).
// Relancer à la main : node sous-titres.js "C:\Media\films\Film (2020)\Film.mkv"
// La fenêtre « Sous-titres » de Séance s'en sert aussi : --pistes, --chercher et --appliquer (plus bas).
const { spawn, spawnSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

const CLI = path.join(__dirname, 'srtmerger', 'cli', 'index.js')
// En Docker, Séance indique où écrire le journal et comment joindre Radarr et Sonarr.
const DOSSIER = process.env.SEANCE_OUTILS || __dirname
const JOURNAL = path.join(DOSSIER, 'sous-titres.log')
const SUIVI = path.join(DOSSIER, 'sous-titres.jsonl') // lu par Séance
const VERROU = path.join(DOSSIER, 'sous-titres.lock')
const LANGUES = path.join(DOSSIER, 'langues.json')
// srtmerger lirait sinon les réglages de son application de bureau, et retirerait des pistes sans le dire.
const ISOLE = path.join(DOSSIER, 'srtmerger-donnees')
/** La langue originale selon Radarr et Sonarr → code des pistes. */
const ORIGINALES = {
  English: 'eng', French: 'fre', Spanish: 'spa', 'Spanish (Latino)': 'spa', German: 'ger', Italian: 'ita', Portuguese: 'por', 'Portuguese (Brazil)': 'por',
  Dutch: 'dut', Flemish: 'dut', Arabic: 'ara', Japanese: 'jpn', Korean: 'kor', Chinese: 'chi', Russian: 'rus', Hindi: 'hin', Swedish: 'swe', Danish: 'dan',
  Norwegian: 'nor', Finnish: 'fin', Icelandic: 'ice', Polish: 'pol', Turkish: 'tur', Thai: 'tha', Hebrew: 'heb', Greek: 'gre', Czech: 'cze',
  Hungarian: 'hun', Romanian: 'rum', Ukrainian: 'ukr', Persian: 'per', Vietnamese: 'vie', Indonesian: 'ind', Tamil: 'tam', Telugu: 'tel'
}
/** Qui relit le fichier une fois les sous-titres ajoutés, et comment. */
const LOGICIELS = {
  radarr: { fiche: 'movie', url: `${process.env.SEANCE_RADARR || 'http://127.0.0.1:7878'}/api/v3`, dossier: 'Radarr', config: process.env.SEANCE_CONFIG_RADARR, commande: (id) => ({ name: 'RefreshMovie', movieIds: [id] }), cle: 'filmId' },
  sonarr: { fiche: 'series', url: `${process.env.SEANCE_SONARR || 'http://127.0.0.1:8989'}/api/v3`, dossier: 'Sonarr', config: process.env.SEANCE_CONFIG_SONARR, commande: (id) => ({ name: 'RescanSeries', seriesId: id }), cle: 'serieId' }
}

const log = (m) => fs.appendFileSync(JOURNAL, `${new Date().toLocaleString('sv')}  ${m}\n`)
const suivre = (app, id, fichier, etat, plus = {}) => fs.appendFileSync(SUIVI, `${JSON.stringify({ date: new Date().toISOString(), [app.cle]: id, fichier, etat, ...plus })}\n`)
const pause = (ms) => new Promise((r) => setTimeout(r, ms))

const vivant = (pid) => {
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    return e.code === 'EPERM'
  }
}

/** Un seul film à la fois ; un verrou laissé par un processus mort est repris. */
async function verrouiller() {
  for (;;) {
    try {
      fs.writeFileSync(VERROU, String(process.pid), { flag: 'wx' })
      return
    } catch (e) {
      if (e.code !== 'EEXIST') throw e
      let pid = 0
      try {
        pid = Number(fs.readFileSync(VERROU, 'utf8'))
      } catch {}
      if (pid && !vivant(pid)) fs.rmSync(VERROU, { force: true })
      else await pause(3000)
    }
  }
}

async function appeler(app, chemin, corps) {
  const config = fs.readFileSync(app.config || path.join(process.env.ProgramData ?? 'C:\\ProgramData', app.dossier, 'config.xml'), 'utf8')
  const cle = /<ApiKey>([^<]+)</.exec(config)?.[1]
  const demander = () =>
    fetch(`${app.url}/${chemin}`, {
      method: corps ? 'POST' : 'GET',
      headers: { 'X-Api-Key': cle, 'Content-Type': 'application/json' },
      body: corps && JSON.stringify(corps),
      signal: AbortSignal.timeout(20000)
    })
  // Un long traitement laisse à Radarr le temps de fermer la connexion gardée ouverte : la première demande échoue
  // alors, la suivante en ouvre une neuve.
  const r = await demander().catch(() => pause(500).then(demander))
  if (!r.ok) throw new Error(`${app.dossier} a répondu ${r.status}`)
  return r
}

/** Radarr ou Sonarr relit le dossier : le fichier a changé de taille, et parfois d'extension. */
const actualiser = (app, id) =>
  // Le film a déjà ses sous-titres : Radarr absent n'en fait pas un échec, il relira le dossier plus tard.
  appeler(app, 'command', app.commande(id)).catch((e) => log(`${app.dossier} n'a pas été prévenu : ${e.message}`))

/** Les options de langues pour srtmerger, d'après les réglages de Séance. */
async function options(app, id) {
  let r = {}
  try {
    r = JSON.parse(fs.readFileSync(LANGUES, 'utf8'))
  } catch {}
  const sousTitres = r.sousTitres?.length ? r.sousTitres : ['fre']
  const args = ['--langs', sousTitres.join(',')]
  if (r.audio?.length) {
    let originale = ''
    if (r.originale !== false) {
      const fiche = id ? await appeler(app, `${app.fiche}/${id}`).then((x) => x.json()).catch(() => null) : null
      originale = ORIGINALES[fiche?.originalLanguage?.name] ?? null
    }
    // Langue originale inconnue : on garde tout l'audio plutôt que de risquer de la retirer.
    if (originale === null) log('  Langue originale inconnue : toutes les pistes audio sont gardées.')
    else args.push('--keep-audio', [...new Set([...r.audio, originale])].filter(Boolean).join(','))
  }
  if (r.retirer) args.push('--keep-subs', sousTitres.join(','))
  return args
}

/** Le nom qui aide à trouver les sous-titres : titre d'origine et qualité, que « La Mule (2018).mkv » ne dit pas. */
async function nomDeRecherche(app, id) {
  if (!id || app !== LOGICIELS.radarr) return null
  const m = await appeler(app, `movie/${id}`).then((x) => x.json()).catch(() => null)
  // Les sites cherchent en lettres latines : un titre d'origine en japonais ne donnerait rien.
  if (!m?.originalTitle || !m.year || /[^\u0000-\u024f\u2010-\u2026]/.test(m.originalTitle)) return null
  return `${m.originalTitle} (${m.year}) ${m.movieFile?.quality?.quality?.name ?? ''}`.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim()
}

/** Un second nom pour le même fichier (lien, sans copie), dans un dossier caché à côté. null si le disque ne sait pas faire. */
function preter(film, nom) {
  if (!nom || nom === path.parse(film).name) return null
  const dossier = path.join(path.dirname(film), `.seance-${process.pid}`)
  try {
    fs.mkdirSync(dossier)
    const lien = path.join(dossier, nom + path.extname(film))
    fs.linkSync(film, lien)
    return { dossier, lien }
  } catch {
    fs.rmSync(dossier, { recursive: true, force: true })
    return null
  }
}

/** Met le résultat à la place du film, sous le nom du film. */
async function rendre(film, resultat) {
  if (!fs.existsSync(film)) throw new Error('le film a changé de place pendant le traitement')
  const final = path.join(path.dirname(film), path.parse(film).name + path.extname(resultat))
  if (final !== film && fs.existsSync(final)) throw new Error(`le fichier existe déjà : ${final}`)
  for (let i = 0; ; i++) {
    try {
      fs.renameSync(resultat, final)
      break
    } catch (e) {
      // Un film en cours de lecture est verrouillé sous Windows.
      if (i >= 10 || !['EBUSY', 'EPERM', 'EACCES'].includes(e.code)) throw e
      await pause(1000)
    }
  }
  if (final !== film) fs.rmSync(film, { force: true })
  return final
}

async function traiter(film, movieId, app = LOGICIELS.radarr) {
  await verrouiller()
  let pret = null
  try {
    log(`Début : ${film}`)
    suivre(app, movieId, film, 'debut')
    pret = preter(film, await nomDeRecherche(app, movieId))
    const r = spawnSync(process.execPath, [CLI, pret?.lien ?? film, ...(await options(app, movieId)), '--replace', '--json'], { encoding: 'utf8', windowsHide: true, env: { ...process.env, APPDATA: ISOLE, XDG_CONFIG_HOME: ISOLE } })
    let res
    try {
      res = JSON.parse(r.stdout)
    } catch {
      suivre(app, movieId, film, 'error')
      return log(`Échec (code ${r.status}) : ${(r.stderr || String(r.error)).trim().split('\n')[0]}`)
    }
    if (pret && res.status === 'merged') res.output = await rendre(film, res.output)
    else if (pret) delete res.output
    for (const a of res.added) log(`  ${a.language} : ${a.source}, ${Math.round((a.sync ?? 0) * 100)} % sur la voix, décalage ${a.offset} s`)
    if (res.missing.length) log(`  Rien d'assez bien synchronisé : ${res.missing.join(', ')}`)
    log(`Fin : ${res.status}${res.error ? ` (${res.error})` : ''}`)
    if (res.status === 'merged' && movieId) await actualiser(app, movieId)
    suivre(app, movieId, res.output ?? film, res.status, { source: res.added[0]?.source, synchro: res.added[0]?.sync })
  } catch (e) {
    log(`Erreur : ${e.message}`)
    suivre(app, movieId, film, 'error')
  } finally {
    if (pret) fs.rmSync(pret.dossier, { recursive: true, force: true })
    fs.rmSync(VERROU, { force: true })
  }
}

/* ---------- la fenêtre « Sous-titres » d'un film ---------- */

/** srtmerger comme bibliothèque, avec ses données à part, comme pour ses lancements. */
function bibliotheque() {
  Object.assign(process.env, { APPDATA: ISOLE, XDG_CONFIG_HOME: ISOLE })
  const lib = require(CLI)
  lib.setLocale('fr')
  return lib
}
const dire = (x) => new Promise((ok) => process.stdout.write(`${JSON.stringify(x)}\n`, ok))
const TYPES = { audio: 'audio', subtitle: 'sous-titre' }

// Séance s'est arrêtée pendant une recherche : on finit et on range quand même.
process.stdout.on('error', () => {})

/** Ce que contient le fichier : { taille, pistes: [{ index, type, langue, titre, format, canaux, defaut, force, sourds }] } */
async function lirePistes(film) {
  const lib = bibliotheque()
  const m = await lib.probe(film)
  const pistes = m.streams
    .filter((s) => TYPES[s.kind])
    .map((s) => {
      const titre = s.title ?? ''
      const langue = lib.normalizeLang(s.language)
      return {
        index: s.index,
        type: TYPES[s.kind],
        langue: langue && langue !== 'und' ? langue : '',
        titre,
        format: s.codec,
        canaux: s.channels ?? 0,
        defaut: s.isDefault,
        force: s.kind === 'subtitle' && (s.isForced || /\bforced\b|\bforc[ée]s?\b/i.test(titre)),
        sourds: s.kind === 'subtitle' && /\b(sdh|cc)\b|sourds|malentendants|hearing/i.test(titre)
      }
    })
  await dire({ taille: m.size, pistes })
}

/** Les sous-titres que les sites proposent dans une langue, notés d'après le calage sur les voix du film. */
async function chercher(film, id, app, langue) {
  const lib = bibliotheque()
  const pret = preter(film, await nomDeRecherche(app, id))
  try {
    const m = await lib.probe(film)
    const audio = m.streams.filter((s) => s.kind === 'audio')
    let avant = ''
    const r = await lib.runSubSearch(
      { jobId: 'recherche', videoPath: pret?.lien ?? film, audioStreamIndex: (audio.find((s) => s.isDefault) ?? audio[0])?.index ?? null, languages: [langue] },
      (u) => {
        const avance = { trouves: u.candidates.length, prets: u.candidates.filter((c) => ['ready', 'error'].includes(c.status)).length }
        const texte = JSON.stringify(avance)
        if (texte !== avant) void dire({ avance })
        avant = texte
      }
    )
    const resultats = lib.rankOptions(r.candidates, langue).flatMap((c) => {
      const fichier = lib.getSubtitle(c.subtitleId)?.path
      if (!fichier) return []
      const cale = c.timing && (c.after ?? 0) >= 0.3
      return [{ id: c.id, source: c.provider, nom: c.release, calage: c.after ?? c.before ?? null, sourds: c.hearingImpaired, auto: c.aiTranslated, exact: c.hashMatch, fichier, decalage: cale ? c.timing.offset : 0, vitesse: cale ? c.timing.scale : 1 }]
    })
    await dire({ resultats })
  } finally {
    if (pret) fs.rmSync(pret.dossier, { recursive: true, force: true })
  }
}

/** Réécrit le fichier avec les pistes demandées, sans rien réencoder. L'ancien n'est remplacé qu'une fois le nouveau complet. */
async function appliquer(film, id, app, chemin) {
  const demande = JSON.parse(fs.readFileSync(chemin, 'utf8'))
  suivre(app, id, film, 'debut', { choix: true })
  await verrouiller()
  try {
    log(`Pistes choisies : ${film}`)
    const lib = bibliotheque()
    const m = await lib.probe(film)
    if (m.size !== demande.taille) throw new Error('le fichier a changé depuis la demande')
    const sortie = path.join(path.dirname(film), `${path.parse(film).name}.mkv`)
    if (sortie !== film && fs.existsSync(sortie)) throw new Error(`le fichier existe déjà : ${sortie}`)
    const voulues = new Map(demande.pistes.map((p) => [p.index, p]))
    const tracks = lib.outputVideoStreams(m).map((s) => ({ source: 'embedded', streamIndex: s.index, isDefault: true, isForced: false, language: s.language, title: s.title }))
    const audio = m.streams.filter((s) => s.kind === 'audio')
    for (const s of [...audio, ...m.streams.filter((x) => x.kind === 'subtitle')]) {
      const v = voulues.get(s.index)
      if (v?.garder) tracks.push({ source: 'embedded', streamIndex: s.index, isDefault: v.defaut, isForced: s.isForced, language: s.language, title: s.title })
    }
    // Les calages sont mesurés sur la piste audio d'origine.
    const reference = (audio.find((s) => s.isDefault) ?? audio[0])?.index
    for (const a of demande.ajouts) {
      const sub = await lib.loadSubtitleFile(a.fichier)
      let timing = { offset: a.decalage ?? 0, scale: a.vitesse ?? 1 }
      if (a.synchroniser && reference !== undefined) {
        const r = await lib.autoSync({ jobId: 'calage', videoPath: film, audioStreamIndex: reference, subtitleId: sub.id }, sub, () => {})
        a.calage = r.confidence
        if (r.confidence >= 0.3) timing = r.timing
      }
      log(`  ${a.langue} : ${a.source ?? 'ton fichier'}, ${Math.round((a.calage ?? 0) * 100)} % sur la voix, décalage ${timing.offset} s`)
      tracks.push({ source: 'external', subtitleId: sub.id, isDefault: a.defaut, isForced: false, isHearingImpaired: a.sourds, language: a.langue, title: lib.autoSubTitle(a.langue, false, a.sourds), timing })
    }
    await lib.merge({ jobId: 'pistes', videoPath: film, outputPath: sortie, tracks, keepAttachments: true, keepChapters: true, replaceSource: true }, lib.getSubtitle, () => {})
    log('Fin : pistes changées')
    if (id) await actualiser(app, id)
    suivre(app, id, sortie, 'merged', { choix: true, source: demande.ajouts[0]?.source, synchro: demande.ajouts[0]?.calage })
  } catch (e) {
    log(`Erreur : ${e.message}`)
    suivre(app, id, film, 'error', { choix: true })
  } finally {
    for (const a of demande.ajouts) if (a.jetable) fs.rmSync(a.fichier, { force: true })
    fs.rmSync(chemin, { force: true })
    fs.rmSync(VERROU, { force: true })
  }
}

const MODES = {
  '--pistes': ([f]) => lirePistes(path.resolve(f)),
  '--chercher': ([f, id, app, langue]) => chercher(path.resolve(f), Number(id) || 0, LOGICIELS[app] ?? LOGICIELS.radarr, langue),
  '--appliquer': ([f, id, app, demande]) => appliquer(path.resolve(f), Number(id) || 0, LOGICIELS[app] ?? LOGICIELS.radarr, demande)
}

// node sous-titres.js <fichier> [id] [radarr|sonarr]
const [film, movieId, logiciel] = process.argv.slice(2)
const env = process.env
const evenement = env.radarr_eventtype ?? env.sonarr_eventtype
const enFond = (...args) => spawn(process.execPath, [__filename, ...args], { detached: true, stdio: 'ignore', windowsHide: true }).unref()
if (Object.hasOwn(MODES, film ?? '')) {
  MODES[film](process.argv.slice(3)).then(
    () => process.exit(0),
    (e) => {
      log(`Erreur (${film}) : ${e.message}`)
      process.exit(1)
    }
  )
} else if (film) {
  traiter(path.resolve(film), Number(movieId) || 0, LOGICIELS[logiciel] ?? LOGICIELS.radarr)
} else if (evenement === 'Test') {
  if (!fs.existsSync(CLI)) {
    console.error(`Introuvable : ${CLI}`)
    process.exit(1)
  }
  log(`Test depuis ${env.sonarr_eventtype ? 'Sonarr' : 'Radarr'} : OK`)
} else if (env.radarr_eventtype === 'Download' && env.radarr_moviefile_path) {
  enFond(env.radarr_moviefile_path, env.radarr_movie_id ?? '', 'radarr')
} else if (env.sonarr_eventtype === 'Download' && env.sonarr_episodefile_path) {
  enFond(env.sonarr_episodefile_path, env.sonarr_series_id ?? '', 'sonarr')
}
