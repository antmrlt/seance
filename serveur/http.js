// Serveur de l'interface et de son API. Trois portes, et aucune sans contrôle :
//  - celle du PC, qui n'écoute que sur 127.0.0.1, demande le compte (compte/compte.js) ;
//  - celle d'Internet, derrière un relais HTTPS (docker-compose.internet.yml), demande le compte ;
//  - celle du réseau local (acces.js) demande un compte. Le code affiché sur le PC ne sert qu'à créer le premier.
// Ce que chaque compte peut faire est dans droits.js.
import { createReadStream } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { isIP } from 'node:net'
import { basename, extname, resolve, sep } from 'node:path'
import { pipeline } from 'node:stream'
import { cleLecture } from './lecture.js'

/** L'interface compilée (`npm run build` l'écrit depuis app/). */
const INTERFACE = resolve(import.meta.dirname, '..', 'interface')
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2'
}
/** Sans les deux « publickey-credentials », pas de clé d'accès. */
const PERMISSIONS = 'camera=(), geolocation=(), microphone=(), payment=(), usb=(), publickey-credentials-create=(self), publickey-credentials-get=(self)'
const SECURITE = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' https://image.tmdb.org https://artworks.thetvdb.com https://static.tvmaze.com; connect-src 'self'; media-src 'self' blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': PERMISSIONS,
  'X-Robots-Tag': 'noindex, nofollow',
  'Cache-Control': 'no-store'
}

async function lireCorps(req, max = 200_000) {
  const morceaux = []
  let taille = 0
  for await (const m of req) {
    taille += m.length
    if (taille > max) throw Object.assign(new Error('Demande trop longue.'), { statut: 413 })
    morceaux.push(m)
  }
  let corps = {}
  try {
    if (taille) corps = JSON.parse(Buffer.concat(morceaux).toString('utf8'))
  } catch {
    // refusé juste après
    corps = null
  }
  if (!corps || typeof corps !== 'object') throw Object.assign(new Error('Demande illisible.'), { statut: 400 })
  return corps
}

/**
 * Envoie une vidéo à enregistrer sur l'appareil. Les reprises (Range) marchent : un film pèse des gigaoctets.
 * type : un morceau de lecture (HLS) à lire dans la page, pas à enregistrer.
 */
async function envoyer(req, res, chemin, suivi, type = null) {
  const infos = await stat(chemin).catch(() => null)
  if (!infos?.isFile()) throw Object.assign(new Error('Le fichier est introuvable sur le PC.'), { statut: 404 })
  const nom = basename(chemin)
  const entetes = {
    ...SECURITE,
    'Content-Type': type ?? 'application/octet-stream',
    ...(!type && { 'Content-Disposition': `attachment; filename="${nom.replace(/[^\x20-\x7e]|["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(nom).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}` }),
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
  const noter = suivi?.debuter(infos)
  const flux = createReadStream(chemin, { start: debut, end: fin })
  pipeline(flux, res, (e) => noter?.({ debut, fin, lus: flux.bytesRead, complet: !e }))
}

/** Jamais depuis Internet : les mots de passe des programmes, le réglage de l'accès lui-même, le VPN et les dossiers du disque. */
const RESERVE = /^(systeme\/identifiants|acces|vpn|dossiers)(\/|$)/
/** À confirmer même connecté : ce qui montre un mot de passe ou ouvre une autre porte. */
const SENSIBLE = /^(GET systeme\/identifiants|PUT acces|POST acces\/code)$/

/**
 * Derrière le relais HTTPS : seulement notre nom, seulement ce qui est arrivé en HTTPS. L'adresse du visiteur est la
 * dernière de la liste, celle que le relais a vue lui-même ; les précédentes viennent du visiteur, donc de n'importe où.
 */
function lireRelais(req, domaine) {
  const hote = (req.headers.host ?? '').toLowerCase()
  const ip = String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1).trim()
  return hote === domaine && req.headers['x-forwarded-proto'] === 'https' && isIP(ip) ? { ip, https: true } : null
}

/** Une demande qui change quelque chose doit venir de nos pages. Un programme sans navigateur n'envoie pas ces en-têtes. */
const memeOrigine = (req, origine) => [undefined, origine].includes(req.headers.origin) && [undefined, 'same-origin'].includes(req.headers['sec-fetch-site'])

/**
 * compte : demande d'être connecté. porte : la porte du réseau local ; seule, elle demande son code. Il faut l'un des deux ; seuls les
 * tests et la démonstration, sur de fausses données, s'en passent en le disant (sansCompte).
 * domaine : ce serveur est derrière le relais HTTPS, à cette adresse.
 * admet : remplace la vérification de l'adresse demandée quand le navigateur n'est pas sur la même machine que le serveur (Docker).
 */
export function creerServeur(application, { porte = null, compte = null, domaine = null, admet = null, sansCompte = false } = {}) {
  if (!porte && !compte && !sansCompte) throw new Error('Un serveur sans contrôle d’accès : refusé.')
  if (domaine && !compte) throw new Error('Une adresse sur Internet demande un compte.')
  const securite = domaine ? { ...SECURITE, 'Strict-Transport-Security': 'max-age=31536000' } : SECURITE
  return createServer(async (req, res) => {
    const repondre = (statut, type, corps) => res.writeHead(statut, { ...securite, 'Content-Type': type }).end(corps)
    const json = (statut, v) => repondre(statut, 'application/json; charset=utf-8', JSON.stringify(v))
    try {
      // Un site web ouvert dans le navigateur ne doit pas pouvoir piloter l'outil : on vérifie l'adresse
      // demandée (DNS rebinding) et un en-tête qu'une autre origine n'a pas le droit d'envoyer (CSRF).
      const { port } = req.socket.address()
      const relais = domaine && lireRelais(req, domaine)
      const admis = domaine ? Boolean(relais) : porte ? porte.admet(req) : admet ? admet(req) : [`127.0.0.1:${port}`, `localhost:${port}`].includes(req.headers.host)
      if (!admis) return json(403, { erreur: 'Accès refusé.' })
      const url = new URL(req.url, 'http://127.0.0.1')
      const client = compte?.client(req, relais || { ip: (req.socket.remoteAddress ?? '').replace(/^::ffff:/, '') })
      if (url.pathname.startsWith('/api/')) {
        if (req.headers['x-seance'] !== '1') return json(403, { erreur: 'Accès refusé.' })
        const route = url.pathname.slice(5)
        let utilisateur = null
        if (porte && !compte) {
          if (route === 'connexion' && req.method === 'POST') {
            res.setHeader('Set-Cookie', porte.connexion(req, (await lireCorps(req)).code))
            return json(200, null)
          }
          if (!porte.connecte(req)) return json(401, { erreur: 'Saisis le code affiché sur le PC.', mode: 'code' })
          if (RESERVE.test(route)) return json(403, { erreur: 'À faire sur le PC.' })
        }
        if (compte) {
          if (req.method !== 'GET' && !memeOrigine(req, client.origine)) return json(403, { erreur: 'Accès refusé.' })
          if (/^(session|comptes?)(\/|$)/.test(route)) {
            const corps = req.method === 'GET' ? undefined : await lireCorps(req, 20_000)
            // Sur le réseau, le premier venu ne devient pas administrateur : il faut le code d'accès, ou un appareil qui l'a déjà donné.
            if (porte && !compte.existe()) {
              client.autorise = porte.connecte(req)
              if (route === 'compte/creer' && !client.autorise) {
                porte.connexion(req, corps.installation)
                client.autorise = true
              }
            }
            const r = await compte.traiter(client, req.method, route, corps)
            if (r.cookies.length) res.setHeader('Set-Cookie', r.cookies)
            return json(200, r.corps)
          }
          // Ce que l'interface demande seule, même onglet caché : ça ne doit pas empêcher la session d'expirer.
          const session = compte.session(client, req.method === 'GET' && route === 'livraisons')
          if (!session) return json(401, { erreur: 'Connecte-toi.', mode: 'compte' })
          if (domaine && RESERVE.test(route)) return json(403, { erreur: 'À faire sur le serveur.' })
          utilisateur = compte.utilisateur(client)
          if (SENSIBLE.test(`${req.method} ${route}`) && utilisateur.admin) compte.exigerVerifiee(session)
        }
        // Un fichier de sous-titres, ou l'export de Letterboxd, voyage avec la demande.
        const corps = req.method === 'GET' ? undefined : await lireCorps(req, /^films\/\d+\/pistes$/.test(route) ? 4_000_000 : route === 'decouverte/liste' ? 12_000_000 : undefined)
        return json(200, await application.traiter(req.method, route, corps, url.searchParams, utilisateur))
      }
      // Une vidéo à télécharger : un lien ordinaire, sans l'en-tête de l'interface, mais avec le code sur le réseau.
      const video = ['GET', 'HEAD'].includes(req.method) && /^\/fichier\/(films|series)\/(\d+)(?:\/(\d+))?$/.exec(url.pathname)
      if (video) {
        if (porte && !compte && !porte.connecte(req)) return json(401, { erreur: 'Saisis d’abord le code dans Séance.' })
        if (compte && !compte.session(client)) return json(401, { erreur: 'Connecte-toi d’abord dans Séance.' })
        if (![undefined, 'same-origin', 'none'].includes(req.headers['sec-fetch-site'])) return json(403, { erreur: 'Accès refusé.' })
        const [type, id, episode] = [video[1], Number(video[2]), Number(video[3] ?? 0)]
        const suivi = compte && application.demandes.envoi(compte.utilisateur(client), type, id, episode)
        return await envoyer(req, res, await application.fichier(type, id, episode), suivi)
      }
      // Ce que lit le lecteur de « Regarder maintenant » : la liste HLS, ses segments, les sous-titres. Seulement à qui l'a lancée.
      const flux = ['GET', 'HEAD'].includes(req.method) && /^\/flux\/([0-9a-f]{32})\/([a-z0-9.]{1,20})$/.exec(url.pathname)
      if (flux) {
        if (porte && !compte && !porte.connecte(req)) return json(401, { erreur: 'Saisis d’abord le code dans Séance.' })
        if (compte && !compte.session(client)) return json(401, { erreur: 'Connecte-toi d’abord dans Séance.' })
        if (![undefined, 'same-origin', 'none'].includes(req.headers['sec-fetch-site'])) return json(403, { erreur: 'Accès refusé.' })
        const f = await application.lectures.fichier(flux[1], flux[2], cleLecture(compte ? compte.utilisateur(client) : null))
        return await envoyer(req, res, f.chemin, null, f.type)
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
      if (res.headersSent) return void res.destroy()
      json(e.statut ?? 500, { erreur: e.statut ? e.message : 'Erreur interne de Séance.', ...(e.confirmer && { confirmer: true }), ...(e.mode && { mode: e.mode }) })
    }
  })
}
