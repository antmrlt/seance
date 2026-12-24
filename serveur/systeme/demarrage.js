// Comment Séance se lance : sans fenêtre, avec Windows si on veut, et relancée après une mise à jour.
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { BASE, INSTALLEE, RACINE } from '../config.js'
import { detacher, powershell } from './commandes.js'

const APPDATA = process.env.APPDATA ?? join(process.env.USERPROFILE ?? 'C:\\Users\\Default', 'AppData', 'Roaming')
const SYSTEME = process.env.SystemRoot ?? 'C:\\Windows'
export const DEMARRAGE = join(APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup')
export const RACCOURCI = join(DEMARRAGE, 'Seance.lnk')
export const ICONE = join(RACINE, 'installation', 'seance.ico')
const CONHOST = join(SYSTEME, 'System32', 'conhost.exe')
const LANCER = join(BASE, 'lancer.cmd')
const INDEX = join(RACINE, 'serveur', 'index.js')

/** Ce qui lance le serveur : lancer.cmd une fois installée (il applique les mises à jour en attente), sinon node directement. */
export function lanceur(...args) {
  return INSTALLEE ? { exe: process.env.ComSpec ?? 'cmd.exe', args: ['/d', '/c', LANCER, ...args] } : { exe: process.execPath, args: [INDEX, ...args] }
}

/** conhost --headless : une console invisible, pour que rien ne s'affiche au démarrage. */
export function cibleRaccourci() {
  return INSTALLEE
    ? { cible: CONHOST, arguments: `--headless cmd.exe /d /c "${LANCER}"`, dossier: BASE }
    : { cible: CONHOST, arguments: `--headless "${process.execPath}" "${INDEX}"`, dossier: RACINE }
}

export async function creerRaccourci(chemin, { cible, arguments: args = '', dossier = '', icone = '', fenetre = 1 }) {
  const script = '$a=[Console]::In.ReadToEnd()|ConvertFrom-Json;$r=(New-Object -ComObject WScript.Shell).CreateShortcut($a.chemin);$r.TargetPath=$a.cible;$r.Arguments=$a.args;$r.WorkingDirectory=$a.dossier;$r.WindowStyle=$a.fenetre;if($a.icone){$r.IconLocation=$a.icone};$r.Save()'
  await powershell(script, { entree: JSON.stringify({ chemin, cible, args, dossier, icone, fenetre }) })
}

export const avecWindows = () => existsSync(RACCOURCI)

export async function reglerAvecWindows(oui) {
  if (oui) await creerRaccourci(RACCOURCI, { ...cibleRaccourci(), icone: ICONE })
  else rmSync(RACCOURCI, { force: true })
}

/** Relance Séance : une nouvelle copie attend que celle-ci libère le port, puis prend la suite. */
export function relancerSeance() {
  const { exe, args } = lanceur('--relance')
  detacher(exe, args, { cwd: INSTALLEE ? BASE : RACINE })
  setTimeout(() => process.exit(0), 300)
}
