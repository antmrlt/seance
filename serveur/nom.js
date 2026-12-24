// « seance.local » : Séance répond elle-même, sur le réseau local, à la question « qui est seance.local ? » (mDNS).
// Rien à régler sur la box ni sur le téléphone : iPhone, Android 12 et plus, Windows et Mac la posent tout seuls.
import { createSocket } from 'node:dgram'
import { networkInterfaces } from 'node:os'

export const NOM = 'seance.local'
const GROUPE = '224.0.0.251'
const PORT = 5353
const A = 1
const AAAA = 28
const NSEC = 47
const TOUS = 255

/** Les adresses de ce PC sur un réseau local, avec leur masque. */
const cartesLocales = () => Object.values(networkInterfaces()).flat().filter((i) => i.family === 'IPv4' && !i.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address))

const nombre = (ip) => ip.split('.').reduce((a, o) => (a << 8) | Number(o), 0)
const memeReseau = (carte, ip) => (nombre(carte.address) & nombre(carte.netmask)) === (nombre(ip) & nombre(carte.netmask))

const mot = (...valeurs) => {
  const b = Buffer.alloc(valeurs.length * 2)
  valeurs.forEach((v, i) => b.writeUInt16BE(v, i * 2))
  return b
}
const ecrireNom = () => Buffer.concat([...NOM.split('.').map((l) => Buffer.from([l.length, ...Buffer.from(l)])), Buffer.from([0])])
/** classe 0x8001 : « oublie ce que tu savais de ce nom ». */
const enregistrement = (type, classe, duree, donnees) => Buffer.concat([ecrireNom(), mot(type, classe, 0, duree, donnees.length), donnees])
const adresse = (carte, classe = 0x8001, duree = 120) => enregistrement(A, classe, duree, Buffer.from(carte.address.split('.').map(Number)))
/** « Ce nom n'a qu'une adresse IPv4 » : sans cela, les téléphones attendent en vain une adresse IPv6. */
const seulementIpv4 = () => enregistrement(NSEC, 0x8001, 120, Buffer.concat([ecrireNom(), Buffer.from([0, 1, 0x40])]))
const reponse = (numero, question, reponses, ajouts = []) => Buffer.concat([mot(numero, 0x8400, question ? 1 : 0, reponses.length, 0, ajouts.length), ...(question ? [question] : []), ...reponses, ...ajouts])

function lireNom(m, debut) {
  const morceaux = []
  let i = debut
  let suite = null
  for (let sauts = 0; ; ) {
    const n = m.readUInt8(i)
    if (n === 0) return { nom: morceaux.join('.').toLowerCase(), suite: suite ?? i + 1 }
    if (n >= 0xc0) {
      if (++sauts > 8) throw new Error('nom en boucle')
      suite ??= i + 2
      i = m.readUInt16BE(i) & 0x3fff
    } else {
      morceaux.push(m.toString('utf8', i + 1, i + 1 + n))
      i += 1 + n
    }
  }
}

/** La question sur notre nom, s'il y en a une dans ce message. */
function question(m) {
  if (m.readUInt16BE(2) & 0x8000) return null
  let i = 12
  for (let reste = m.readUInt16BE(4); reste > 0; reste--) {
    const { nom, suite } = lireNom(m, i)
    const type = m.readUInt16BE(suite)
    if (nom === NOM && [A, AAAA, TOUS].includes(type)) return { type }
    i = suite + 4
  }
  return null
}

/**
 * La réponse à un message reçu, ou null. On donne seulement l'adresse de ce PC qui est sur le même réseau que
 * le demandeur. direct : un résolveur ordinaire (port autre que 5353) attend sa réponse à lui.
 */
export function repondre(paquet, demandeur, cartes, port = PORT) {
  let q = null
  try {
    q = question(paquet)
  } catch {
    // message abîmé
  }
  const carte = q && cartes().find((c) => memeReseau(c, demandeur.address))
  if (!carte) return null
  if (demandeur.port !== port) {
    const rappel = Buffer.concat([ecrireNom(), mot(q.type, 1)])
    return { direct: true, carte, message: reponse(paquet.readUInt16BE(0), rappel, q.type === AAAA ? [] : [adresse(carte, 1, 10)]) }
  }
  const [dit, ajout] = q.type === AAAA ? [seulementIpv4(), adresse(carte)] : [adresse(carte), seulementIpv4()]
  return { direct: false, carte, message: reponse(0, null, [dit], [ajout]) }
}

export function creerNom({ port = PORT, cartes = cartesLocales, rafraichir = 30000 } = {}) {
  let prise = null
  let minuteur = null
  let jointes = new Set()
  let file = Promise.resolve()

  /** Un envoi à la fois : la carte de sortie se règle sur la prise elle-même. */
  const diffuser = (message, carte) =>
    (file = file.then(
      () =>
        new Promise((ok) => {
          try {
            prise.setMulticastInterface(carte.address)
            prise.send(message, port, GROUPE, () => ok())
          } catch {
            ok() // prise fermée, ou carte disparue
          }
        })
    ))

  /** Écoute sur chaque réseau du PC, y compris ceux qui arrivent après coup (Wi-Fi rebranché). */
  function rejoindre() {
    const actuelles = cartes()
    for (const c of actuelles) {
      if (jointes.has(c.address)) continue
      try {
        prise.addMembership(GROUPE, c.address)
      } catch (e) {
        if (e.code !== 'EADDRINUSE') continue
      }
      jointes.add(c.address)
      void diffuser(reponse(0, null, [adresse(c)], [seulementIpv4()]), c)
    }
    jointes = new Set(actuelles.map((c) => c.address).filter((a) => jointes.has(a)))
  }

  return {
    nom: NOM,
    actif: () => Boolean(prise),
    ouvrir() {
      if (prise) return Promise.resolve()
      // Windows et les navigateurs écoutent déjà ce port : on le partage.
      const s = createSocket({ type: 'udp4', reuseAddr: true })
      return new Promise((ok, non) => {
        s.once('error', non)
        s.bind(port, () => {
          s.removeAllListeners('error')
          s.on('error', () => {})
          s.on('message', (paquet, demandeur) => {
            const r = repondre(paquet, demandeur, cartes, port)
            if (!r) return
            if (r.direct) s.send(r.message, demandeur.port, demandeur.address, () => {})
            else void diffuser(r.message, r.carte)
          })
          s.setMulticastTTL(255)
          prise = s
          rejoindre()
          minuteur = setInterval(rejoindre, rafraichir)
          minuteur.unref()
          ok()
        })
      })
    },
    fermer() {
      clearInterval(minuteur)
      prise?.close()
      prise = null
      jointes = new Set()
    }
  }
}
