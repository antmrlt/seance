// Comment Séance se lance : sans fenêtre, avec Windows si on veut, et relancée après une mise à jour.
import { spawn } from 'node:child_process'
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

/**
 * Lance le serveur : lancer.cmd une fois installée (il applique les mises à jour en attente), sinon node directement.
 * Détaché, cmd n'aurait pas de console et node en ouvrirait une visible. Ici, un premier cmd reçoit une console
 * cachée et la laisse au second, qui lui survit (« start /b »). Se termine quand le second est parti.
 */
export function lancerSeance(...args) {
  if (!INSTALLEE) {
    detacher(process.execPath, [INDEX, ...args], { cwd: RACINE })
    return Promise.resolve()
  }
  const ligne = `"start "" /b cmd.exe /d /s /c ""${LANCER}" ${args.join(' ')}""`
  return new Promise((ok) => {
    const p = spawn(process.env.ComSpec ?? 'cmd.exe', ['/d', '/s', '/c', ligne], { cwd: BASE, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true })
    p.on('error', ok)
    p.on('exit', ok)
  })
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
  void lancerSeance('--relance').then(() => setTimeout(() => process.exit(0), 300))
}
