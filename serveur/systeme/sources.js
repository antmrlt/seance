// Où trouver la dernière version de chaque programme. Chaque réponse est gardée 6 heures.
import { Erreur } from '../arr.js'

const SIX_HEURES = 6 * 3600_000

async function json(url) {
  let r
  try {
    r = await fetch(url, { headers: { 'User-Agent': 'Seance', Accept: 'application/json' }, signal: AbortSignal.timeout(20000) })
  } catch {
    throw new Erreur(`${new URL(url).host} ne répond pas.`)
  }
  if (!r.ok) throw new Erreur(`${new URL(url).host} répond ${r.status}.`)
  return r.json()
}

/** Radarr, Sonarr, Prowlarr : la dernière publication sur GitHub et son zip Windows 64 bits. */
async function github(depot, motif) {
  const j = await json(`https://api.github.com/repos/${depot}/releases/latest`)
  const zip = (j.assets ?? []).find((a) => motif.test(a.name))
  if (!zip) throw new Erreur(`Aucune version Windows dans la dernière publication de ${depot}.`)
  return { version: String(j.tag_name).replace(/^v/, ''), url: zip.browser_download_url, taille: zip.size }
}

/** qBittorrent : la version que SourceForge recommande pour Windows. */
async function qbittorrent() {
  const j = await json('https://sourceforge.net/projects/qbittorrent/best_release.json')
  const w = j.platform_releases?.windows
  const m = /qbittorrent_([\d.]+)_x64_setup\.exe$/.exec(w?.filename ?? '')
  if (!m) throw new Erreur('Version de qBittorrent introuvable sur SourceForge.')
  return { version: m[1], url: `https://downloads.sourceforge.net/project/qbittorrent${w.filename}`, taille: Number(w.bytes) || 0 }
}

/** Node.js : la dernière LTS (22 au moins), avec l'empreinte du zip pour Windows 64 bits. */
async function node() {
  const liste = await json('https://nodejs.org/dist/index.json')
  const v = liste.find((x) => x.lts && Number(x.version.slice(1).split('.')[0]) >= 22 && x.files.includes('win-x64-zip'))
  if (!v) throw new Erreur('Aucune version LTS de Node.js pour Windows.')
  const nom = `node-${v.version}-win-x64.zip`
  let sha256 = null
  try {
    const r = await fetch(`https://nodejs.org/dist/${v.version}/SHASUMS256.txt`, { headers: { 'User-Agent': 'Seance' }, signal: AbortSignal.timeout(20000) })
    sha256 = new RegExp(`^([0-9a-f]{64})\\s+${nom.replace(/\./g, '\\.')}$`, 'm').exec(await r.text())?.[1] ?? null
  } catch {
    // vérifié plus bas
  }
  if (!sha256) throw new Erreur('Empreinte de Node.js introuvable : téléchargement refusé.')
  return { version: v.version.slice(1), url: `https://nodejs.org/dist/${v.version}/${nom}`, sha256, dossier: nom.replace(/\.zip$/, '') }
}

export function creerSources(lecteurs = { github, qbittorrent, node }) {
  const cache = new Map()
  const garder = (cle, lire) => async (frais = false) => {
    const c = cache.get(cle)
    if (!frais && c && Date.now() - c.date < SIX_HEURES) return c.promesse
    const promesse = lire()
    const entree = { date: Date.now(), promesse, valeur: c?.valeur }
    cache.set(cle, entree)
    promesse.then(
      (v) => (entree.valeur = v),
      () => cache.get(cle) === entree && cache.set(cle, { ...entree, date: 0, promesse: null })
    )
    return promesse
  }
  const fonctions = new Map()
  const pour = (cle, lire) => {
    if (!fonctions.has(cle)) fonctions.set(cle, garder(cle, lire))
    return fonctions.get(cle)
  }
  return {
    /** La dernière version d'un service du catalogue. */
    derniere: (s, frais) => (s.github ? pour(s.nom, () => lecteurs.github(s.github, s.motifZip)) : s.nom === 'qbittorrent' ? pour('qbittorrent', lecteurs.qbittorrent) : null)?.(frais) ?? Promise.resolve(null),
    node: (frais) => pour('node', lecteurs.node)(frais),
    /** Ce qui est déjà connu, sans attendre le réseau. */
    connue: (cle) => cache.get(cle)?.valeur,
    oublier: () => cache.clear()
  }
}
