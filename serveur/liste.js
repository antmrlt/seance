// « Ta liste » : les films que chaque compte veut voir, repris de Letterboxd. Soit le fichier watchlist.csv de l'export
// (ou l'export .zip entier), soit le pseudo : la liste publique est alors relue toutes les 12 heures. Chaque titre est
// reconnu par Radarr, en arrière-plan, trois à la fois ; ce qui est trouvé sert à tous les comptes.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { inflateRawSync } from 'node:zlib'
import { Erreur } from './arr.js'
import { cleNom, ficheFilm, reconnaitre } from './modele.js'

const HEURE = 3600_000
const JOUR = 24 * HEURE
/** Au-delà, ce n'est plus une liste d'envies. */
const MAXIMUM = 5000
const PAGES = 200

/** Le CSV de Letterboxd : virgules, guillemets doublés, retours à la ligne possibles dans un champ. */
export function lireCsv(texte) {
  const lignes = []
  let ligne = []
  let champ = ''
  let guillemets = false
  const t = String(texte).replace(/^\uFEFF/, '')
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    if (guillemets) {
      if (c === '"' && t[i + 1] === '"') (champ += '"'), i++
      else if (c === '"') guillemets = false
      else champ += c
    } else if (c === '"') guillemets = true
    else if (c === ',') ligne.push(champ), (champ = '')
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++
      ligne.push(champ)
      if (ligne.some((x) => x !== '')) lignes.push(ligne)
      ligne = []
      champ = ''
    } else champ += c
  }
  ligne.push(champ)
  if (ligne.some((x) => x !== '')) lignes.push(ligne)
  return lignes
}

/** Les films d'un watchlist.csv (Date, Name, Year, Letterboxd URI), les derniers ajoutés d'abord. */
export function titresDuCsv(texte) {
  const [tete, ...lignes] = lireCsv(texte)
  const col = (nom) => (tete ?? []).findIndex((c) => c.trim().toLowerCase() === nom)
  const [nom, annee, date] = [col('name'), col('year'), col('date')]
  if (nom < 0) throw new Erreur('Ce fichier n’est pas une liste Letterboxd : il faut le fichier watchlist.csv de l’export.', 400)
  const titres = lignes
    .map((l, i) => ({ titre: (l[nom] ?? '').trim(), annee: Number(l[annee]) || 0, date: date >= 0 ? (l[date] ?? '') : '', i }))
    .filter((t) => t.titre)
    .sort((a, b) => b.date.localeCompare(a.date) || b.i - a.i)
  return unique(titres.map(({ titre, annee }) => ({ titre, annee })))
}

const unique = (titres) => {
  const vus = new Set()
  return titres.filter((t) => !vus.has(cle(t)) && vus.add(cle(t))).slice(0, MAXIMUM)
}

/** Un fichier d'une archive .zip, par la fin de son nom : null s'il n'y est pas. Seules les compressions courantes sont lues. */
export function fichierDuZip(octets, fin) {
  // La fin de l'archive dit où commence son sommaire.
  let e = -1
  for (let i = octets.length - 22; i >= Math.max(0, octets.length - 65557); i--)
    if (octets.readUInt32LE(i) === 0x06054b50) {
      e = i
      break
    }
  if (e < 0) throw new Erreur('Cette archive .zip est abîmée.', 400)
  const nombre = octets.readUInt16LE(e + 10)
  let p = octets.readUInt32LE(e + 16)
  const trouves = []
  for (let n = 0; n < nombre && octets.readUInt32LE(p) === 0x02014b50; n++) {
    const methode = octets.readUInt16LE(p + 10)
    const taille = octets.readUInt32LE(p + 20)
    const [lNom, lExtra, lNote] = [octets.readUInt16LE(p + 28), octets.readUInt16LE(p + 30), octets.readUInt16LE(p + 32)]
    const local = octets.readUInt32LE(p + 42)
    const nom = octets.toString('utf8', p + 46, p + 46 + lNom)
    if (nom.toLowerCase().endsWith(fin) && !/(^|\/)(deleted|__macosx)\//i.test(nom)) trouves.push({ nom, methode, taille, local })
    p += 46 + lNom + lExtra + lNote
  }
  // La liste à la racine plutôt qu'une copie rangée ailleurs.
  const f = trouves.sort((a, b) => a.nom.split('/').length - b.nom.split('/').length)[0]
  if (!f) return null
  const debut = f.local + 30 + octets.readUInt16LE(f.local + 26) + octets.readUInt16LE(f.local + 28)
  const brut = octets.subarray(debut, debut + f.taille)
  if (f.methode === 0) return brut
  if (f.methode === 8) return inflateRawSync(brut)
  throw new Erreur('Cette archive .zip est compressée d’une façon que Séance ne lit pas. Envoie le fichier watchlist.csv seul.', 400)
}

/** Ce qu'on a envoyé : l'export .zip entier ou watchlist.csv. */
export function lireExport(octets) {
  if (octets.length >= 4 && octets.readUInt32LE(0) === 0x04034b50) {
    const csv = fichierDuZip(octets, 'watchlist.csv')
    if (!csv) throw new Erreur('Pas de fichier watchlist.csv dans cette archive.', 400)
    return titresDuCsv(csv.toString('utf8'))
  }
  return titresDuCsv(octets.toString('utf8'))
}

const ENTITES = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' }
const ACCENTS = { acute: '\u0301', grave: '\u0300', circ: '\u0302', uml: '\u0308', cedil: '\u0327', tilde: '\u0303', ring: '\u030a' }
const texte = (s) =>
  s
    .replace(/&([a-z])(acute|grave|circ|uml|cedil|tilde|ring);/gi, (_, l, a) => (l + ACCENTS[a.toLowerCase()]).normalize('NFC'))
    .replace(/&(#x?[\da-f]+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENTITES[e.toLowerCase()] ?? m)))

/** Une page de la liste publique : chaque affiche porte « Titre (année) ». suivante : il y a une page après. */
export function lirePageLetterboxd(html) {
  const titres = [...html.matchAll(/data-item-name="([^"]*)"/g)].map((m) => {
    const nom = texte(m[1]).trim()
    const a = /^(.*\S)\s+\((\d{4})\)$/.exec(nom)
    return a ? { titre: a[1], annee: Number(a[2]) } : { titre: nom, annee: 0 }
  })
  return { titres: titres.filter((t) => t.titre), suivante: /<a class="next"/.test(html) }
}

/** Un titre sans lettre latine garde son écriture : sinon tous se confondraient. */
const cle = (t) => `${cleNom(t.titre) || t.titre.toLowerCase()}|${t.annee || ''}`
const PSEUDO = /^[A-Za-z0-9_]{1,40}$/

/**
 * radarr : pour reconnaître les titres. films : la bibliothèque. planifier, dispoDe, controleFilm : la vérification sur
 * les sources, la même que pour les autres films de Découvrir. letterboxd : l'adresse du site (les tests en changent).
 */
export function creerListes({ dossier, radarr, films, planifier, dispoDe, controleFilm, letterboxd = 'https://letterboxd.com', pause = 800, concurrence = 3 }) {
  const fichier = dossier && join(dossier, 'liste.json')
  const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms).unref?.())
  const garde = (() => {
    try {
      const j = JSON.parse(readFileSync(fichier, 'utf8'))
      if (j.version === 1) return j
    } catch {
      // premier passage
    }
    return { version: 1, comptes: {}, fiches: {} }
  })()
  const enregistrer = () => {
    if (!fichier) return
    try {
      mkdirSync(dossier, { recursive: true })
      writeFileSync(`${fichier}.tmp`, JSON.stringify(garde))
      renameSync(`${fichier}.tmp`, fichier)
    } catch {
      // la liste sera redemandée
    }
  }
  /** Sans comptes (démonstration, tests) : une seule liste. */
  const compteDe = (u) => (u ? `c${u.id}` : 'tous')
  const rates = new Map()
  let travail = null
  const relectures = new Map()

  /** Un titre pas encore sorti est relu au bout de trois jours, un titre introuvable au bout d'une semaine. */
  const aJour = (k) => {
    const f = garde.fiches[k]
    return f && (f.fiche?.sorti || Date.now() - f.date < (f.fiche ? 3 : 7) * JOUR)
  }
  const aReconnaitre = () => {
    const l = new Map()
    for (const c of Object.values(garde.comptes)) for (const t of c.titres) if (!aJour(cle(t)) && !(Date.now() - (rates.get(cle(t)) ?? 0) < 10 * 60_000)) l.set(cle(t), t)
    return [...l]
  }

  async function reconnaitreUn(k, t) {
    const r = await radarr('GET', `movie/lookup?term=${encodeURIComponent(t.annee ? `${t.titre} ${t.annee}` : t.titre)}`, undefined, 30000)
    // Le même nom, sinon le premier résultat de la bonne année : Radarr peut donner les titres en français.
    const m = reconnaitre(r, [t.titre], t.annee) ?? (t.annee ? r.slice(0, 3).find((x) => x.year === t.annee && x.tmdbId) : null) ?? null
    garde.fiches[k] = { date: Date.now(), fiche: m?.tmdbId ? { ...ficheFilm(m), cinema: m.status === 'inCinemas' } : null }
  }

  /** Démarre la reconnaissance s'il reste des titres ; sans attendre la fin. */
  function lancer() {
    if (travail) return travail
    const file = aReconnaitre()
    if (!file.length) return null
    travail = (async () => {
      let pannes = 0
      const un = async () => {
        for (let e = file.shift(); e && pannes < 5; e = file.shift()) {
          try {
            await reconnaitreUn(...e)
            pannes = 0
          } catch {
            // Radarr en panne : on redemandera dans dix minutes.
            pannes++
            rates.set(e[0], Date.now())
          }
        }
      }
      let dernier = Date.now()
      const ecrire = setInterval(() => Date.now() - dernier > 5000 && (enregistrer(), (dernier = Date.now())), 5000)
      ecrire.unref?.()
      try {
        await Promise.all(Array.from({ length: concurrence }, un))
      } finally {
        clearInterval(ecrire)
        enregistrer()
        travail = null
      }
    })()
    return travail
  }

  /** La liste publique d'un pseudo, page après page. */
  async function lireLetterboxd(pseudo) {
    const titres = []
    for (let n = 1; n <= PAGES; n++) {
      let r
      try {
        r = await fetch(`${letterboxd}/${encodeURIComponent(pseudo)}/watchlist/page/${n}/`, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Seance)', Accept: 'text/html' }, signal: AbortSignal.timeout(20000) })
      } catch {
        throw new Erreur('Letterboxd ne répond pas. Réessaie plus tard, ou importe le fichier watchlist.csv.', 502)
      }
      if (r.status === 404) throw new Erreur('Ce pseudo n’existe pas sur Letterboxd.', 400)
      if (!r.ok) throw new Erreur('Letterboxd refuse de donner cette liste. Importe plutôt le fichier watchlist.csv.', 502)
      const page = lirePageLetterboxd(await r.text())
      titres.push(...page.titres)
      if (!page.suivante || !page.titres.length) break
      await attendre(pause)
    }
    return unique(titres)
  }

  /** Une liste suivie par pseudo est relue toutes les 12 heures, quand on la regarde. */
  function relire(k) {
    const c = garde.comptes[k]
    if (!c?.pseudo || Date.now() - c.date < 12 * HEURE || relectures.has(k)) return
    relectures.set(
      k,
      lireLetterboxd(c.pseudo)
        .then((titres) => {
          if (garde.comptes[k]?.pseudo !== c.pseudo) return
          garde.comptes[k] = { ...c, titres, date: Date.now() }
          enregistrer()
          void lancer()
        })
        .catch(() => {
          // la liste d'avant reste ; nouvel essai dans une heure
          if (garde.comptes[k]) garde.comptes[k].date = Date.now() - 11 * HEURE
        })
        .finally(() => relectures.delete(k))
    )
  }

  async function etat(u) {
    const k = compteDe(u)
    const c = garde.comptes[k]
    const vide = { titres: [], total: 0, reconnus: 0, introuvables: [], enCours: 0, deja: 0, pseudo: '', date: null }
    if (!c) return vide
    relire(k)
    void lancer()
    // Sans Radarr, on ne sait pas ce qui est déjà là : rien n'est proposé, comme ailleurs dans Découvrir.
    const bibliotheque = await films().catch(() => null)
    const ids = new Set((bibliotheque ?? []).map((m) => m.tmdbId))
    const resultat = { ...vide, total: c.titres.length, pseudo: c.pseudo ?? '', date: c.date }
    const vus = new Set()
    for (const t of c.titres) {
      const f = garde.fiches[cle(t)]
      if (!f) resultat.enCours++
      else if (!f.fiche) resultat.introuvables.push(t)
      else {
        resultat.reconnus++
        const { cinema, ...fiche } = f.fiche
        if (ids.has(fiche.tmdbId)) resultat.deja++
        if (!bibliotheque || ids.has(fiche.tmdbId) || vus.has(fiche.tmdbId)) continue
        vus.add(fiche.tmdbId)
        const cleDispo = `f:${fiche.tmdbId}`
        if (fiche.sorti) planifier(cleDispo, controleFilm({ title: fiche.titre, year: fiche.annee }))
        resultat.titres.push({ ...fiche, listes: [], dispo: !fiche.sorti ? { etat: cinema ? 'cinema' : 'avenir' } : (dispoDe(cleDispo) ?? { etat: 'attente' }) })
      }
    }
    return resultat
  }

  return {
    /** Attendre la fin de la reconnaissance en cours (les tests). */
    fini: () => travail ?? Promise.resolve(),
    routes: {
      'GET decouverte/liste': (_, __, ___, u) => etat(u),
      /** fichier : watchlist.csv ou l'export .zip, en base64. pseudo : suivre la liste publique de ce compte Letterboxd. */
      'PUT decouverte/liste': async (_, { fichier: contenu, pseudo }, __, u) => {
        let titres
        let suivi = ''
        if (typeof pseudo === 'string' && pseudo.trim()) {
          suivi = pseudo.trim().replace(/^@/, '')
          if (!PSEUDO.test(suivi)) throw new Erreur('Ce pseudo Letterboxd n’est pas valable.', 400)
          titres = await lireLetterboxd(suivi)
          if (!titres.length) throw new Erreur('Cette liste est vide, ou privée. Rends-la publique sur Letterboxd, ou importe le fichier watchlist.csv.', 400)
        } else if (typeof contenu === 'string' && contenu) {
          titres = lireExport(Buffer.from(contenu, 'base64'))
          if (!titres.length) throw new Erreur('Aucun film dans ce fichier.', 400)
        } else throw new Erreur('Choisis un fichier ou un pseudo.', 400)
        garde.comptes[compteDe(u)] = { titres, pseudo: suivi, date: Date.now() }
        enregistrer()
        void lancer()
        return etat(u)
      },
      'DELETE decouverte/liste': async (_, __, ___, u) => {
        delete garde.comptes[compteDe(u)]
        enregistrer()
        return etat(u)
      }
    }
  }
}
