// L'icône de Séance : démarre le serveur s'il ne tourne pas, puis ouvre la fenêtre (Edge en mode application).
//   node serveur/ouvrir.js [#/services]
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { INSTALLEE, BASE, RACINE, lireConfig } from './config.js'
import { attendre, detacher, portOuvert } from './systeme/commandes.js'
import { lanceur } from './systeme/demarrage.js'

const { port } = lireConfig()
const page = process.argv.find((a) => a.startsWith('#')) ?? ''
const adresse = `http://127.0.0.1:${port}/${page}`

if (!(await portOuvert(port))) {
  const { exe, args } = lanceur()
  detacher(exe, args, { cwd: INSTALLEE ? BASE : RACINE })
  await attendre(() => portOuvert(port), 20000, 300)
}

const edge = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles].filter(Boolean).map((d) => join(d, 'Microsoft', 'Edge', 'Application', 'msedge.exe')).find(existsSync)
if (edge) detacher(edge, [`--app=${adresse}`, '--window-size=1360,900'])
else detacher(join(process.env.SystemRoot ?? 'C:\\Windows', 'explorer.exe'), [adresse])
setTimeout(() => process.exit(0), 500)
