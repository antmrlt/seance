// Appelé par Radarr (films) et Sonarr (épisodes) après chaque import : cherche les sous-titres,
// les synchronise et les intègre au fichier. Le travail se fait en arrière-plan (un fichier à la fois).
// Les langues à ajouter et les pistes à garder se règlent dans Séance (langues.json).
// Relancer à la main : node sous-titres.js "C:\Media\films\Film (2020)\Film.mkv"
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
  const r = await fetch(`${app.url}/${chemin}`, {
    method: corps ? 'POST' : 'GET',
    headers: { 'X-Api-Key': cle, 'Content-Type': 'application/json' },
    body: corps && JSON.stringify(corps),
    signal: AbortSignal.timeout(20000)
  })
  if (!r.ok) throw new Error(`${app.dossier} a répondu ${r.status}`)
  return r
}

/** Radarr ou Sonarr relit le dossier : le fichier a changé de taille, et parfois d'extension. */
const actualiser = (app, id) => appeler(app, 'command', app.commande(id))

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

async function traiter(film, movieId, app = LOGICIELS.radarr) {
  await verrouiller()
  try {
    log(`Début : ${film}`)
    suivre(app, movieId, film, 'debut')
    const r = spawnSync(process.execPath, [CLI, film, ...(await options(app, movieId)), '--replace', '--json'], { encoding: 'utf8', windowsHide: true, env: { ...process.env, APPDATA: ISOLE, XDG_CONFIG_HOME: ISOLE } })
    let res
    try {
      res = JSON.parse(r.stdout)
    } catch {
      suivre(app, movieId, film, 'error')
      return log(`Échec (code ${r.status}) : ${(r.stderr || String(r.error)).trim().split('\n')[0]}`)
    }
    for (const a of res.added) log(`  ${a.language} : ${a.source}, ${Math.round((a.sync ?? 0) * 100)} % sur la voix, décalage ${a.offset} s`)
    if (res.missing.length) log(`  Rien d'assez bien synchronisé : ${res.missing.join(', ')}`)
    log(`Fin : ${res.status}${res.error ? ` (${res.error})` : ''}`)
    if (res.status === 'merged' && movieId) await actualiser(app, movieId)
    suivre(app, movieId, res.output ?? film, res.status, { source: res.added[0]?.source, synchro: res.added[0]?.sync })
  } catch (e) {
    log(`Erreur : ${e.message}`)
    suivre(app, movieId, film, 'error')
  } finally {
    fs.rmSync(VERROU, { force: true })
  }
}

// node sous-titres.js <fichier> [id] [radarr|sonarr]
const [film, movieId, logiciel] = process.argv.slice(2)
const env = process.env
const evenement = env.radarr_eventtype ?? env.sonarr_eventtype
const enFond = (...args) => spawn(process.execPath, [__filename, ...args], { detached: true, stdio: 'ignore', windowsHide: true }).unref()
if (film) {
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
