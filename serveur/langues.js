// Les langues choisies dans les réglages, écrites à côté du script des sous-titres qui les lit à chaque import.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Erreur } from './arr.js'

/** Codes des pistes (ISO 639-2/B, ceux des fichiers MKV). */
export const CODES = ['fre', 'eng', 'spa', 'ger', 'ita', 'por', 'dut', 'ara', 'jpn', 'kor']
const fichier = (dossier) => join(dossier, 'langues.json')
const connus = (l) => [...new Set(Array.isArray(l) ? l : [])].filter((c) => CODES.includes(c))

/** `audio` vide : toutes les pistes audio sont gardées. */
export function lireLangues(dossier, defaut = 'fre') {
  let r = {}
  try {
    r = JSON.parse(readFileSync(fichier(dossier), 'utf8'))
  } catch {
    // pas encore réglé
  }
  const sousTitres = connus(r.sousTitres)
  return { sousTitres: sousTitres.length ? sousTitres : [defaut], audio: connus(r.audio), originale: r.originale !== false, retirer: r.retirer === true }
}

export function ecrireLangues(dossier, corps) {
  const { sousTitres, audio, originale, retirer } = corps ?? {}
  const valide = (l) => Array.isArray(l) && connus(l).length === l.length
  if (!valide(sousTitres) || !sousTitres.length || !valide(audio)) throw new Erreur('Choisis au moins une langue de sous-titres.', 400)
  mkdirSync(dossier, { recursive: true })
  writeFileSync(fichier(dossier), JSON.stringify({ sousTitres, audio, originale: originale !== false, retirer: retirer === true }))
}
