// Qui peut parler à Séance quand elle tourne dans un conteneur. Docker ne publie le port principal que sur
// 127.0.0.1 de l'hôte : les demandes arrivent alors de la passerelle du réseau Docker. Tout le reste (un autre
// conteneur, ou le réseau local si quelqu'un a changé la publication du port) est refusé : cette liaison n'est pas
// chiffrée, le mot de passe du compte n'a pas à y passer.
import { readFileSync } from 'node:fs'
import { isIPv4 } from 'node:net'
import { privee } from '../acces.js'

/** L'adresse d'un appareil, sans l'habillage IPv6. */
const nue = (ip = '') => ip.replace(/^::ffff:/, '')
const boucle = (ip) => ip === '127.0.0.1' || ip === '::1'
/** La passerelle que Docker Desktop (Mac, Windows) donne aux connexions venant de l'ordinateur. */
const DOCKER_DESKTOP = '192.168.65.1'

/** La passerelle par défaut du conteneur, lue dans /proc/net/route (écrite en hexadécimal, octets inversés). */
export function passerelle(table) {
  try {
    for (const l of (table ?? readFileSync('/proc/net/route', 'utf8')).split('\n').slice(1)) {
      const [, destination, voie] = l.trim().split(/\s+/)
      if (destination === '00000000' && /^[0-9A-F]{8}$/i.test(voie)) return voie.match(/../g).reverse().map((o) => parseInt(o, 16)).join('.')
    }
  } catch {
    // pas un Linux
  }
  return null
}

/**
 * La porte du port principal, avant même le compte.
 * port : dans le conteneur. portPublic : sur l'hôte. sources : adresses admises en plus (« * » pour toutes,
 * un préfixe s'il finit par un point).
 */
export function porteLocale({ port, portPublic = port, sources = [], voie = passerelle(), signaler = console.warn }) {
  const admises = [voie, DOCKER_DESKTOP, ...sources].filter(Boolean)
  const refusees = new Set()
  return (req) => {
    const ip = nue(req.socket.remoteAddress)
    if (!boucle(ip) && !admises.some((a) => a === '*' || a === ip || (a.endsWith('.') && ip.startsWith(a)))) {
      if (!refusees.has(ip) && refusees.size < 50) {
        refusees.add(ip)
        signaler(`Demande refusée depuis ${ip} sur le port principal. Si c’est bien cet ordinateur, ajoute SEANCE_SOURCES=${ip} dans .env.`)
      }
      return false
    }
    // La vérification de santé, à l'intérieur du conteneur, utilise le port interne.
    const ports = boucle(ip) ? [portPublic, port] : [portPublic]
    return ports.some((p) => req.headers.host === `127.0.0.1:${p}` || req.headers.host === `localhost:${p}`)
  }
}

/**
 * L'adresse demandée sur le port du téléphone. Le conteneur ne connaît pas l'adresse du serveur sur le réseau :
 * une adresse privée écrite en chiffres ne peut pas être détournée (DNS rebinding), un nom doit être déclaré.
 */
export function hoteTelephone({ portPublic, adresses = [] }) {
  const noms = new Set(['127.0.0.1', 'localhost', ...adresses.map((a) => a.toLowerCase())])
  return (hote) => {
    // Sur le port 80, le navigateur n'écrit pas le port.
    const m = /^([^:]+)(?::(\d+))?$/.exec(hote)
    if (!m || Number(m[2] ?? 80) !== portPublic) return false
    const nom = m[1].toLowerCase()
    return noms.has(nom) || (isIPv4(nom) && privee(nom))
  }
}
