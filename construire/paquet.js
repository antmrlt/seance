// Fabrique le paquet d'installation, à copier sur n'importe quel Windows 10 ou 11 (64 bits) :
//   dist/Seance-<version>.zip  « Installer Seance.cmd » + le dossier seance\
//   dist/Seance-<version>.exe  le même zip dans un exécutable qui s'extrait et lance l'installation (IExpress, fourni avec Windows)
// npm run paquet  (recompile l'interface d'abord)
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'

const racine = join(import.meta.dirname, '..')
const { version } = JSON.parse(readFileSync(join(racine, 'package.json'), 'utf8'))
const dist = join(racine, 'dist')
const scene = join(dist, 'Seance')
const seance = join(scene, 'seance')
const systeme = process.env.SystemRoot ?? 'C:\\Windows'

rmSync(dist, { recursive: true, force: true })
mkdirSync(seance, { recursive: true })

// ---- le contenu : seulement ce qui sert à faire tourner Séance ----
for (const d of ['serveur', 'interface', 'outils', 'installation']) cpSync(join(racine, d), join(seance, d), { recursive: true, filter: (f) => !/[\\/]node_modules([\\/]|$)/.test(f) })
for (const f of ['package.json', 'README.md', 'LICENSE']) cpSync(join(racine, f), join(seance, f))
if (!existsSync(join(seance, 'interface', 'index.html'))) throw new Error('Interface absente : lance npm run build.')

/** Windows lit ces fichiers : .ps1 en UTF-8 avec BOM (PowerShell 5.1), .cmd en ASCII avec CRLF. */
function normaliser(dossier) {
  for (const e of readdirSync(dossier, { withFileTypes: true })) {
    const f = join(dossier, e.name)
    if (e.isDirectory()) normaliser(f)
    else if (/\.(ps1|cmd)$/i.test(e.name)) {
      const t = readFileSync(f, 'utf8').replace(/^\uFEFF/, '').replace(/\r?\n/g, '\r\n')
      if (e.name.endsWith('.cmd') && /[^\x00-\x7f]/.test(t)) throw new Error(`${relative(racine, f)} contient des accents : cmd les lirait mal.`)
      writeFileSync(f, (e.name.endsWith('.ps1') ? '\uFEFF' : '') + t)
    }
  }
}
writeFileSync(join(scene, 'Installer Seance.cmd'), [
  '@echo off',
  'rem Installe ou met a jour Seance pour ce compte Windows (aucun droit d\'administrateur pour Seance elle-meme).',
  'rem Options : -Media D:\\Media  pour ranger films et series ailleurs que dans C:\\Media.',
  'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0seance\\installation\\installer.ps1" %*',
  'if errorlevel 1 pause',
  ''
].join('\n'))
normaliser(scene)

// ---- le zip ----
const tar = join(systeme, 'System32', 'tar.exe')
const zip = join(dist, `Seance-${version}.zip`)
execFileSync(tar, ['-a', '-c', '-f', zip, '-C', scene, 'Installer Seance.cmd', 'seance'])
console.log(`${relative(racine, zip)}  ${(statSync(zip).size / 1024 ** 2).toFixed(1)} Mo`)

// ---- l'exécutable (IExpress) ----
const iexpress = join(systeme, 'System32', 'iexpress.exe')
if (!existsSync(iexpress)) {
  console.log('IExpress absent : seul le zip est fabriqué.')
} else {
  const travail = join(dist, 'iexpress')
  mkdirSync(travail)
  cpSync(zip, join(travail, 'seance.zip'))
  writeFileSync(join(travail, 'extraire.cmd'), [
    '@echo off',
    'rem Extrait le paquet dans le dossier temporaire, puis lance l\'installation.',
    'set "D=%TEMP%\\seance-installation"',
    'if exist "%D%" rmdir /s /q "%D%"',
    'mkdir "%D%"',
    'tar -xf "%~dp0seance.zip" -C "%D%" || powershell -NoProfile -Command "Expand-Archive -LiteralPath \'%~dp0seance.zip\' -DestinationPath \'%D%\' -Force"',
    'call "%D%\\Installer Seance.cmd"',
    ''
  ].join('\r\n'))
  // Le nom ne contient ni « install » ni « setup » : Windows ne demande pas de droits d'administrateur au lancement.
  const exe = join(dist, `Seance-${version}.exe`)
  const sed = join(travail, 'seance.sed')
  writeFileSync(sed, [
    '[Version]', 'Class=IEXPRESS', 'SEDVersion=3',
    '[Options]', 'PackagePurpose=InstallApp', 'ShowInstallProgramWindow=0', 'HideExtractAnimation=1', 'UseLongFileName=1', 'InsideCompressed=0',
    'CAB_FixedSize=0', 'CAB_ResvCodeSigning=0', 'RebootMode=N', 'InstallPrompt=%InstallPrompt%', 'DisplayLicense=%DisplayLicense%',
    'FinishMessage=%FinishMessage%', 'TargetName=%TargetName%', 'FriendlyName=%FriendlyName%', 'AppLaunched=%AppLaunched%',
    'PostInstallCmd=%PostInstallCmd%', 'AdminQuietInstCmd=%AdminQuietInstCmd%', 'UserQuietInstCmd=%UserQuietInstCmd%', 'SourceFiles=SourceFiles',
    '[Strings]', 'InstallPrompt=', 'DisplayLicense=', 'FinishMessage=', `TargetName=${exe}`, 'FriendlyName=Seance',
    'AppLaunched=cmd.exe /d /c extraire.cmd', 'PostInstallCmd=<None>', 'AdminQuietInstCmd=', 'UserQuietInstCmd=',
    'FILE0="seance.zip"', 'FILE1="extraire.cmd"',
    '[SourceFiles]', `SourceFiles0=${travail}\\`,
    '[SourceFiles0]', '%FILE0%=', '%FILE1%=', ''
  ].join('\r\n'))
  try {
    execFileSync(iexpress, ['/N', '/Q', sed], { stdio: 'ignore', timeout: 120000 })
  } catch {
    // IExpress renvoie parfois un code non nul alors que l'exécutable est fait : on regarde le résultat.
  }
  if (existsSync(exe)) console.log(`${relative(racine, exe)}  ${(statSync(exe).size / 1024 ** 2).toFixed(1)} Mo`)
  else console.log('IExpress n’a pas fabriqué l’exécutable : seul le zip est disponible.')
  rmSync(travail, { recursive: true, force: true })
}
