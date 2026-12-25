// L'assistant d'installation : une page, le temps d'installer. Lancé par installer.sh dans un conteneur jetable, publié
// sur 127.0.0.1 seulement. Il ne touche à rien : il recueille les réponses, que le script vient chercher (DOSSIER/reponses),
// et montre l'état que le script lui rend (DOSSIER/etat).
import { timingSafeEqual } from 'node:crypto'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const DOMAINE = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/
const CLE_VPN = /^[A-Za-z0-9+/]{43}=$/
const refus = (message, champ) => Object.assign(new Error(message), { champ })

/** Vérifie les réponses et les rend prêtes pour le script. Les mêmes règles que lui : une erreur se voit tout de suite. */
export function lireReponses(r, faits = {}) {
  const oui = (v) => (v === true ? 'oui' : 'non')
  const texte = (v) => (typeof v === 'string' ? v.trim() : '')
  const media = texte(r.media)
  if (!media || media === '/' || /[:\u0000-\u001f]/.test(media)) throw refus('Choisis un autre dossier : ni la racine du disque, ni « : ».', 'media')
  const domaine = texte(r.domaine).toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '')
  if (domaine && (domaine.length > 253 || !DOMAINE.test(domaine))) throw refus('Ce n’est pas un nom de domaine (ex. films.exemple.fr).', 'domaine')
  const cle = texte(r.cle).replace(/^PrivateKey\s*=\s*/, '').replace(/\s/g, '')
  const vpn = oui(r.vpn)
  if (vpn === 'oui') {
    if (faits.tun === false) throw refus('Cette machine ne permet pas de VPN (/dev/net/tun manque).', 'cle')
    if (cle ? !CLE_VPN.test(cle) : !faits.cleVpn) throw refus('Ce n’est pas une clé WireGuard : 44 caractères qui finissent par « = ».', 'cle')
  }
  return {
    media,
    domaine,
    jellyfin: oui(r.jellyfin),
    reseau: domaine || faits.publique || r.jellyfin !== true ? '' : oui(r.reseau),
    vpn,
    cle: vpn === 'oui' ? cle : '',
    brancher: domaine && faits.bunkerweb ? oui(r.brancher) : 'non'
  }
}

/** « encours|erreur|fini », des lignes « cle=valeur », une ligne vide, puis le journal. */
export function lireEtat(texte) {
  const [tete, ...reste] = texte.split('\n\n')
  const [phase, ...lignes] = tete.split('\n')
  const resultat = Object.fromEntries(lignes.filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]))
  // eslint-disable-next-line no-control-regex
  const journal = reste.join('\n\n').replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '').split('\n').map((l) => l.split('\r').filter(Boolean).at(-1) ?? '')
  return { phase, resultat, journal: journal.slice(-400).join('\n').trim() }
}

export function creerAssistant({ cle, faits, dossier, page }) {
  const chemin = (n) => join(dossier, n)
  const connu = (v) => typeof v === 'string' && v.length === cle.length && timingSafeEqual(Buffer.from(v), Buffer.from(cle))
  const poser = (n, contenu) => {
    writeFileSync(chemin(`${n}.tmp`), contenu, { mode: 0o600 })
    renameSync(chemin(`${n}.tmp`), chemin(n))
  }
  const etat = () => (existsSync(chemin('etat')) ? lireEtat(readFileSync(chemin('etat'), 'utf8')) : { phase: 'questions', resultat: {}, journal: '' })

  return createServer(async (req, res) => {
    const json = (statut, v) => res.writeHead(statut, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(JSON.stringify(v))
    // Un autre site ne peut pas se faire passer pour cette page, même en détournant un nom vers 127.0.0.1.
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host ?? '')) return json(403, { message: 'Adresse refusée.' })
    const url = req.url.split('?')[0]
    if (req.method === 'GET' && url === '/') {
      return res
        .writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
          'Referrer-Policy': 'no-referrer',
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'"
        })
        .end(page)
    }
    if (!url.startsWith('/api/')) return json(404, { message: 'Introuvable.' })
    if (!connu(req.headers['x-cle'])) return json(401, { message: 'Ouvre le lien complet affiché dans le terminal.' })
    if (req.method === 'GET' && url === '/api/etat') {
      const e = etat()
      if (e.phase === 'fini') poser('vu', '1')
      return json(200, { ...e, faits })
    }
    if (req.method === 'POST' && url === '/api/installer') {
      if (['encours', 'fini'].includes(etat().phase)) return json(409, { message: 'L’installation est déjà lancée.' })
      let corps = ''
      for await (const m of req) {
        corps += m
        if (corps.length > 20_000) return json(413, { message: 'Trop long.' })
      }
      try {
        const r = lireReponses(JSON.parse(corps), faits)
        poser('etat', 'encours\n\n')
        // En base64 : une valeur ne peut pas ajouter de ligne, ni être interprétée par le script.
        poser('reponses', Object.entries(r).map(([k, v]) => `${k}=${Buffer.from(v).toString('base64')}\n`).join(''))
        return json(200, {})
      } catch (e) {
        return json(400, { message: e instanceof SyntaxError ? 'Réponse illisible.' : e.message, champ: e.champ })
      }
    }
    json(404, { message: 'Introuvable.' })
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { ASSISTANT_CLE: cle, ASSISTANT_FAITS: faits, ASSISTANT_PORT: port } = process.env
  const page = readFileSync(new URL('page.html', import.meta.url))
  creerAssistant({ cle, faits: JSON.parse(faits), dossier: '/tmp', page }).listen(Number(port), '0.0.0.0')
}
