// La langue de l'interface. Le code est écrit en français ; à la compilation, chaque texte connu
// de app/langues/textes.txt passe par T(). Un autre choix recharge la page.
export const INTERFACES = [
  ['fr', 'Français'],
  ['en', 'English'],
  ['es', 'Español'],
  ['de', 'Deutsch']
]
const CLE = 'seance.interface'
const lue = () => {
  try {
    return localStorage.getItem(CLE)
  } catch {
    return null // pas de navigateur (les tests), ou mémoire refusée
  }
}
export const CODE = INTERFACES.find(([c]) => c === lue())?.[0] ?? 'fr'
/** Pour les nombres et les dates. */
export const LOCALE = { fr: 'fr-FR', en: 'en-GB', es: 'es-ES', de: 'de-DE' }[CODE]

let textes = {}
let modeles = []
/** Reçoit { français: traduction }, avant que le reste de l'interface ne soit chargé. */
export function definirTextes(t) {
  textes = t
  modeles = Object.keys(t)
    .filter((k) => /\{\d\}/.test(k) && k.replace(/\{\d\}/g, '').replace(/\P{L}/gu, '').length > 3)
    .sort((a, b) => b.replace(/\{\d\}/g, '').length - a.replace(/\{\d\}/g, '').length)
    .map((k) => ({ cle: k, forme: new RegExp(`^${k.split(/\{\d\}/).map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+?)')}$`, 's') }))
}

const remplir = (t, valeurs) => t.replace(/\{(\d)\}/g, (_, i) => valeurs[i] ?? '')

/** Un texte du code. Les trous {0}, {1}… reçoivent les valeurs. */
export const T = (cle, ...valeurs) => remplir(textes[cle] ?? cle, valeurs)

/** Un texte composé ailleurs (le serveur) : reconnu en entier, ou d'après un modèle à trous. Inconnu, il reste tel quel. */
export function S(texte) {
  if (CODE === 'fr' || !texte || typeof texte !== 'string') return texte
  if (Object.hasOwn(textes, texte)) return textes[texte]
  for (const { cle, forme } of modeles) {
    const m = forme.exec(texte)
    if (m) return remplir(textes[cle], m.slice(1).map(S))
  }
  return texte
}

/** Au milieu d'une phrase. L'allemand et l'anglais gardent leurs majuscules. */
export const minuscule = (t) => (CODE === 'fr' || CODE === 'es' ? t.toLowerCase() : t)

export function changerInterface(code) {
  localStorage.setItem(CLE, code)
  location.reload()
}
