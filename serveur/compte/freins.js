// Les essais de connexion comptés. Chaque essai est compté avant d'être vérifié (cent demandes simultanées ne passent
// pas ensemble), puis rendu s'il était bon.
import { isIPv6 } from 'node:net'

const QUART = 15 * 60_000
const PAR_ADRESSE = 5
const PAR_APPAREIL = 10
const EN_TOUT = 50

/** En IPv6, un seul abonné dispose de tout un réseau /64 : c'est lui qu'on compte, pas chaque adresse. */
export function reseauDe(ip = '') {
  if (!isIPv6(ip)) return ip
  const [debut, fin] = ip.toLowerCase().split('%')[0].split('::')
  const a = debut ? debut.split(':') : []
  const b = fin ? fin.split(':') : []
  const tous = fin === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b]
  return `${tous.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '')).join(':')}::/64`
}

export function creerFreins(horloge = Date.now) {
  const essais = new Map()
  const recents = (cle) => {
    const l = (essais.get(cle) ?? []).filter((e) => horloge() - e.date < QUART)
    if (l.length) essais.set(cle, l)
    else essais.delete(cle)
    return l
  }

  /**
   * Compte un essai. Renvoie de quoi le rendre, ou null s'il y en a eu trop.
   * Quelqu'un qui essaie de partout finit par bloquer tout le monde, sauf un appareil déjà connecté une fois (il a son
   * propre compte) : personne ne peut donc t'enfermer dehors.
   */
  function prendre({ ip, appareil, famille = 'mdp' }) {
    const limites = appareil ? [[`${famille}:appareil:${appareil}`, PAR_APPAREIL]] : [[`${famille}:ip:${reseauDe(ip)}`, PAR_ADRESSE]]
    // Une clé d'accès ne se devine pas : pas de limite commune, elle reste une porte de secours pendant une attaque.
    if (!appareil && famille !== 'cle') limites.push([`${famille}:tous`, EN_TOUT])
    if (limites.some(([cle, max]) => recents(cle).length >= max)) return null
    const essai = { date: horloge() }
    for (const [cle] of limites) essais.set(cle, [...recents(cle), essai])
    if (essais.size > 5000) for (const cle of [...essais.keys()]) recents(cle)
    return () => {
      for (const [cle] of limites) essais.set(cle, recents(cle).filter((e) => e !== essai))
    }
  }
  return { prendre, oublier: () => essais.clear() }
}
