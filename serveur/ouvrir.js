// L'icône de Séance : démarre le serveur s'il ne tourne pas, puis ouvre la page dans le navigateur par défaut.
//   node serveur/ouvrir.js [#/services]
import { join } from 'node:path'
import { lireConfig } from './config.js'
import { attendre, detacher, portOuvert } from './systeme/commandes.js'
import { lancerSeance } from './systeme/demarrage.js'

const { port } = lireConfig()
const page = process.argv.find((a) => a.startsWith('#')) ?? ''
const adresse = `http://127.0.0.1:${port}/${page}`

if (!(await portOuvert(port))) {
  await lancerSeance()
  await attendre(() => portOuvert(port), 20000, 300)
}

detacher(join(process.env.SystemRoot ?? 'C:\\Windows', 'explorer.exe'), [adresse])
setTimeout(() => process.exit(0), 500)
