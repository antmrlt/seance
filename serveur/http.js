// Serveur local : l'interface et son API. N'écoute que sur 127.0.0.1.
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, resolve, sep } from 'node:path'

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

export function creerServeur(application) {
  return createServer(async (req, res) => {
    const repondre = (statut, type, corps) => res.writeHead(statut, { ...SECURITE, 'Content-Type': type }).end(corps)
    const json = (statut, v) => repondre(statut, 'application/json; charset=utf-8', JSON.stringify(v))
    try {
      // Un site web ouvert dans le navigateur ne doit pas pouvoir piloter l'outil : on vérifie l'adresse
      // demandée (DNS rebinding) et un en-tête qu'une autre origine n'a pas le droit d'envoyer (CSRF).
      const { port } = req.socket.address()
      if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(req.headers.host)) return json(403, { erreur: 'Accès refusé.' })
      const url = new URL(req.url, 'http://127.0.0.1')
      if (url.pathname.startsWith('/api/')) {
        if (req.headers['x-seance'] !== '1') return json(403, { erreur: 'Accès refusé.' })
        const corps = req.method === 'GET' ? undefined : await lireCorps(req)
        return json(200, await application.traiter(req.method, url.pathname.slice(5), corps, url.searchParams))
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
