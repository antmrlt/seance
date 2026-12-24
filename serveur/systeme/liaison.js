// Relie les programmes entre eux. Chaque fonction peut être relancée : ce qui est déjà en place n'est pas refait,
// et un réglage que tu as changé toi-même n'est pas écrasé.
import { pbkdf2Sync, randomBytes, randomInt } from 'node:crypto'
import { attendre, pause } from './commandes.js'

const LETTRES = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
export const nouveauMotDePasse = () => Array.from({ length: 24 }, () => LETTRES[randomInt(LETTRES.length)]).join('')
const memeDossier = (a, b) => String(a ?? '').replace(/[\\/]+$/, '').toLowerCase() === String(b ?? '').replace(/[\\/]+$/, '').toLowerCase()

/** Donne une valeur aux champs nommés d'un objet de Radarr, Sonarr ou Prowlarr. */
export function champs(objet, valeurs) {
  for (const [nom, valeur] of Object.entries(valeurs)) {
    const f = objet.fields?.find((x) => x.name === nom)
    if (f) f.value = valeur
  }
  return objet
}

// ---------- Radarr, Sonarr, Prowlarr ----------

/** Réservé à ce PC, et protégé par un mot de passe (pas demandé depuis ce PC) s'il n'y en avait aucun. */
export async function securiser(app, nom, garderIdentifiant) {
  const h = await app('GET', 'config/host')
  const modif = {}
  if (h.bindAddress !== '127.0.0.1') modif.bindAddress = '127.0.0.1'
  if (!h.authenticationMethod || h.authenticationMethod === 'none') {
    const id = { utilisateur: 'admin', motDePasse: nouveauMotDePasse() }
    // Enregistré avant d'être appliqué : un mot de passe en place n'est jamais perdu.
    await garderIdentifiant(nom, id)
    Object.assign(modif, { authenticationMethod: 'forms', authenticationRequired: 'disabledForLocalAddresses', username: id.utilisateur, password: id.motDePasse, passwordConfirmation: id.motDePasse })
  }
  if (!Object.keys(modif).length) return false
  await app('PUT', `config/host/${h.id}`, { ...h, ...modif })
  if (modif.bindAddress) {
    await app('POST', 'system/restart').catch(() => {})
    await pause(5000)
    await attendre(() => app('GET', 'system/status', undefined, 5000).then(() => true), 90000, 2000)
  }
  return true
}

async function dossierRacine(app, chemin) {
  if (!(await app('GET', 'rootfolder')).some((d) => memeDossier(d.path, chemin))) await app('POST', 'rootfolder', { path: chemin })
}

/** Le client qBittorrent de Radarr ou Sonarr : créé s'il manque, et toujours avec l'identifiant connu de Séance. */
export async function clientQb(app, categorie, qbId) {
  const existant = (await app('GET', 'downloadclient')).find((c) => c.name === 'qBittorrent')
  const id = qbId ? { username: qbId.utilisateur, password: qbId.motDePasse } : {}
  if (existant) {
    if (!qbId) return
    champs(existant, { host: '127.0.0.1', port: 8090, ...id })
    await app('PUT', `downloadclient/${existant.id}`, { ...existant, enable: true }, 60000)
    return
  }
  const s = (await app('GET', 'downloadclient/schema')).find((x) => x.implementation === 'QBittorrent')
  champs(s, { host: '127.0.0.1', port: 8090, ...categorie, ...id })
  await app('POST', 'downloadclient', { ...s, name: 'qBittorrent', enable: Boolean(qbId) }, 60000)
}

/** Le script des sous-titres, lancé après chaque import. Sa présence marque une installation déjà faite. */
async function scriptSousTitres(app, script, premiereFois) {
  const n = (await app('GET', 'notification')).find((x) => x.name === 'srtmerger')
  if (n) {
    const f = n.fields?.find((x) => x.name === 'path')
    if (f && !memeDossier(f.value, script)) await app('PUT', `notification/${n.id}`, champs(n, { path: script }))
    return false
  }
  await premiereFois()
  const s = (await app('GET', 'notification/schema')).find((x) => x.implementation === 'CustomScript')
  await app('POST', 'notification', { ...champs(s, { path: script }), name: 'srtmerger', onDownload: true, onUpgrade: true })
  return true
}

export async function relierRadarr(radarr, config, qbId) {
  await dossierRacine(radarr, config.films)
  await scriptSousTitres(radarr, `${config.outils}\\sous-titres.cmd`, async () => {
    const n = await radarr('GET', 'config/naming')
    await radarr('PUT', `config/naming/${n.id}`, { ...n, renameMovies: true })
    const q = (await radarr('GET', 'qualitydefinition')).find((x) => x.title === 'Bluray-1080p')
    if (q) await radarr('PUT', `qualitydefinition/${q.id}`, { ...q, maxSize: 150, preferredSize: 100 })
  })
  await clientQb(radarr, { movieCategory: config.categorie }, qbId)
}

export async function relierSonarr(sonarr, config, qbId) {
  await dossierRacine(sonarr, config.series)
  await scriptSousTitres(sonarr, `${config.outils}\\sous-titres.cmd`, async () => {
    const n = await sonarr('GET', 'config/naming')
    await sonarr('PUT', `config/naming/${n.id}`, { ...n, renameEpisodes: true })
  })
  await clientQb(sonarr, { tvCategory: config.categorieSeries }, qbId)
}

/** Prowlarr donne ses sources à Radarr et à Sonarr. */
export async function relierProwlarr(prowlarr, applications) {
  const existantes = await prowlarr('GET', 'applications')
  let ajout = false
  for (const a of applications) {
    if (existantes.some((x) => x.name === a.nom)) continue
    const s = (await prowlarr('GET', 'applications/schema')).find((x) => x.implementation === a.nom)
    await prowlarr('POST', 'applications', { ...champs(s, { prowlarrUrl: a.prowlarr, baseUrl: a.base, apiKey: a.cle }), name: a.nom, syncLevel: s.syncLevel ?? 'fullSync' }, 60000)
    ajout = true
  }
  if (ajout) await prowlarr('POST', 'command', { name: 'ApplicationIndexerSync' })
}

// ---------- qBittorrent ----------

/** Format de qBittorrent : PBKDF2-SHA512, 100 000 tours, sel de 16 octets, clé de 64 octets. */
export function empreinteQb(motDePasse, sel = randomBytes(16)) {
  return `"@ByteArray(${sel.toString('base64')}:${pbkdf2Sync(motDePasse, sel, 100000, 64, 'sha512').toString('base64')})"`
}

/** Lit une clé d'une section d'un fichier .ini. */
export function lireIni(texte, section, cle) {
  let dedans = false
  for (const l of texte.split(/\r?\n/)) {
    if (/^\[.*\]$/.test(l)) dedans = l === `[${section}]`
    else if (dedans && l.startsWith(`${cle}=`)) return l.slice(cle.length + 1)
  }
  return undefined
}

/** Remplace ou ajoute des clés dans une section, sans toucher au reste. */
export function reglerIni(texte, section, valeurs) {
  const nl = texte.includes('\r\n') ? '\r\n' : '\n'
  const lignes = texte ? texte.split(/\r?\n/) : []
  let debut = lignes.indexOf(`[${section}]`)
  if (debut < 0) {
    while (lignes.length && lignes.at(-1) === '') lignes.pop()
    if (lignes.length) lignes.push('')
    lignes.push(`[${section}]`)
    debut = lignes.length - 1
  }
  let fin = lignes.findIndex((l, i) => i > debut && /^\[.*\]$/.test(l))
  if (fin < 0) fin = lignes.length
  const cles = Object.keys(valeurs)
  const corps = lignes.slice(debut + 1, fin).filter((l) => !cles.some((k) => l.startsWith(`${k}=`)))
  const r = [...lignes.slice(0, debut + 1), ...cles.map((k) => `${k}=${valeurs[k]}`), ...corps, ...lignes.slice(fin)]
  while (r.length && r.at(-1) === '') r.pop()
  return r.join(nl) + nl
}

/** L'interface web est-elle déjà ouverte comme Séance l'attend ? */
export const iniPret = (texte) => lireIni(texte, 'Preferences', 'WebUI\\Enabled') === 'true' && lireIni(texte, 'Preferences', 'WebUI\\Port') === '8090' && Boolean(lireIni(texte, 'Preferences', 'WebUI\\Password_PBKDF2'))

/** Interface web locale avec l'identifiant donné, dossier de téléchargement et catégories. qBittorrent doit être fermé. */
export function reglerQb(texte, { identifiant, telechargements }) {
  const neuf = !texte.trim()
  let t = reglerIni(texte, 'Preferences', {
    'WebUI\\Enabled': 'true',
    'WebUI\\Address': '127.0.0.1',
    'WebUI\\Port': '8090',
    'WebUI\\Username': identifiant.utilisateur,
    'WebUI\\Password_PBKDF2': empreinteQb(identifiant.motDePasse)
  })
  t = reglerIni(t, 'BitTorrent', { 'Session\\UseCategoryPathsInManualMode': 'true', ...(neuf ? { 'Session\\DefaultSavePath': telechargements.replaceAll('\\', '/') } : {}) })
  t = reglerIni(t, 'LegalNotice', { Accepted: 'true' })
  return t
}

/** Les catégories des films et des séries, rangées dans le dossier des téléchargements. */
export function reglerCategories(json, noms, telechargements) {
  let c = {}
  try {
    c = json ? JSON.parse(json) : {}
  } catch {
    c = {}
  }
  for (const n of noms) c[n] ??= { save_path: telechargements.replaceAll('\\', '/') }
  return JSON.stringify(c, null, 4)
}

/** Identifiant rangé par l'ancien script des mots de passe (C:\Media\mots-de-passe.txt). */
export function identifiantsTexte(texte) {
  const r = {}
  for (const l of (texte ?? '').split(/\r?\n/)) {
    const p = l.trim().split(/\s+/)
    if (p.length >= 4) r[p[0]] = { adresse: p[1], utilisateur: p[2], motDePasse: p[3] }
  }
  return r
}
