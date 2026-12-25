// Pour Vite : les textes de l'interface passent par T(), et chaque langue devient un fichier à part.
import { CODES, FICHIER, lireTextes } from './dictionnaire.js'
import { traduireCode } from './extraire.js'

export function traductions() {
  let textes = lireTextes()
  return {
    name: 'seance-traductions',
    enforce: 'pre',
    buildStart() {
      this.addWatchFile(FICHIER)
      textes = lireTextes()
    },
    resolveId: (id) => (id.startsWith('virtual:textes-') ? `\0${id}` : undefined),
    load(id) {
      const i = CODES.indexOf(id.split('\0virtual:textes-')[1])
      if (i < 0) return
      return `export default ${JSON.stringify(Object.fromEntries([...textes].map(([cle, l]) => [cle, l[i]])))}`
    },
    transform(code, id) {
      if (!/\/app\/src\/.*\.jsx?$/.test(id.replaceAll('\\', '/')) || /\/(langue|main)\.jsx?$/.test(id.replaceAll('\\', '/'))) return
      const traduit = traduireCode(code, textes)
      return traduit && { code: traduit, map: null }
    }
  }
}
