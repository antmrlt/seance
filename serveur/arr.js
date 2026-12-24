// Client minimal pour l'API de Radarr et de Prowlarr.
import { cleApi } from './config.js'

/** Erreur à montrer telle quelle à l'utilisateur. */
export class Erreur extends Error {
  constructor(message, statut = 502) {
    super(message)
    this.statut = statut
  }
}

function messageDe(corps, statut) {
  try {
    const j = JSON.parse(corps)
    if (Array.isArray(j)) return j.map((e) => e.errorMessage).filter(Boolean).join(' ')
    return j.message ?? `erreur ${statut}`
  } catch {
    return `erreur ${statut}`
  }
}

export function creerArr(nom, base, fichierConfig) {
  return async function appel(methode, chemin, corps, delai = 20000) {
    let r
    try {
      r = await fetch(`${base}/${chemin}`, {
        method: methode,
        headers: { 'X-Api-Key': cleApi(fichierConfig), ...(corps === undefined ? {} : { 'Content-Type': 'application/json' }) },
        body: corps === undefined ? undefined : JSON.stringify(corps),
        signal: AbortSignal.timeout(delai)
      })
    } catch (e) {
      throw new Erreur(e.name === 'TimeoutError' ? `${nom} met trop de temps à répondre.` : `${nom} ne répond pas.`)
    }
    const texte = await r.text()
    if (!r.ok) throw new Erreur(`${nom} : ${messageDe(texte, r.status)}`, r.status < 500 ? 400 : 502)
    return texte ? JSON.parse(texte) : null
  }
}
