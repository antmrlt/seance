// Serveur de l'interface et de son API. Celui du PC n'écoute que sur 127.0.0.1 ; celui du téléphone
// (acces.js) passe en plus par une porte : réseau local et code de connexion.
import { createReadStream } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { basename, extname, resolve, sep } from 'node:path'
import { pipeline } from 'node:stream'

/** L'interface compilée (`npm run build` l'écrit depuis app/). */
const INTERFACE = resolve(import.meta.dirname, '..', 'interface')
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2'
}
const SECURITE = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' https://image.tmdb.org https://artworks.thetvdb.com https://static.tvmaze.com; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store'
}

async function lireCorps(req) {
  let texte = ''
  for await (const m of req) {
    texte += m
    if (texte.length > 200_000) throw Object.assign(new Error('Demande trop longue.'), { statut: 413 })
  }
  try {
    return texte ? JSON.parse(texte) : {}
  } catch {
    throw Object.assign(new Error('Demande illisible.'), { statut: 400 })
  }
}

/** Envoie une vidéo à enregistrer sur l'appareil. Les reprises (Range) marchent : un film pèse des gigaoctets. */
async function envoyer(req, res, chemin) {
  const infos = await stat(chemin).catch(() => null)
  if (!infos?.isFile()) throw Object.assign(new Error('Le fichier est introuvable sur le PC.'), { statut: 404 })
  const nom = basename(chemin)
  const entetes = {
    ...SECURITE,
    'Content-Type': 'application/octet-stream',
    'Content-Disposition': `attachment; filename="${nom.replace(/[^\x20-\x7e]|["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(nom).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`,
    'Accept-Ranges': 'bytes'
  }
  let debut = 0
  let fin = infos.size - 1
  const plage = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '')
  if (plage && (plage[1] || plage[2])) {
    if (plage[1]) {
      debut = Number(plage[1])
      if (plage[2]) fin = Math.min(fin, Number(plage[2]))
    } else debut = Math.max(0, infos.size - Number(plage[2]))
    if (debut > fin) return res.writeHead(416, { ...SECURITE, 'Content-Range': `bytes */${infos.size}` }).end()
    entetes['Content-Range'] = `bytes ${debut}-${fin}/${infos.size}`
  }
  res.writeHead(entetes['Content-Range'] ? 206 : 200, { ...entetes, 'Content-Length': fin - debut + 1 })
  if (req.method === 'HEAD' || !infos.size) return res.end()
  // Un téléchargement interrompu par l'appareil n'est pas une erreur.
  pipeline(createReadStream(chemin, { start: debut, end: fin }), res, () => {})
}

/** Réservé au PC : les mots de passe, le réglage de l'accès lui-même et le VPN. */
const RESERVE = /^(systeme\/identifiants|acces|vpn)(\/|$)/

/** admet : remplace la vérification de l'adresse demandée quand le navigateur n'est pas sur la même machine que le serveur (Docker). */
export function creerServeur(application, porte = null, admet = null) {
  return createServer(async (req, res) => {
    const repondre = (statut, type, corps) => res.writeHead(statut, { ...SECURITE, 'Content-Type': type }).end(corps)
    const json = (statut, v) => repondre(statut, 'application/json; charset=utf-8', JSON.stringify(v))
    try {
      // Un site web ouvert dans le navigateur ne doit pas pouvoir piloter l'outil : on vérifie l'adresse
      // demandée (DNS rebinding) et un en-tête qu'une autre origine n'a pas le droit d'envoyer (CSRF).
      const { port } = req.socket.address()
      const admis = porte ? porte.admet(req) : admet ? admet(req) : [`127.0.0.1:${port}`, `localhost:${port}`].includes(req.headers.host)
      if (!admis) return json(403, { erreur: 'Accès refusé.' })
      const url = new URL(req.url, 'http://127.0.0.1')
      if (url.pathname.startsWith('/api/')) {
        if (req.headers['x-seance'] !== '1') return json(403, { erreur: 'Accès refusé.' })
        const route = url.pathname.slice(5)
        if (porte) {
          if (route === 'connexion' && req.method === 'POST') {
            res.setHeader('Set-Cookie', porte.connexion(req, (await lireCorps(req)).code))
            return json(200, null)
          }
          if (!porte.connecte(req)) return json(401, { erreur: 'Saisis le code affiché sur le PC.' })
          if (RESERVE.test(route)) return json(403, { erreur: 'À faire sur le PC.' })
        }
        const corps = req.method === 'GET' ? undefined : await lireCorps(req)
        return json(200, await application.traiter(req.method, route, corps, url.searchParams))
      }
      // Une vidéo à télécharger : un lien ordinaire, sans l'en-tête de l'interface, mais avec le code sur le réseau.
      const video = ['GET', 'HEAD'].includes(req.method) && /^\/fichier\/(films|series)\/(\d+)(?:\/(\d+))?$/.exec(url.pathname)
      if (video) {
        if (porte && !porte.connecte(req)) return json(401, { erreur: 'Saisis d’abord le code dans Séance.' })
        if (![undefined, 'same-origin', 'none'].includes(req.headers['sec-fetch-site'])) return json(403, { erreur: 'Accès refusé.' })
        return await envoyer(req, res, await application.fichier(video[1], Number(video[2]), Number(video[3] ?? 0)))
      }
      // Seuls les fichiers de l'interface, d'un type connu, sont servis : rien au-dessus du dossier.
      let chemin = null
      try {
        chemin = resolve(INTERFACE, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1)))
      } catch {
        // adresse mal encodée
      }
      const type = chemin && TYPES[extname(chemin)]
      if (req.method !== 'GET' || !type || !chemin.startsWith(INTERFACE + sep)) return json(404, { erreur: 'Introuvable.' })
      const contenu = await readFile(chemin).catch(() => null)
      if (!contenu) return json(404, { erreur: 'Introuvable.' })
      return repondre(200, type, contenu)
    } catch (e) {
      if (!e.statut) console.error(e)
      json(e.statut ?? 500, { erreur: e.statut ? e.message : 'Erreur interne de Séance.' })
    }
  })
}
