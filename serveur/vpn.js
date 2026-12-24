// qBittorrent attaché à la carte réseau d'un VPN : quand elle disparaît, il ne télécharge plus rien au lieu de
// continuer avec la connexion normale. Le VPN (Proton ou un autre) reste son application à part, avec son compte.
// Le réglage est gardé par qBittorrent : il tient même Séance fermée.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { join } from 'node:path'
import { Erreur } from './arr.js'

/** Les cartes de Proton VPN sous Windows : « ProtonVPN » (WireGuard, Stealth), « ProtonVPN TUN » (OpenVPN), « ProTUN ». */
const PROTON = /^(protonvpn|protun)/i
/** Cartes jamais proposées : la proposer ferait croire qu'on est protégé. « Ethernet 7 » peut être la vraie carte du PC ;
 * Tailscale, Hamachi et ZeroTier relient des appareils entre eux, ils ne masquent pas l'adresse. */
const ORDINAIRE = /^(wi-?fi|ethernet( \d+)?$|loopback|vethernet|bluetooth|connexion (réseau bluetooth|au réseau local)|local area connection|tailscale|hamachi|zerotier)/i

export function creerVpn({ donnees, qb, cartes = networkInterfaces, delai = 10000 }) {
  const fichier = donnees && join(donnees, 'vpn.json')
  /** { carte, valeur } : le nom de la carte, et son identifiant chez qBittorrent. */
  let choix = null
  try {
    if (fichier) choix = JSON.parse(readFileSync(fichier, 'utf8'))
  } catch {
    // aucun VPN choisi
  }
  /** null tant qu'on n'a pas regardé. */
  let connecte = null
  let minuteur = null
  let suite = Promise.resolve()
  /** Une opération à la fois : la surveillance ne doit pas rattacher une carte qu'on vient de retirer. */
  const seul = (f) => (suite = suite.then(f, f))

  function garder(nouveau) {
    choix = nouveau
    if (fichier) {
      if (choix) {
        mkdirSync(donnees, { recursive: true })
        writeFileSync(fichier, JSON.stringify(choix))
      } else rmSync(fichier, { force: true })
    }
    if (choix && !minuteur) (minuteur = setInterval(() => void verifier(), delai)).unref()
    if (!choix && minuteur) {
      clearInterval(minuteur)
      minuteur = null
    }
  }

  /** Les cartes que qBittorrent connaît et que Windows dit montées. */
  async function montees() {
    const enMarche = new Set(Object.keys(cartes()))
    return (await qb.cartes()).filter((c) => enMarche.has(c.name) && !ORDINAIRE.test(c.name))
  }
  /** La carte choisie, ou à défaut une autre de Proton : son nom change avec le protocole. */
  const active = (liste) => liste.find((c) => c.name === choix.carte) ?? (PROTON.test(choix.carte) ? liste.find((c) => PROTON.test(c.name)) : undefined)

  async function suivre() {
    if (!choix) return
    const cible = active(await montees())
    connecte = Boolean(cible)
    if (cible && (cible.value !== choix.valeur || cible.name !== choix.carte)) garder({ carte: cible.name, valeur: cible.value })
    // Jamais détaché ici : VPN coupé, qBittorrent reste sur sa dernière carte et ne télécharge rien.
    if ((await qb.carteLiee()) !== choix.valeur) await qb.lierCarte(choix.valeur)
  }
  const verifier = () => seul(suivre).catch(() => {})

  async function etat() {
    const liste = await montees().catch(() => null)
    if (choix && liste) connecte = Boolean(active(liste))
    return {
      qbittorrent: liste !== null,
      carte: choix?.carte ?? null,
      connecte: Boolean(choix && liste && connecte),
      cartes: (liste ?? []).map((c) => ({ nom: c.name, proton: PROTON.test(c.name) })).sort((a, b) => b.proton - a.proton || a.nom.localeCompare(b.nom))
    }
  }

  const choisir = (nom) =>
    seul(async () => {
      if (nom === null) {
        if (choix) await qb.lierCarte('')
        connecte = null
        return garder(null)
      }
      const cible = (await montees()).find((c) => c.name === nom)
      if (!cible) throw new Erreur('Connecte d’abord ton VPN : sa carte n’est pas là.', 400)
      await qb.lierCarte(cible.value)
      connecte = true
      garder({ carte: cible.name, valeur: cible.value })
    })

  if (choix) {
    garder(choix)
    void verifier()
  }

  return {
    routes: {
      'GET vpn': () => etat(),
      'PUT vpn': async (_, corps) => {
        const carte = corps?.carte
        if (carte !== null && typeof carte !== 'string') throw new Erreur('Choisis une carte.', 400)
        await choisir(carte)
        return etat()
      }
    },
    /** Pour l'alerte : null sans VPN choisi. */
    resume: () => (choix ? { connecte } : null),
    verifier
  }
}
