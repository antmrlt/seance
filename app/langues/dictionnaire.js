// Lit textes.txt : { français → [anglais, espagnol, allemand] }.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const FICHIER = fileURLToPath(new URL('textes.txt', import.meta.url))
export const CODES = ['en', 'es', 'de']
const clair = (t) => t.trim().replaceAll('␣', ' ').replaceAll('\\r', '\r').replaceAll('\\n', '\n')

export function lireTextes(contenu = readFileSync(FICHIER, 'utf8')) {
  const m = new Map()
  contenu.split(/\r?\n/).forEach((ligne, i) => {
    if (!ligne.trim() || ligne.startsWith('#')) return
    const [cle, ...autres] = ligne.split(' | ').map(clair)
    if (autres.length !== CODES.length || autres.some((t) => !t)) throw new Error(`textes.txt, ligne ${i + 1} : il faut le français et trois traductions.`)
    if (m.has(cle) && m.get(cle).join('|') !== autres.join('|')) throw new Error(`textes.txt, ligne ${i + 1} : « ${cle} » est déjà traduit autrement.`)
    m.set(cle, autres)
  })
  return m
}
