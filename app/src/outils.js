// Appels au serveur local et mise en forme des valeurs.
import { CODE, LOCALE, S } from './langue.js'
import { noter } from './livraisons.js'

/** Ouverte ailleurs que sur le PC (le téléphone) : ce qui n'agit que sur le PC est masqué. */
export const DISTANT = !['127.0.0.1', 'localhost'].includes(globalThis.location?.hostname ?? 'localhost')
/** Ouverte à Internet, en HTTPS : le VPN, les dossiers et l'accès réseau ne s'y règlent pas, même pour l'administrateur. */
export const SUR_INTERNET = DISTANT && globalThis.location?.protocol === 'https:'

/** Demande de confirmer son identité ; renvoie false si on renonce. Donné par App. */
let confirmeur = null
export const definirConfirmeur = (f) => (confirmeur = f)

export async function api(methode, chemin, corps) {
  const depart = Date.now()
  let r
  try {
    r = await fetch(`/api/${chemin}`, {
      method: methode,
      headers: { 'X-Seance': '1', ...(corps ? { 'Content-Type': 'application/json' } : {}) },
      body: corps ? JSON.stringify(corps) : undefined
    })
  } catch {
    throw new Error(DISTANT ? 'Séance ne répond pas. Vérifie ta connexion.' : 'Séance ne tourne plus. Relance-la depuis son icône.')
  }
  const j = await r.json().catch(() => ({}))
  if (r.ok) {
    try {
      // Ce qui est demandé d'ici sera enregistré ici.
      noter(methode, chemin, corps, j, depart)
    } catch {
      // mémoire du navigateur pleine ou refusée : la demande, elle, est faite
    }
    return j
  }
  if (j.confirmer && confirmeur) {
    if (await confirmeur()) return api(methode, chemin, corps)
    throw Object.assign(new Error('Annulé : rien n’a changé.'), { annule: true })
  }
  throw Object.assign(new Error(S(j.erreur) ?? 'Erreur inattendue.'), { statut: r.status, mode: j.mode })
}

const nombre = (n, d = 1) => n.toLocaleString(LOCALE, { maximumFractionDigits: d })
export const taille = (o) => (o >= 1024 ** 3 ? `${nombre(o / 1024 ** 3)} Go` : `${nombre(o / 1024 ** 2, 0)} Mo`)
export const debit = (o) => (o >= 1024 ** 2 ? `${nombre(o / 1024 ** 2)} Mo/s` : `${nombre(o / 1024, 0)} Ko/s`)
/** Une note sur 5 : « 4,4 ». */
export const surCinq = (n) => n.toLocaleString(LOCALE, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
export const pct = (v) => `${Math.floor(v * 100)} %`
export const accord = (n, un, plusieurs, ecrit = n) => `${ecrit} ${n > 1 || (n === 0 && CODE !== 'fr') ? plusieurs : un}`
export const entier = (n) => nombre(n, 0)

export function duree(s) {
  if (!s) return ''
  if (s < 60) return 'moins d’une minute'
  const m = Math.round(s / 60)
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`
}
export const dureeFilm = (minutes) => (minutes ? duree(minutes * 60) : '')

const LANGUES = {
  English: 'anglais', French: 'français', German: 'allemand', Italian: 'italien', Spanish: 'espagnol', Japanese: 'japonais',
  Korean: 'coréen', Chinese: 'chinois', Russian: 'russe', Portuguese: 'portugais', Swedish: 'suédois', Danish: 'danois',
  Norwegian: 'norvégien', Dutch: 'néerlandais', Polish: 'polonais', Hindi: 'hindi', Persian: 'persan', Turkish: 'turc',
  Arabic: 'arabe', Greek: 'grec', Czech: 'tchèque', Hungarian: 'hongrois', Finnish: 'finnois', Romanian: 'roumain', Hebrew: 'hébreu',
  Thai: 'thaï', Cantonese: 'cantonais', Mandarin: 'mandarin', 'Portuguese (Brazil)': 'portugais', 'Spanish (Latino)': 'espagnol'
}
export const langue = (nom) => S(LANGUES[nom]) ?? (nom ? nom.toLowerCase() : '')

/** Ce qui fait hésiter avant d'ajouter : la langue du film. */
export function repereLangue(nom) {
  if (!nom) return ''
  return nom === 'French' ? 'Film français' : `VO ${langue(nom)}`
}

const GENRES = {
  Action: 'action', Adventure: 'aventure', Animation: 'animation', Comedy: 'comédie', Crime: 'policier', Documentary: 'documentaire',
  Drama: 'drame', Family: 'famille', Fantasy: 'fantastique', History: 'histoire', Horror: 'horreur', Music: 'musique',
  Mystery: 'mystère', Romance: 'romance', 'Science Fiction': 'science-fiction', Thriller: 'thriller', War: 'guerre', Western: 'western',
  'TV Movie': 'téléfilm', 'Science-Fiction': 'science-fiction', 'Sci-Fi & Fantasy': 'science-fiction', 'Action & Adventure': 'action',
  Anime: 'anime', Supernatural: 'surnaturel', Legal: 'judiciaire', Medical: 'médical', Espionage: 'espionnage', Suspense: 'suspense',
  'Mini-Series': 'mini-série', Children: 'jeunesse', Reality: 'téléréalité', Food: 'cuisine', Sport: 'sport', Sports: 'sport'
}
/** Le genre en français : c'est lui que les filtres comparent. */
export const genreBrut = (g) => GENRES[g] ?? g?.toLowerCase() ?? ''
export const genre = (g) => S(genreBrut(g))

/** Les routes du serveur pour ce titre : films/… ou series/… */
export const chemin = (f) => (f.type === 'serie' ? 'series' : 'films')
export const saisons = (n) => (n ? accord(n, 'saison', 'saisons') : '')

/** « 1979 · 1 h 47 · drame », ou « 2015 · 5 saisons · drame » pour une série. */
export const ligneInfos = (f) =>
  [f.annee, f.type === 'serie' ? saisons(f.saisons?.length) : dureeFilm(f.duree), f.genres?.[0] && genre(f.genres[0])].filter(Boolean).join(' · ')

/** Teinte stable tirée du titre, pour une affiche absente. */
export function teinte(titre = '') {
  let h = 0
  for (const c of titre) h = (h * 31 + c.charCodeAt(0)) % 360
  return { fond: `hsl(${h} 22% 17%)`, encre: `hsl(${h} 35% 82%)` }
}
