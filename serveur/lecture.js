// « Regarder maintenant » : un film lu pendant que son torrent arrive, sur l'ordinateur comme sur le téléphone.
// qBittorrent télécharge dans l'ordre (début et fin d'abord) ; un petit relais local ne donne à ffmpeg que les morceaux
// déjà là, et attend les autres. ffmpeg en fait du HLS : la vidéo H.264 et l'audio AAC sont recopiés tels quels, le reste
// est converti (H.264/AAC, 1080p au plus, 720p pour un téléphone). Safari lit le HLS lui-même ; ailleurs, hls.js.
// Une lecture par compte, peu en tout, une seule conversion à la fois : le processeur d'un petit serveur n'en fait pas plus.
import { spawn as lancerProcessus } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, open, readFile, rename, rm, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { Erreur } from './arr.js'
import { analyser, INCRUSTES, portee } from './modele.js'

const Go = 1024 ** 3
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms))

// ---------- le choix de la version ----------

/** Ce que le navigateur ne lit pas seul : il faudrait convertir, ce qui coûte au serveur. */
const LOURD = /\b(x265|h ?265|hevc|av1|vp9)\b/i
const LEGER = /\b(x264|h ?264|avc)\b/i
const DIX_BITS = /\b10 ?bits?\b/i
/** Au-delà de 30 sources, la vitesse ne dépend plus d'elles mais de la connexion. */
const SOURCES_UTILES = 30

/** Une note pour regarder tout de suite : bien partagée, 1080p H.264 de préférence, jamais un débit démesuré. duree en minutes. */
export function noteLecture(r, duree = 0) {
  const t = String(r.title ?? '').replace(/[._[\]()-]/g, ' ')
  const resolution = r.quality?.quality?.resolution || analyser(r.title).resolution
  let n = { 1080: 30, 720: 24, 576: 10, 480: 8, 2160: 4 }[resolution] ?? 6
  if (LOURD.test(t)) n -= 18
  else if (LEGER.test(t)) n += 6
  if (DIX_BITS.test(t)) n -= 6
  if (/\bremux\b/i.test(t)) n -= 15
  // Plus de 12 Mbit/s : il faudrait une très bonne connexion pour suivre.
  const mbits = duree > 0 ? ((r.size ?? 0) * 8) / (duree * 60) / 1e6 : (r.size ?? 0) > 20 * Go ? 20 : 0
  if (mbits > 12) n -= Math.min(25, (mbits - 12) * 1.5)
  return n + 7 * Math.log2(1 + Math.min(SOURCES_UTILES, r.seeders ?? 0))
}

/** Une version qu'on peut prendre pour regarder tout de suite : un torrent accepté, partagé, ni filmé en salle ni sous-titré dans l'image. */
const admissible = (r) => r.protocol === 'torrent' && !r.rejected && (r.seeders ?? 0) >= 2 && !INCRUSTES.test(r.title ?? '') && analyser(r.title).origine !== 'Cam'
const meilleure = (notees) => notees.sort((a, b) => b.n - a.n || a.rang - b.rang)[0]?.r ?? null

/** La version à prendre pour regarder tout de suite, parmi celles que Radarr accepte. null si aucune n'est assez partagée. */
export function choisirVersion(releases, duree = 0) {
  return meilleure(releases.filter(admissible).map((r, rang) => ({ r, rang, n: noteLecture(r, duree) })))
}

// ---------- les séries : la version d'un épisode, son fichier dans le torrent, le suivant ----------

/** Ce qu'un pack coûte de plus qu'un épisode seul, à partage égal : bien plus lourd, et toute la saison arrive sur le disque. */
const PACK = 8
/** Un épisode seul partagé par au moins 5 sources va assez vite : inutile de chercher un pack de la saison. */
export const SOURCES_EPISODE = 5

/** Les épisodes [premier, dernier] qu'une version de Sonarr apporte dans cette saison ; null si elle n'y est pas. */
function episodesDe(r, saison) {
  if (r.seasonNumber !== undefined && r.seasonNumber !== saison) return null
  if (r.fullSeason) return 'saison'
  if (r.episodeNumbers?.length) return [Math.min(...r.episodeNumbers), Math.max(...r.episodeNumbers)]
  const p = portee(r.title)
  if (!p || !p.saisons.includes(saison)) return null
  return p.episodes.length ? [p.episodes[0], p.episodes.at(-1)] : 'saison'
}

/**
 * La version à prendre pour regarder un épisode tout de suite, parmi celles que Sonarr accepte (recherche de l'épisode,
 * éventuellement complétée par celle de la saison). Un épisode seul assez partagé (SOURCES_EPISODE) est toujours préféré : un
 * pack de saison pèse dix fois plus sur le disque et la connexion. Sinon la meilleure note l'emporte, le pack un peu pénalisé :
 * seul le fichier de l'épisode y passe en tête dans qBittorrent, et un pack est souvent bien mieux partagé.
 * duree : minutes d'un épisode. episodes : combien d'épisodes compte la saison.
 */
export function choisirEpisode(releases, { saison, episode, duree = 0, episodes = 0 }) {
  const notees = []
  releases.forEach((r, rang) => {
    const couverts = admissible(r) && episodesDe(r, saison)
    if (!couverts || (couverts !== 'saison' && (episode < couverts[0] || episode > couverts[1]))) return
    const nombre = couverts === 'saison' ? episodes || 10 : couverts[1] - couverts[0] + 1
    notees.push({ r, rang, seul: nombre === 1, n: noteLecture(r, duree * nombre) - (nombre > 1 ? PACK : 0) })
  })
  const seul = meilleure(notees.filter((x) => x.seul))
  if ((seul?.seeders ?? 0) >= SOURCES_EPISODE) return seul
  return meilleure(notees)
}

/** Faut-il aussi regarder les packs de la saison ? Oui si aucun épisode seul ne convient, ou s'il est trop peu partagé. */
export const chercherPack = (choix) => !choix || (!choix.fullSeason && (choix.seeders ?? 0) < SOURCES_EPISODE)

export const VIDEO = /\.(mkv|mp4|m4v|avi|mov|ts|webm|wmv)$/i
/** Ce qui n'est pas l'épisode : extraits, bandes-annonces, bonus. Cherché dans les dossiers sous la racine et dans le nom du fichier. */
const EXTRA = /(^|[\\/ ._\-[(])(trailer|teaser|featurettes?|extras|bonus|behind[ ._-]the[ ._-]scenes|deleted[ ._-]scenes|interviews?|making[ ._-]of|nc(op|ed)\d*)(?=[\\/ ._\-\])]|$)/i
const EXTRAIT = /(^|[\\/ ._-])sample([\\/ ._-]|$)/i

/**
 * La place de chaque fichier dans le torrent : où il commence (decalage, en octets depuis le début du torrent), et donc quels
 * morceaux le contiennent (plagePieces). fichiers : ce que rend qBittorrent (name, size, index, piece_range), dans l'ordre du torrent.
 */
export function placerFichiers(fichiers, taillePiece) {
  let decalage = 0
  return [...fichiers]
    .map((f, i) => ({ ...f, index: f.index ?? i }))
    .sort((a, b) => a.index - b.index)
    .map((f) => {
      // Torrent v2 : chaque fichier commence au début d'un morceau.
      const debut = f.piece_range && Math.floor(decalage / taillePiece) !== f.piece_range[0] ? f.piece_range[0] * taillePiece : decalage
      decalage = debut + f.size
      return { ...f, decalage: debut }
    })
}

const plusGros = (l) => l.reduce((a, f) => (!a || f.size > a.size ? f : a), null)
const nomSeul = (chemin) => String(chemin).split(/[\\/]/).pop()
/**
 * Pas l'épisode : un extrait (« sample »), ou un bonus que dit un dossier sous la racine, ou le nom d'un fichier sans numéro
 * d'épisode. La racine et les noms numérotés ne comptent pas : la série peut s'appeler « Extras ».
 */
function estExtra(f) {
  const dossiers = String(f.name).split(/[\\/]/)
  const fichier = dossiers.pop()
  return EXTRAIT.test(f.name) || EXTRA.test(dossiers.slice(1).join('/')) || (dossiers.length > 0 && !portee(fichier)?.episodes.length && EXTRA.test(fichier))
}

/** Le fichier d'un film : sa plus grosse vidéo. */
export const fichierFilm = (fichiers) => plusGros(fichiers.filter((f) => VIDEO.test(f.name)))

/**
 * Le fichier d'un épisode dans son torrent : la vidéo dont le nom dit SxxEyy (S01E01E02 couvre les deux épisodes), sans les
 * extraits. Un torrent dont aucune vidéo ne porte de numéro (un seul épisode au nom libre) donne sa seule vidéo. null sinon.
 */
export function fichierEpisode(fichiers, saison, episode) {
  const videos = fichiers.filter((f) => VIDEO.test(f.name) && !estExtra(f))
  const numerotees = videos.map((f) => ({ f, p: portee(nomSeul(f.name)) })).filter(({ p }) => p?.episodes.length)
  const visees = numerotees.filter(({ p }) => {
    const [debut, fin] = [p.episodes[0], p.episodes.at(-1) - p.episodes[0] > 3 ? p.episodes[0] : p.episodes.at(-1)]
    return p.saisons.includes(saison) && episode >= debut && episode <= fin
  })
  if (visees.length) return plusGros(visees.map(({ f }) => f))
  if (numerotees.length) return null
  return videos.length === 1 ? videos[0] : null
}

/**
 * L'épisode d'après, pour enchaîner : le suivant dans l'ordre (la saison suivante après le dernier), sans les épisodes
 * spéciaux. null s'il n'existe pas ou n'est pas encore diffusé (sauf s'il a déjà un fichier).
 */
export function episodeSuivant(episodes, courant, maintenant = Date.now()) {
  const l = episodes.filter((e) => e.seasonNumber > 0).sort((a, b) => a.seasonNumber - b.seasonNumber || a.episodeNumber - b.episodeNumber)
  const i = l.findIndex((e) => e.id === courant.id)
  const e = i >= 0 ? l[i + 1] : null
  if (!e || (!e.hasFile && !(e.airDateUtc && Date.parse(e.airDateUtc) <= maintenant))) return null
  return e
}

// ---------- ce qui est déjà téléchargé ----------

/** Les morceaux du torrent qui contiennent les octets [debut, fin] du fichier. */
export const plagePieces = (debut, fin, { decalage, taillePiece }) => [Math.floor((decalage + debut) / taillePiece), Math.floor((decalage + fin) / taillePiece)]

/** Combien d'octets du fichier se lisent d'affilée à partir de `depuis`. etats : pieceStates de qBittorrent (2 = téléchargé). */
export function octetsPrets(etats, { decalage, taille, taillePiece }, depuis) {
  if (depuis >= taille) return 0
  const premiere = Math.floor((decalage + depuis) / taillePiece)
  const derniere = Math.floor((decalage + taille - 1) / taillePiece)
  let p = premiere
  while (p <= derniere && etats[p] === 2) p++
  if (p === premiere) return 0
  return Math.min(taille, p * taillePiece - decalage) - depuis
}

/** Une vidéo déjà entière sur le disque. */
export const sourceFichier = (chemin, taille) => ({ chemin, taille, complet: true, prets: async (depuis) => Math.max(0, taille - depuis), infos: async () => null })

/** La part du fichier déjà téléchargée, d'après ses morceaux. */
export function partFichier(etats, { decalage, taille, taillePiece }) {
  const [premiere, derniere] = plagePieces(0, Math.max(0, taille - 1), { decalage, taillePiece })
  let n = 0
  for (let p = premiere; p <= derniere; p++) if (etats[p] === 2) n++
  return n / (derniere - premiere + 1)
}

/** Ce qui manque à la lecture n'arrive pas : la lecture s'arrête au lieu d'attendre sans fin. */
export const DEBUT_BLOQUE = 'qBittorrent ne télécharge pas la partie de la vidéo à lire. Réessaie dans un moment.'

/**
 * Le fichier vidéo d'un torrent qui arrive. info : { decalage, taille, taillePiece } du fichier dans le torrent.
 * Les morceaux présents sont relus au plus toutes les secondes ; une fois tout là, qBittorrent n'est plus interrogé.
 * parFichier : le fichier n'est qu'une partie du torrent (un épisode dans un pack) : la progression est la sienne.
 * index : la place du fichier dans le torrent. relance : { delai, max, fenetre } de la relance de qBittorrent (manque()).
 * frequence : les morceaux sont relus au plus toutes les `frequence` ms.
 */
export function sourceTorrent({ qb, hash, chemin: base, info, parFichier = false, index = null, relance = {}, frequence = 1000 }) {
  const { delai = 20_000, max = 4, fenetre = 16 * 1024 ** 2 } = relance
  let etats = []
  let lus = 0
  let complet = false
  let torrent = null
  /** L'endroit où la lecture attend : { piece, pos, depuis, faits, relances, prochain }. */
  let veille = null
  let erreur = ''
  const faits = () => etats.reduce((n, e) => n + (e === 2), 0)
  const pieceDe = (pos) => Math.floor((info.decalage + pos) / info.taillePiece)
  /** La lecture attend depuis plus de 3 secondes : combien des morceaux à lire sont là, et combien de relances. */
  const attente = () => {
    if (complet || !veille || Date.now() - veille.depuis < Math.min(3000, delai)) return null
    const [premiere, derniere] = plagePieces(veille.pos, Math.min(info.taille - 1, veille.pos + fenetre - 1), info)
    let presents = 0
    for (let p = premiere; p <= derniere; p++) if (etats[p] === 2) presents++
    return { debut: veille.pos === 0, presents, total: derniere - premiere + 1, relances: veille.relances }
  }
  const relire = async () => {
    if (complet || Date.now() - lus < frequence) return
    lus = Date.now()
    try {
      const [e, t] = await Promise.all([qb.morceaux(hash), qb.torrent(hash)])
      etats = e
      torrent = t ?? torrent
      if (t?.progress >= 1 || octetsPrets(etats, info, 0) >= info.taille) complet = true
    } catch {
      // Torrent retiré après son rangement : tout était là s'il était fini.
      if (torrent?.progress >= 1) complet = true
    }
  }
  return {
    /** qBittorrent peut ajouter « .!qB » au nom tant que le fichier n'est pas fini. */
    get chemin() {
      return !existsSync(base) && existsSync(`${base}.!qB`) ? `${base}.!qB` : base
    },
    taille: info.taille,
    get complet() {
      return complet
    },
    async prets(depuis) {
      await relire()
      return complet ? Math.max(0, info.taille - depuis) : octetsPrets(etats, info, depuis)
    },
    async infos() {
      await relire()
      const progression = complet ? 1 : parFichier ? partFichier(etats, info) : (torrent?.progress ?? 0)
      return torrent && { vitesse: torrent.dlspeed ?? 0, pairs: torrent.num_seeds ?? 0, progression, bloque: /^(stalledDL|metaDL|error|missingFiles)$/.test(torrent.state ?? ''), attendu: attente() }
    },
    /** La lecture ne peut plus continuer : ce qu'elle attend n'arrive pas. */
    get erreur() {
      return erreur
    },
    /**
     * La lecture attend l'octet pos. Si ses morceaux manquent alors que qBittorrent en reçoit d'autres, il est relancé
     * (dans l'ordre et début-fin coupés puis remis, le fichier en tête, nouvelle annonce), de plus en plus espacé ; au-delà
     * de max relances sans rien, erreur. Un torrent qui ne reçoit rien du tout n'est pas relancé : il n'a pas de sources.
     */
    async manque(pos) {
      await relire()
      if (complet || erreur) return
      if (octetsPrets(etats, info, pos) > 0) {
        veille = null
        return
      }
      const maintenant = Date.now()
      const piece = pieceDe(pos)
      if (veille?.piece !== piece) veille = { piece, pos, depuis: maintenant, faits: faits(), relances: veille?.relances ?? 0, prochain: maintenant + delai }
      if (maintenant < veille.prochain) return
      const n = faits()
      const ailleurs = n > veille.faits || (torrent?.dlspeed ?? 0) > 0
      veille.faits = n
      if (!ailleurs) {
        veille.prochain = maintenant + delai
        return
      }
      if (veille.relances >= max) {
        erreur = DEBUT_BLOQUE
        console.error(`lecture : morceau ${piece} toujours absent après ${max} relances de qBittorrent`)
        return
      }
      veille.relances++
      veille.prochain = maintenant + Math.round(delai * 1.5 ** veille.relances)
      lus = 0
      await qb.relancer?.(hash, index).catch(() => {})
    }
  }
}

// ---------- le relais : seulement les octets présents ----------

/**
 * Un serveur sur 127.0.0.1 seulement, une adresse secrète par lecture. ffmpeg y lit le fichier comme sur le Web, avec des
 * plages (Range) ; un morceau absent fait attendre la réponse au lieu de donner des zéros.
 */
export function creerRelais({ attente = 1000, patience = 30 * 60_000 } = {}) {
  const sources = new Map()
  let serveur = null
  let port = 0

  async function repondre(req, res) {
    const source = sources.get(req.url.slice(1))
    if (!source) return res.writeHead(404).end()
    const { taille } = source
    let debut = 0
    let fin = taille - 1
    const plage = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '')
    if (plage && (plage[1] || plage[2])) {
      if (plage[1]) {
        debut = Number(plage[1])
        if (plage[2]) fin = Math.min(fin, Number(plage[2]))
      } else debut = Math.max(0, taille - Number(plage[2]))
      if (debut > fin) return res.writeHead(416, { 'Content-Range': `bytes */${taille}` }).end()
    }
    res.writeHead(plage ? 206 : 200, { 'Accept-Ranges': 'bytes', 'Content-Length': fin - debut + 1, 'Content-Type': 'application/octet-stream', ...(plage && { 'Content-Range': `bytes ${debut}-${fin}/${taille}` }) })
    if (req.method === 'HEAD') return res.end()
    let ferme = false
    res.on('close', () => (ferme = true))
    const fd = await open(source.chemin, 'r')
    try {
      let pos = debut
      let depuis = Date.now()
      while (pos <= fin && !ferme && sources.get(req.url.slice(1)) === source) {
        const n = Math.min(await source.prets(pos), fin - pos + 1, 1024 * 1024)
        if (n <= 0) {
          await source.manque?.(pos)
          if (Date.now() - depuis > patience || source.erreur) break
          await pause(attente)
          continue
        }
        depuis = Date.now()
        const tampon = Buffer.alloc(n)
        const { bytesRead } = await fd.read(tampon, 0, n, pos)
        if (!bytesRead) {
          await pause(attente)
          continue
        }
        pos += bytesRead
        if (!res.write(tampon.subarray(0, bytesRead)))
          await new Promise((ok) => {
            const suite = () => (res.off('drain', suite), res.off('close', suite), ok())
            res.on('drain', suite).on('close', suite)
          })
      }
      if (pos > fin) res.end()
      else res.destroy()
    } finally {
      await fd.close()
    }
  }

  async function demarrer() {
    if (serveur) return
    serveur = createServer((req, res) => void repondre(req, res).catch(() => res.destroy()))
    await new Promise((ok) => serveur.listen(0, '127.0.0.1', ok))
    port = serveur.address().port
    serveur.unref()
  }

  return {
    /** L'adresse où ffmpeg lit cette source. */
    async ajouter(source) {
      await demarrer()
      const jeton = randomBytes(16).toString('hex')
      sources.set(jeton, source)
      return { url: `http://127.0.0.1:${port}/${jeton}`, retirer: () => sources.delete(jeton) }
    },
    fermer() {
      sources.clear()
      serveur?.closeAllConnections?.()
      serveur?.close()
      serveur = null
    }
  }
}

// ---------- ce que ffmpeg doit faire ----------

const TEXTE = new Set(['subrip', 'ass', 'ssa', 'mov_text', 'webvtt', 'text'])
const LANGUE = { fr: /^(fr|fre|fra)$/i, en: /^(en|eng)$/i, es: /^(es|spa)$/i, de: /^(de|ger|deu)$/i }

/** La piste audio : celle de la langue voulue, sinon celle marquée par défaut, sinon la première. */
export function choisirAudio(pistes, langue) {
  const audio = pistes.filter((p) => p.codec_type === 'audio')
  const voulue = LANGUE[langue]
  return (voulue && audio.find((p) => voulue.test(p.tags?.language ?? ''))) || audio.find((p) => p.disposition?.default) || audio[0] || null
}

/** Ce que ffprobe dit du fichier, réduit à ce qui décide de la conversion. */
export function resumer(sonde) {
  const pistes = sonde?.streams ?? []
  const video = pistes.find((p) => p.codec_type === 'video' && !p.disposition?.attached_pic)
  if (!video) throw new Erreur('Ce fichier ne contient pas de vidéo lisible.', 400)
  const duree = Number(sonde.format?.duration) || 0
  const taille = Number(sonde.format?.size) || 0
  return {
    video,
    pistes,
    duree,
    /** Octets par seconde de film. */
    debit: Number(sonde.format?.bit_rate) / 8 || (duree ? taille / duree : 0),
    sousTitres: pistes.filter((p) => p.codec_type === 'subtitle' && TEXTE.has(p.codec_name)).map((p) => ({ index: p.index, langue: p.tags?.language ?? '', titre: p.tags?.title ?? '' }))
  }
}

/**
 * Les arguments de ffmpeg. hauteur : 1080 ou 720 au plus, si la vidéo doit être convertie.
 * Renvoie { args, conversion } : conversion dit si l'image est recalculée (le seul travail lourd).
 */
export function argumentsFfmpeg(r, { entree, dossier, hauteur = 1080, langue = '', debut = 0 }) {
  const { video } = r
  const copieVideo = video.codec_name === 'h264' && ['yuv420p', 'yuvj420p'].includes(video.pix_fmt) && (video.height ?? 0) <= 1088
  const audio = choisirAudio(r.pistes, langue)
  const copieAudio = audio?.codec_name === 'aac' && (audio.channels ?? 2) <= 2
  const h = Math.min(hauteur, 1080)
  const args = ['-hide_banner', '-loglevel', 'error', '-nostdin']
  if (debut > 0) args.push('-ss', String(Math.floor(debut)))
  args.push('-i', entree, '-map', `0:${video.index}`)
  if (audio) args.push('-map', `0:${audio.index}`)
  if (copieVideo) args.push('-c:v', 'copy')
  else
    args.push(
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', h > 720 ? '22' : '23',
      '-maxrate', h > 720 ? '6M' : '3500k', '-bufsize', h > 720 ? '12M' : '7M',
      '-profile:v', 'high', '-level', '4.1', '-pix_fmt', 'yuv420p',
      '-vf', `scale=-2:'min(${h},ih)':flags=bilinear`,
      // Une image clé toutes les 4 s : des segments réguliers, et le saut dans la vidéo tombe juste.
      '-force_key_frames', 'expr:gte(t,n_forced*4)'
    )
  if (audio) args.push(...(copieAudio ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-ac', '2', '-b:a', '160k']))
  args.push(
    '-sn', '-dn', '-max_muxing_queue_size', '2048',
    '-f', 'hls', '-hls_time', '4', '-hls_playlist_type', 'event', '-hls_flags', 'independent_segments+temp_file',
    '-hls_segment_filename', join(dossier, 's%05d.ts'), join(dossier, 'index.m3u8')
  )
  return { args, conversion: !copieVideo }
}

/** Les secondes déjà prêtes dans la liste HLS, et si ffmpeg a fini. */
export function lireListe(texte) {
  let secondes = 0
  for (const m of String(texte ?? '').matchAll(/#EXTINF:([\d.]+)/g)) secondes += Number(m[1])
  return { secondes, segments: (String(texte ?? '').match(/#EXTINF/g) ?? []).length, termine: /#EXT-X-ENDLIST/.test(texte ?? '') }
}

/**
 * Peut-on lancer la lecture sans qu'elle s'arrête ? Il faut quelques segments prêts, puis assez d'avance : si le
 * téléchargement est plus lent que la lecture, l'avance doit couvrir l'écart jusqu'à la fin du film.
 * debit et vitesse en octets par seconde, avance en octets à partir de la position. Renvoie { pret, attente } (secondes).
 */
export function pretALire({ preparees, position = 0, duree, debit, vitesse = 0, avance = 0, complet, termine }) {
  if (!termine && preparees - position < 12) return { pret: false, attente: null }
  if (complet || termine) return { pret: true, attente: 0 }
  if (!debit || !duree) return { pret: avance >= 60 * (debit || 500_000), attente: null }
  const besoin = Math.max(20 * debit, (duree - position) * (debit - vitesse) * 1.1)
  if (avance >= besoin) return { pret: true, attente: 0 }
  return { pret: false, attente: vitesse > 0 ? Math.ceil((besoin - avance) / vitesse) : null }
}

// ---------- les lectures ----------

/** Une lecture par compte ; sans comptes (code du réseau local, démonstration), une seule en tout. */
export const cleLecture = (u) => (u ? `u${u.id}` : 'local')

/**
 * Où sont ffmpeg et ffprobe : réglés dans config.json, ceux de l'image Docker, ceux que les sous-titres installent sous
 * Windows, sinon ceux du PATH. disponible() vérifie qu'ils répondent.
 */
export function outilsVideo(config) {
  if (config.ffmpeg && config.ffprobe) return { ffmpeg: config.ffmpeg, ffprobe: config.ffprobe }
  if (config.docker) return { ffmpeg: process.env.FFMPEG_PATH || '/usr/bin/ffmpeg', ffprobe: process.env.FFPROBE_PATH || '/usr/bin/ffprobe' }
  const modules = join(config.outils ?? '', 'srtmerger', 'node_modules')
  const ffmpeg = join(modules, 'ffmpeg-static', 'ffmpeg.exe')
  const ffprobe = join(modules, 'ffprobe-static', 'bin', 'win32', process.arch, 'ffprobe.exe')
  if (process.platform === 'win32' && existsSync(ffmpeg) && existsSync(ffprobe)) return { ffmpeg, ffprobe }
  return { ffmpeg: 'ffmpeg', ffprobe: 'ffprobe' }
}

/** Les fichiers qu'une lecture sert : la liste, ses segments, les sous-titres. */
const NOM = /^(index\.m3u8|s\d{5}\.ts|st\d{1,3}\.vtt)$/
const TYPES = { m3u8: 'application/vnd.apple.mpegurl', ts: 'video/mp2t', vtt: 'text/vtt; charset=utf-8' }

/** Lance un programme et rend sa sortie. */
function executer(spawn, exe, args, delai) {
  return new Promise((ok, non) => {
    const p = spawn(exe, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
    const sortie = []
    const erreurs = []
    const minuteur = setTimeout(() => p.kill('SIGKILL'), delai)
    p.stdout?.on('data', (d) => sortie.push(d))
    p.stderr?.on('data', (d) => erreurs.push(d))
    p.on('error', (e) => (clearTimeout(minuteur), non(e)))
    p.on('close', (code) => {
      clearTimeout(minuteur)
      if (code === 0) ok(Buffer.concat(sortie).toString('utf8'))
      else non(new Error(Buffer.concat(erreurs).toString('utf8').trim().split('\n').at(-1) || `code ${code}`))
    })
  })
}

/**
 * dossier : où écrire les segments (effacé au démarrage). outils : () => { ffmpeg, ffprobe } ou null s'il manque.
 * max : lectures en même temps. conversions : conversions en même temps. inactivite : sans nouvelles du lecteur, on arrête.
 */
/**
 * fin(id) : une lecture s'arrête (fermée, remplacée ou abandonnée). enPlus(id) : des champs à ajouter à son état.
 */
export function creerLectures({ dossier, outils, spawn = lancerProcessus, max = 3, conversions = 1, inactivite = 5 * 60_000, relais = creerRelais(), fin = () => {}, enPlus = () => ({}) }) {
  const lectures = new Map()
  let nettoye = null
  let presence = { date: 0, valeur: null }

  /** ffmpeg et ffprobe répondent-ils ? Revérifié chaque minute : les sous-titres peuvent l'installer entre-temps. */
  async function disponible() {
    if (Date.now() - presence.date < 60_000 && presence.valeur !== null) return presence.valeur
    const o = outils()
    let valeur = false
    if (o) valeur = await Promise.all([executer(spawn, o.ffmpeg, ['-version'], 10_000), executer(spawn, o.ffprobe, ['-version'], 10_000)]).then(() => true, () => false)
    presence = { date: Date.now(), valeur }
    return valeur
  }

  function arreter(l) {
    if (l.ferme) return
    l.ferme = true
    lectures.delete(l.id)
    l.processus?.kill('SIGKILL')
    l.relais?.retirer()
    l.annuler?.()
    try {
      fin(l.id)
    } catch (e) {
      console.error(`lecture : ${e.message}`)
    }
    void rm(l.dossier, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }).catch(() => {})
  }

  const balayer = () => {
    for (const l of lectures.values()) if (Date.now() - l.vu > inactivite) arreter(l)
  }
  const minuteur = setInterval(balayer, Math.min(30_000, inactivite))
  minuteur.unref()

  async function lancer(l, preparer, options) {
    try {
      l.etat = 'recherche'
      const source = await preparer({ id: l.id, etape: (e) => (l.etat = e), arrete: () => l.ferme, noter: (champs) => Object.assign(l, champs) })
      if (l.ferme) return
      l.source = source
      l.etat = 'analyse'
      const o = outils()
      if (!o) throw new Erreur('ffmpeg est introuvable : impossible de préparer la vidéo.', 400)
      let entree = source.chemin
      if (!source.complet) {
        l.relais = await relais.ajouter(source)
        entree = l.relais.url
      }
      const sonde = resumer(JSON.parse(await executer(spawn, o.ffprobe, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', entree], 15 * 60_000)))
      if (l.ferme) return
      l.sonde = sonde
      const { args, conversion } = argumentsFfmpeg(sonde, { entree, dossier: l.dossier, ...options })
      if (conversion && [...lectures.values()].filter((x) => x !== l && x.conversion && x.processus).length >= conversions)
        throw new Erreur('Une autre lecture convertit déjà une vidéo pour son appareil. Réessaie quand elle sera finie.', 409)
      l.conversion = conversion
      l.etat = 'preparation'
      const p = spawn(o.ffmpeg, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true })
      l.processus = p
      const erreurs = []
      p.stderr?.on('data', (d) => erreurs.push(d))
      p.on('error', () => {
        l.etat = 'erreur'
        l.erreur = 'ffmpeg n’a pas pu démarrer.'
      })
      p.on('close', (code) => {
        l.processus = null
        if (l.ferme) return
        if (code === 0) l.fini = true
        else if (l.etat !== 'erreur') {
          l.etat = 'erreur'
          l.erreur = 'La préparation de la vidéo a échoué.'
          console.error(`lecture : ffmpeg ${code} ${Buffer.concat(erreurs).toString('utf8').trim().split('\n').at(-1) ?? ''}`)
        }
      })
    } catch (e) {
      if (l.ferme) return
      l.etat = 'erreur'
      l.erreur = l.source?.erreur || (e.statut ? e.message : 'La vidéo n’a pas pu être préparée.')
      if (!e.statut && !l.source?.erreur) console.error(`lecture : ${e.message}`)
    }
  }

  return {
    disponible,
    /**
     * Une nouvelle lecture pour ce compte (cle) ; la précédente s'arrête. preparer({ etape, arrete }) trouve la vidéo et
     * rend une source (sourceFichier ou sourceTorrent). options : { hauteur, langue, debut }. Rend son numéro tout de suite.
     */
    async ouvrir(cle, preparer, { titre = '', ...options } = {}) {
      if (!(await disponible())) throw new Erreur('ffmpeg est introuvable : impossible de préparer la vidéo.', 400)
      for (const l of lectures.values()) if (l.cle === cle) arreter(l)
      if (lectures.size >= max) throw new Erreur('Trop de lectures en cours sur le serveur. Réessaie dans un moment.', 409)
      nettoye ??= rm(dossier, { recursive: true, force: true }).catch(() => {})
      await nettoye
      const id = randomBytes(16).toString('hex')
      const l = { id, cle, titre, dossier: join(dossier, id), etat: 'recherche', vu: Date.now(), debut: Number(options.debut) || 0 }
      await mkdir(l.dossier, { recursive: true })
      lectures.set(id, l)
      void lancer(l, preparer, options)
      return id
    },
    /** Où en est la lecture. position : où en est le lecteur (secondes depuis le début de cette lecture). */
    async etat(id, cle, position = 0) {
      const l = lectures.get(id)
      if (!l || l.cle !== cle) throw new Erreur('Cette lecture est terminée.', 404)
      l.vu = Date.now()
      // Ce que la lecture attend n'arrive pas, malgré les relances : elle s'arrête et le dit.
      if (l.source?.erreur && l.etat !== 'erreur') {
        l.etat = 'erreur'
        l.erreur = l.source.erreur
        l.processus?.kill('SIGKILL')
      }
      const liste = lireListe(await readFile(join(l.dossier, 'index.m3u8'), 'utf8').catch(() => ''))
      // Avant que la vidéo soit prête, le torrent suivi (l.suivi) dit déjà sa vitesse et ses sources.
      const t = (await (l.source ?? l.suivi)?.infos().catch(() => null)) ?? null
      const r = l.sonde
      let avance = 0
      if (l.source && r?.debit) avance = await l.source.prets(Math.floor((l.debut + position) * r.debit)).catch(() => 0)
      const decision = l.etat === 'preparation' && r ? pretALire({ preparees: liste.secondes, position, duree: Math.max(0, r.duree - l.debut), debit: r.debit, vitesse: t?.vitesse ?? 0, avance, complet: Boolean(l.source?.complet), termine: liste.termine }) : { pret: false, attente: null }
      return {
        etat: l.etat,
        erreur: l.erreur ?? '',
        titre: l.titre,
        version: l.version ?? '',
        debut: l.debut,
        duree: r ? Math.max(0, r.duree - l.debut) : 0,
        preparees: liste.secondes,
        termine: liste.termine,
        segments: liste.segments,
        conversion: Boolean(l.conversion),
        avance: r?.debit ? Math.floor(avance / r.debit) : 0,
        torrent: t,
        /** L'épisode d'après, pour enchaîner (une série seulement). */
        suivant: l.suivant ?? null,
        ...decision,
        sousTitres: l.source?.complet && r && !l.debut ? r.sousTitres.map((s, n) => ({ n, langue: s.langue, titre: s.titre })) : [],
        ...enPlus(l.id)
      }
    },
    /** Le nom de la version choisie, pour l'afficher. */
    noter(id, champs) {
      const l = lectures.get(id)
      if (l) Object.assign(l, champs)
    },
    /** Un fichier de la lecture, à servir au navigateur : { chemin, type }. Les sous-titres sont extraits à la demande. */
    async fichier(id, nom, cle) {
      const l = lectures.get(id)
      if (!l || l.cle !== cle || !NOM.test(nom)) throw new Erreur('Introuvable.', 404)
      l.vu = Date.now()
      const chemin = join(l.dossier, nom)
      const st = /^st(\d+)\.vtt$/.exec(nom)
      if (st && !existsSync(chemin)) {
        const s = l.sonde?.sousTitres[Number(st[1])]
        if (!s || !l.source?.complet) throw new Erreur('Introuvable.', 404)
        // Deux demandes du même fichier attendent la même extraction.
        l.extractions ??= new Map()
        if (!l.extractions.has(nom)) {
          const args = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-i', l.source.chemin, '-map', `0:${s.index}`, '-f', 'webvtt', '-y', `${chemin}.tmp`]
          l.extractions.set(nom, executer(spawn, outils().ffmpeg, args, 10 * 60_000).then(() => rename(`${chemin}.tmp`, chemin)).catch(() => null))
        }
        await l.extractions.get(nom)
      }
      if (!(await stat(chemin).catch(() => null))?.isFile()) throw new Erreur('Introuvable.', 404)
      return { chemin, type: TYPES[nom.split('.').pop()] }
    },
    fermer(id, cle) {
      const l = lectures.get(id)
      if (l && l.cle === cle) arreter(l)
    },
    /** Cette lecture est en cours et appartient à ce compte. */
    sienne: (id, cle) => lectures.get(id)?.cle === cle,
    /** La lecture en cours de ce compte, ou null. */
    deCompte: (cle) => [...lectures.values()].find((l) => l.cle === cle)?.id ?? null,
    /** Combien de lectures, et de conversions, tournent. */
    compter: () => ({ lectures: lectures.size, conversions: [...lectures.values()].filter((l) => l.conversion && l.processus).length }),
    toutFermer() {
      clearInterval(minuteur)
      for (const l of [...lectures.values()]) arreter(l)
      relais.fermer()
    },
    balayer
  }
}
