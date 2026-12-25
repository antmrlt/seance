// Le schéma des programmes : qui parle à qui, et où chacun se place selon la largeur. Sans React.

/** [de, vers], dans le sens de la demande : Radarr ou Sonarr demandent à Prowlarr de chercher, puis envoient à qBittorrent. */
export const LIENS = [
  ['toi', 'seance'],
  ['seance', 'radarr'],
  ['seance', 'sonarr'],
  ['radarr', 'prowlarr'],
  ['sonarr', 'prowlarr'],
  ['prowlarr', 'internet'],
  ['radarr', 'qbittorrent'],
  ['sonarr', 'qbittorrent'],
  ['qbittorrent', 'vpn'],
  ['vpn', 'internet'],
  ['qbittorrent', 'disque'],
  ['sousTitres', 'disque']
]
export const voisins = (k) => new Set(LIENS.filter((l) => l.includes(k)).flat())

/** Colonne, ligne, et lignes occupées. */
const LARGE = { toi: [0, 0], seance: [0, 1], radarr: [1, 0], sonarr: [1, 1], prowlarr: [2, 0], qbittorrent: [2, 1], sousTitres: [1, 2], disque: [2, 2], vpn: [3, 1], internet: [4, 0, 2] }
const ETROIT = { toi: [0, 0], seance: [1, 0], radarr: [0, 1], sonarr: [1, 1], prowlarr: [0, 2], qbittorrent: [1, 2], internet: [0, 3], vpn: [1, 3], sousTitres: [0, 4], disque: [1, 4] }

/** Les boîtes { x, y, l, h } et les traits [[x, y], …] pour cette largeur. */
export function dessiner(largeur) {
  const etroit = largeur < 640
  const H = 64
  const vide = etroit ? 32 : 36
  const ligne = etroit ? 40 : 48
  const marge = etroit ? 20 : 0 // à droite, pour le trait qui contourne le VPN
  const n = etroit ? 2 : 5
  const L = (largeur - marge - vide * (n - 1)) / n
  const boites = Object.fromEntries(
    Object.entries(etroit ? ETROIT : LARGE).map(([k, [c, r, lignes = 1]]) => [k, { x: c * (L + vide), y: r * (H + ligne), l: L, h: H * lignes + ligne * (lignes - 1) }])
  )
  const cx = (k) => boites[k].x + L / 2
  const cy = (k) => boites[k].y + H / 2
  const droite = (k) => boites[k].x + L
  const bas = (k) => boites[k].y + H
  const trait = (a, b) => {
    if (etroit && a === 'qbittorrent' && b === 'disque') return [[droite(a), cy(a)], [droite(a) + 14, cy(a)], [droite(a) + 14, cy(b)], [droite(b), cy(b)]]
    // Même ligne, ou grande boîte à côté : tout droit.
    if (cy(a) === cy(b) || (!etroit && b === 'internet')) return boites[a].x < boites[b].x ? [[droite(a), cy(a)], [boites[b].x, cy(a)]] : [[boites[a].x, cy(a)], [droite(b), cy(a)]]
    if (cx(a) === cx(b)) return cy(a) < cy(b) ? [[cx(a), bas(a)], [cx(b), boites[b].y]] : [[cx(a), boites[a].y], [cx(b), bas(b)]]
    if (etroit) {
      const m = (bas(a) + boites[b].y) / 2
      return [[cx(a), bas(a)], [cx(a), m], [cx(b), m], [cx(b), boites[b].y]]
    }
    const m = (droite(a) + boites[b].x) / 2
    return [[droite(a), cy(a)], [m, cy(a)], [m, cy(b)], [boites[b].x, cy(b)]]
  }
  return { boites, traits: LIENS.map(([a, b]) => ({ de: a, vers: b, points: trait(a, b) })), hauteur: Math.max(...Object.values(boites).map((b) => b.y + b.h)) }
}
