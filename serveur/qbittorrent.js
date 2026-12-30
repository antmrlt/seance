// qBittorrent : vitesse, pause, reprise, suppression. Sans identifiant, le suivi passe par Radarr seul.
import { Erreur } from './arr.js'

export function creerQb(base, coffre) {
  let cookie = ''
  /** undefined = pas encore lu, null = aucun */
  let identifiant
  /** qBittorrent bannit après plusieurs échecs : un mot de passe refusé n'est jamais retenté tout seul. */
  let refuse = false

  async function brut(chemin, champs) {
    try {
      return await fetch(`${base}/api/v2/${chemin}`, {
        method: champs ? 'POST' : 'GET',
        headers: { Referer: base, ...(cookie ? { Cookie: cookie } : {}) },
        body: champs ? new URLSearchParams(champs) : undefined,
        signal: AbortSignal.timeout(8000)
      })
    } catch {
      throw new Erreur('qBittorrent ne répond pas.')
    }
  }

  async function ouvrir({ utilisateur, motDePasse }) {
    cookie = ''
    const r = await brut('auth/login', { username: utilisateur, password: motDePasse })
    const corps = await r.text()
    if (r.status === 403) throw new Erreur('qBittorrent bloque les connexions après trop d’essais. Redémarre-le puis réessaie.', 400)
    const c = /(?:^|,\s*)([^=;,\s]*SID[^=;,\s]*=[^;]+)/i.exec(r.headers.get('set-cookie') ?? '')?.[1]
    if (!r.ok || /^fails/i.test(corps) || !c) throw new Erreur('Identifiant ou mot de passe refusé par qBittorrent.', 400)
    cookie = c
  }

  async function appel(chemin, champs) {
    if (identifiant === undefined) identifiant = await coffre.lire()
    if (!identifiant || refuse) throw new Erreur('Connecte qBittorrent pour utiliser cette commande.', 409)
    const session = async () => {
      try {
        await ouvrir(identifiant)
      } catch (e) {
        if (e.statut === 400) refuse = true
        throw e
      }
    }
    if (!cookie) await session()
    let r = await brut(chemin, champs)
    if (r.status === 403) {
      await session()
      r = await brut(chemin, champs)
    }
    if (!r.ok) throw new Erreur(`qBittorrent : erreur ${r.status}`, r.status === 404 ? 404 : 502)
    return r
  }

  /** La version 5 a renommé pause/resume en stop/start. */
  async function selon(ancien, nouveau, champs) {
    try {
      await appel(ancien, champs)
    } catch (e) {
      if (e.statut !== 404) throw e
      await appel(nouveau, champs)
    }
  }

  return {
    /** L'identifiant gardé par Séance, ou null. */
    async identifiant() {
      if (identifiant === undefined) identifiant = await coffre.lire()
      return identifiant
    },
    async connecter(id) {
      await ouvrir(id)
      await coffre.ecrire(id)
      identifiant = id
      refuse = false
    },
    /** 'eteint' | 'deconnecte' | 'ok' */
    async etat() {
      try {
        await appel('app/version')
        return 'ok'
      } catch (e) {
        if (e.statut === 409 || e.statut === 400) return (await brut('app/version').then(() => true, () => false)) ? 'deconnecte' : 'eteint'
        return 'eteint'
      }
    },
    torrents: async (categorie) => (await appel(`torrents/info?category=${encodeURIComponent(categorie)}`)).json(),
    transfert: async () => (await appel('transfer/info')).json(),
    version: async () => (await (await appel('app/version')).text()).replace(/^v/, ''),
    /** Un torrent par son empreinte, ou null. */
    torrent: async (hash) => (await (await appel(`torrents/info?hashes=${encodeURIComponent(hash)}`)).json())[0] ?? null,
    /** Les fichiers du torrent : name, size, piece_range, dans l'ordre du torrent. */
    fichiers: async (hash) => (await appel(`torrents/files?hash=${encodeURIComponent(hash)}`)).json(),
    proprietes: async (hash) => (await appel(`torrents/properties?hash=${encodeURIComponent(hash)}`)).json(),
    /** L'état de chaque morceau : 0 absent, 1 en cours, 2 téléchargé. */
    morceaux: async (hash) => (await appel(`torrents/pieceStates?hash=${encodeURIComponent(hash)}`)).json(),
    /** Pour regarder pendant le téléchargement : dans l'ordre, le début et la fin d'abord. Ces deux réglages s'inversent. */
    async dansLOrdre(hash) {
      const t = (await (await appel(`torrents/info?hashes=${encodeURIComponent(hash)}`)).json())[0]
      if (!t) return
      if (!t.seq_dl) await appel('torrents/toggleSequentialDownload', { hashes: hash })
      if (!t.f_l_piece_prio) await appel('torrents/toggleFirstLastPiecePrio', { hashes: hash })
    },
    /**
     * Le début d'un fichier n'arrive pas alors que le reste du torrent avance : « dans l'ordre » et « début et fin d'abord »
     * sont coupés puis remis (l'API ne fait que les inverser), le fichier repasse en tête, et le torrent s'annonce de nouveau.
     */
    async relancer(hash, index = null) {
      const t = (await (await appel(`torrents/info?hashes=${encodeURIComponent(hash)}`)).json())[0]
      if (!t) return
      const inverser = (quoi) => appel(quoi, { hashes: hash })
      if (t.seq_dl) await inverser('torrents/toggleSequentialDownload')
      await inverser('torrents/toggleSequentialDownload')
      if (t.f_l_piece_prio) await inverser('torrents/toggleFirstLastPiecePrio')
      await inverser('torrents/toggleFirstLastPiecePrio')
      if (Number.isInteger(index)) await appel('torrents/filePrio', { hash, id: String(index), priority: '7' })
      await appel('torrents/reannounce', { hashes: hash })
    },
    /** La priorité de fichiers du torrent (index) : 0 ignoré, 1 normale, 6 haute, 7 maximale. */
    prioriteFichiers: (hash, index, priorite) => appel('torrents/filePrio', { hash, id: index.join('|'), priority: String(priorite) }),
    pause: (hash) => selon('torrents/pause', 'torrents/stop', { hashes: hash }),
    reprendre: (hash) => selon('torrents/resume', 'torrents/start', { hashes: hash }),
    supprimer: (hashes) => appel('torrents/delete', { hashes: hashes.join('|'), deleteFiles: 'true' }),
    limiter: (octets) => appel('transfer/setDownloadLimit', { limit: String(octets) }),
    /** Fermeture propre : qBittorrent enregistre l'état des téléchargements avant de quitter. */
    arreter: () => appel('app/shutdown', {}),
    /** Une catégorie déjà présente n'est pas une erreur. */
    creerCategorie: (nom, dossier) => appel('torrents/createCategory', { category: nom, savePath: dossier }).catch((e) => (e.statut === 409 || /409/.test(e.message) ? null : Promise.reject(e))),
    categories: async () => (await appel('torrents/categories')).json(),
    /** Les cartes réseau utilisables : seules celles qui ont une adresse sont listées. */
    cartes: async () => (await appel('app/networkInterfaceList')).json(),
    carteLiee: async () => (await (await appel('app/preferences')).json()).current_network_interface ?? '',
    /** '' : toutes les cartes. */
    lierCarte: (valeur) => appel('app/setPreferences', { json: JSON.stringify({ current_network_interface: valeur }) })
  }
}
