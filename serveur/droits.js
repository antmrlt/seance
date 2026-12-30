// Ce qu'un compte peut faire. L'administrateur : tout. Les autres : regarder, chercher, demander, télécharger, et gérer
// ce qu'ils ont été seuls à demander. Tout ce qui n'est pas écrit ici leur est refusé.
import { Erreur } from './arr.js'

const LIRE = /^(etat|recherche(\/series)?|(films|series)\/lookup\/\d+|profils|versions\/apercu(-serie)?|(films|series)\/\d+\/versions|films\/\d+\/(pistes|sous-titres\/recherche)|series\/\d+\/episodes|decouverte(\/[a-z]+)?|(avis|details)\/(films|series)\/\d+(\/saisons\/\d+)?|sources|livraisons|reglages\/langues)$/
/** Demander un titre, ou les épisodes qui manquent à une série déjà là : rien n'est retiré à personne. */
const DEMANDER = /^POST (films|series|versions\/(choisir|regarder)(-serie)?|avis\/notes|series\/\d+\/(saisons|episodes)\/\d+\/chercher)$/
/**
 * Regarder : chacun ses lectures. Lancer le téléchargement d'un film déjà dans la liste reste à qui le gère (vérifié en lançant).
 * Un épisode qui manque, comme « Relancer » : chacun peut le faire venir, et préparer le suivant. « Garder » ce que sa
 * lecture a fait venir : seulement la sienne (vérifié par la route).
 */
const REGARDER = /^(POST films\/\d+\/regarder|POST series\/\d+\/episodes\/\d+\/(regarder|precharger)|(GET|DELETE) lecture\/[0-9a-f]{32}|POST lecture\/[0-9a-f]{32}\/garder)$/
const LE_SIEN = /^(?:DELETE (films|series)\/(\d+)|POST (films|series)\/(\d+)\/(?:versions|chercher)|POST (films)\/(\d+)\/sous-titres\/chercher|PUT (films)\/(\d+)\/pistes|PUT (series)\/(\d+)\/(?:saisons|episodes)\/\d+)$/
/** Sa liste Letterboxd : chaque compte a la sienne. */
const SA_LISTE = /^(PUT|DELETE) decouverte\/liste$/
const ANNULER = /^DELETE (series\/)?telechargements\/(\d+)$/

const refus = (texte = 'Réservé à l’administrateur.') => new Erreur(texte, 403)
/** null : pas de comptes (démonstration, tests). */
export const estAdmin = (u) => !u || u.admin

/**
 * gerable : (utilisateur, 'films' ou 'series', id) => ce titre est à lui seul.
 * titreDe : ('films' ou 'series', numéro dans la file) => le titre que ce téléchargement apporte, ou 0.
 */
export async function verifierDroit(u, methode, route, params, { gerable, titreDe }) {
  if (estAdmin(u)) return
  const demande = `${methode} ${route}`
  if ((methode === 'GET' && LIRE.test(route)) || DEMANDER.test(demande) || SA_LISTE.test(demande) || REGARDER.test(demande)) return
  const sien = LE_SIEN.exec(demande)?.slice(1).filter(Boolean)
  if (sien) {
    if (gerable(u, sien[0], Number(sien[1]))) return
    throw refus('Quelqu’un d’autre a demandé ce titre : seul l’administrateur peut le changer.')
  }
  const annule = ANNULER.exec(demande)
  if (annule) {
    const type = annule[1] ? 'series' : 'films'
    const id = await titreDe(type, Number(annule[2]))
    // « film » dit quel film ne plus chercher : ce doit être celui de ce téléchargement.
    const vise = Number(params?.get('film') ?? id)
    if (id && vise === id && gerable(u, type, id)) return
    throw refus('Quelqu’un d’autre a demandé ce titre : seul l’administrateur peut le changer.')
  }
  throw refus()
}
