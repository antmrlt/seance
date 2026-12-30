// L'accès depuis le téléphone : un second port (7911), ouvert au réseau local seulement quand on l'active,
// protégé par les comptes. Le code affiché sur le PC ne sert qu'à y créer le premier compte.
// Quand c'est possible, on l'ouvre aussi à l'adresse http://seance.local (nom.js, port 80).
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { join } from 'node:path'
import { Erreur } from './arr.js'
import { creerServeur } from './http.js'
import { eleve, powershell } from './systeme/commandes.js'

const REGLE = 'Seance (reseau local)'
/** La règle d'avant le nom seance.local, qui n'ouvrait que le port 7911. */
const ANCIENNE = 'Seance (telephone)'
const COOKIE = 'seance'
const QUART = 15 * 60_000

export const privee = (ip) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)
/** L'adresse d'un appareil, sans l'habillage IPv6. */
const nue = (ip = '') => ip.replace(/^::ffff:/, '')
const mesAdresses = () => Object.values(networkInterfaces()).flat().filter((i) => i.family === 'IPv4' && !i.internal && privee(i.address)).map((i) => i.address)
const empreinte = (t) => createHash('sha256').update(t).digest('hex')

/** Ce que Windows doit faire et dire : le pare-feu et le type du réseau. Remplacé dans les tests. */
export function reseauWindows(ports, programme = process.execPath) {
  const q = (s) => `'${s.replaceAll("'", "''")}'`
  return {
    async regleOuverte() {
      const r = await powershell(`$r=Get-NetFirewallRule -DisplayName ${q(REGLE)} -ErrorAction SilentlyContinue|Where-Object{$_.Enabled -eq 'True'};if($r -and ($r|Get-NetFirewallApplicationFilter).Program -contains ${q(programme)}){'oui'}`)
      return r.trim() === 'oui'
    },
    /** Windows demande l'autorisation. Une règle de blocage posée par une ancienne question du pare-feu est retirée. */
    async ouvrir() {
      const script = [
        `$ErrorActionPreference='Stop'`,
        `Get-NetFirewallRule -DisplayName ${q(REGLE)},${q(ANCIENNE)} -ErrorAction SilentlyContinue|Remove-NetFirewallRule`,
        `Get-NetFirewallApplicationFilter -Program ${q(programme)} -ErrorAction SilentlyContinue|Get-NetFirewallRule|Where-Object{$_.Direction -eq 'Inbound' -and $_.Action -eq 'Block'}|Remove-NetFirewallRule`,
        // 5353 : les questions « qui est seance.local ? ».
        ...[['TCP', ports.join(',')], ['UDP', 5353]].map(([protocole, p]) => `New-NetFirewallRule -DisplayName ${q(REGLE)} -Direction Inbound -Action Allow -Protocol ${protocole} -LocalPort ${p} -Program ${q(programme)} -Profile Private -RemoteAddress LocalSubnet|Out-Null`)
      ].join(';')
      const code = await eleve('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')])
      if (code !== 0) throw new Erreur('Le pare-feu de Windows a refusé la règle.')
    },
    /** Les adresses des cartes reliées à une box, avec le type que Windows donne au réseau. */
    async profils() {
      const r = await powershell(`@(Get-NetIPConfiguration|Where-Object{$_.IPv4DefaultGateway}|ForEach-Object{@{ip=$_.IPv4Address[0].IPAddress;public=((Get-NetConnectionProfile -InterfaceIndex $_.InterfaceIndex -ErrorAction SilentlyContinue).NetworkCategory -eq 'Public')}})|ConvertTo-Json -Compress`)
      return [JSON.parse(r.trim() || '[]')].flat()
    }
  }
}

/** En Docker : portPublic est le port vu de l'extérieur du conteneur, et hoteAdmis juge l'adresse demandée. */
/** Le port à écrire dans une adresse : rien pour le port 80. */
const suffixe = (port) => (port === 80 ? '' : `:${port}`)

export function creerAcces({ donnees, port = 7911, portCourt = null, annonce = null, reseau = reseauWindows(portCourt ? [port, portCourt] : [port]), ecoute = '0.0.0.0', adresses = mesAdresses, portPublic = port, hoteAdmis = null }) {
  const fichier = join(donnees, 'acces.json')
  const lire = () => {
    try {
      return existsSync(fichier) ? JSON.parse(readFileSync(fichier, 'utf8')) : {}
    } catch {
      return {}
    }
  }
  const ecrire = (v) => {
    mkdirSync(donnees, { recursive: true })
    writeFileSync(fichier, JSON.stringify(v, null, 2))
  }
  const nouveauCode = () => String(randomInt(0, 100_000_000)).padStart(8, '0')

  let application = null
  let compte = null
  let serveur = null
  /** Le même, sur le port court, pour une adresse sans numéro. null si ce port est pris. */
  let court = null
  /** valeur : la dernière réponse de Windows, redonnée pendant qu'on lui redemande (plusieurs secondes). */
  let memo = { date: 0, promesse: null, valeur: null }
  const echecs = new Map()

  const profils = () => {
    if (!memo.promesse || Date.now() - memo.date > 30_000) {
      const m = (memo = { date: Date.now(), promesse: null, valeur: memo.valeur })
      m.promesse = reseau.profils().catch(() => []).then((v) => (m.valeur = v))
    }
    return memo.valeur ?? memo.promesse
  }

  function fermer() {
    for (const s of [serveur, court]) {
      s?.closeAllConnections()
      s?.close()
    }
    serveur = court = null
    annonce?.fermer()
  }
  function ecouter(p) {
    const s = creerServeur(application, { porte, compte })
    return new Promise((ok, non) => {
      s.once('error', (e) => non(new Erreur(e.code === 'EADDRINUSE' ? `Le port ${p} est pris par un autre programme.` : e.message)))
      s.listen(p, ecoute, () => ok(s))
    })
  }
  async function ouvrir() {
    if (serveur) return
    serveur = await ecouter(port)
    // Le nom et le port court sont un confort : sans eux, l'adresse en chiffres marche toujours.
    if (portCourt) court = await ecouter(portCourt).catch(() => null)
    await annonce?.ouvrir().catch(() => {})
  }

  /** Cinq essais ratés par appareil, vingt en tout, par quart d'heure : deviner le code prendrait des années. */
  const recents = (cle) => (echecs.get(cle) ?? []).filter((d) => Date.now() - d < QUART)

  /** Ce que le serveur ouvert au réseau vérifie avant de répondre. */
  const porte = {
    /** Seuls les appareils du réseau local, et seulement avec une adresse de ce PC (pas un nom détourné). */
    admet(req) {
      const ip = nue(req.socket.remoteAddress)
      const p = req.socket.localPort
      const hote = (req.headers.host ?? '').toLowerCase()
      // Le navigateur ne dit pas le port 80.
      const demande = /:\d+$/.test(hote) ? hote : `${hote}:80`
      const noms = [...adresses(), '127.0.0.1', ...(annonce ? [annonce.nom] : [])]
      return (privee(ip) || ip === '127.0.0.1') && (hoteAdmis ? hoteAdmis(hote) : noms.some((a) => demande === `${a}:${p}`))
    },
    connecte(req) {
      const jeton = new RegExp(`(?:^|; )${COOKIE}=([0-9a-f]{64})`).exec(req.headers.cookie ?? '')?.[1]
      return Boolean(jeton && lire().sessions?.includes(empreinte(jeton)))
    },
    /** Renvoie le cookie à poser si le code est le bon. */
    connexion(req, code) {
      const ip = nue(req.socket.remoteAddress)
      if (recents(ip).length >= 5 || recents('tous').length >= 20) throw new Erreur('Trop d’essais. Attends un quart d’heure.', 429)
      const v = lire()
      const saisi = Buffer.from(String(code ?? '').replace(/\D/g, ''))
      const attendu = Buffer.from(v.code ?? '')
      if (!attendu.length || saisi.length !== attendu.length || !timingSafeEqual(saisi, attendu)) {
        for (const cle of [ip, 'tous']) echecs.set(cle, [...recents(cle), Date.now()])
        throw new Erreur('Ce n’est pas le bon code.', 401)
      }
      echecs.delete(ip)
      const jeton = randomBytes(32).toString('hex')
      ecrire({ ...v, sessions: [...(v.sessions ?? []), empreinte(jeton)].slice(-10) })
      return `${COOKIE}=${jeton}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000`
    }
  }

  async function etat() {
    const v = lire()
    if (!v.actif) return { actif: false }
    const connus = await profils()
    const liste = connus.length ? connus : adresses().map((ip) => ({ ip, public: false }))
    return {
      actif: true,
      enEcoute: Boolean(serveur),
      code: v.code,
      nom: annonce?.actif() ? `http://${annonce.nom}${suffixe(court ? portCourt : portPublic)}` : null,
      adresses: liste.map((a) => `http://${a.ip}${suffixe(portPublic)}`),
      reseauPublic: liste.length > 0 && liste.every((a) => a.public),
      appareils: v.sessions?.length ?? 0
    }
  }

  const routes = {
    'GET acces': etat,
    'PUT acces': async (_, { actif }) => {
      if (actif === true) {
        if (!(await reseau.regleOuverte())) await reseau.ouvrir()
        await ouvrir()
        ecrire({ actif: true, code: lire().code ?? nouveauCode(), sessions: lire().sessions ?? [] })
      } else {
        // Coupé : le code change et les appareils sont oubliés.
        ecrire({ actif: false })
        fermer()
      }
      memo = { date: 0, promesse: null, valeur: null }
      return etat()
    },
    /** Nouveau code : tous les appareils doivent le ressaisir. */
    'POST acces/code': async () => {
      ecrire({ ...lire(), code: nouveauCode(), sessions: [] })
      echecs.clear()
      return etat()
    }
  }

  return {
    routes,
    fermer,
    /** Au lancement de Séance : rouvre le port si l'accès était activé. */
    async demarrer(app, comptes = null) {
      application = app
      compte = comptes
      if (!lire().actif) return
      void profils()
      await ouvrir()
    }
  }
}
