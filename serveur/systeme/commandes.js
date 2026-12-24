// Ce que Séance demande à Windows : lancer un programme, lister ceux qui tournent, télécharger, décompresser, élever.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createWriteStream, existsSync, mkdirSync, rmSync, statSync } from 'node:fs'
import { connect } from 'node:net'
import { dirname, join } from 'node:path'
import { Erreur } from '../arr.js'

const SYSTEME = process.env.SystemRoot ?? 'C:\\Windows'
export const pause = (ms) => new Promise((ok) => setTimeout(ok, ms))

/** Lance et attend. Ne rejette jamais pour un code de sortie : c'est à l'appelant d'en juger. */
export function executer(exe, args = [], { delai = 120000, entree, env, cwd, verbatim = false } = {}) {
  return new Promise((ok, non) => {
    const p = spawn(exe, args, { windowsHide: true, env: env ? { ...process.env, ...env } : process.env, cwd, windowsVerbatimArguments: verbatim })
    let sortie = ''
    let erreur = ''
    const minuteur = setTimeout(() => p.kill(), delai)
    p.stdout.on('data', (d) => (sortie += d))
    p.stderr.on('data', (d) => (erreur += d))
    p.on('error', (e) => {
      clearTimeout(minuteur)
      non(e)
    })
    p.on('close', (code) => {
      clearTimeout(minuteur)
      ok({ code, sortie, erreur })
    })
    p.stdin.end(entree ?? '')
  })
}

/** Un programme qui continue de tourner quand Séance s'arrête. */
export function detacher(exe, args = [], options = {}) {
  const p = spawn(exe, args, { detached: true, stdio: 'ignore', windowsHide: true, ...options })
  p.on('error', () => {})
  p.unref()
  return p
}

/** Windows PowerShell 5.1, présent sur tous les Windows. Les données passent par l'entrée standard, en UTF-8. */
export async function powershell(script, { entree = '', delai = 120000, env } = {}) {
  const prefixe = '$ErrorActionPreference="Stop";[Console]::InputEncoding=[Text.Encoding]::UTF8;[Console]::OutputEncoding=[Text.Encoding]::UTF8;'
  const r = await executer('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', prefixe + script], { entree, delai, env })
  if (r.code !== 0) throw Object.assign(new Error(r.erreur.trim().split('\n')[0] || `PowerShell : code ${r.code}`), { code: r.code })
  return r.sortie.trim()
}

/** Noms des programmes en cours (en minuscules) → leurs numéros de processus. */
export async function processus() {
  const r = await executer(join(SYSTEME, 'System32', 'tasklist.exe'), ['/FO', 'CSV', '/NH'], { delai: 15000 })
  const liste = new Map()
  for (const ligne of r.sortie.split(/\r?\n/)) {
    const m = /^"([^"]+)","(\d+)"/.exec(ligne)
    if (!m) continue
    const nom = m[1].toLowerCase()
    liste.set(nom, [...(liste.get(nom) ?? []), Number(m[2])])
  }
  return liste
}

export async function tuer(image, force = false) {
  await executer(join(SYSTEME, 'System32', 'taskkill.exe'), ['/IM', image, ...(force ? ['/F'] : [])], { delai: 20000 })
}

export function portOuvert(port, delai = 800) {
  return new Promise((ok) => {
    const s = connect({ port, host: '127.0.0.1' })
    const fin = (v) => {
      s.destroy()
      ok(v)
    }
    s.setTimeout(delai, () => fin(false))
    s.once('connect', () => fin(true))
    s.once('error', () => fin(false))
  })
}

/** Répète jusqu'à ce que la condition soit vraie, ou renvoie false au bout du délai. */
export async function attendre(condition, delai = 60000, pas = 1000) {
  const fin = Date.now() + delai
  for (;;) {
    try {
      if (await condition()) return true
    } catch {
      // pas encore
    }
    if (Date.now() >= fin) return false
    await pause(pas)
  }
}

/** Version d'un ou plusieurs exécutables, lue dans leurs propriétés. Gardée tant que le fichier ne change pas. */
const versionsConnues = new Map()
export async function versionsFichiers(chemins) {
  const cle = (c) => {
    try {
      return `${c}|${statSync(c).mtimeMs}`
    } catch {
      return null
    }
  }
  const manquants = chemins.filter((c) => cle(c) && !versionsConnues.has(cle(c)))
  if (manquants.length) {
    const script = '$l=[Console]::In.ReadToEnd()|ConvertFrom-Json;$r=@{};foreach($c in $l){$v=(Get-Item -LiteralPath $c).VersionInfo;$r[$c]="$($v.ProductVersion)|$($v.FileVersion)"};[Console]::Out.Write(($r|ConvertTo-Json -Compress))'
    try {
      const r = JSON.parse((await powershell(script, { entree: JSON.stringify(manquants), delai: 30000 })) || '{}')
      for (const c of manquants) versionsConnues.set(cle(c), normaliser(...String(r[c] ?? '').split('|')))
    } catch {
      // version inconnue : le programme reste utilisable
    }
  }
  return Object.fromEntries(chemins.map((c) => [c, versionsConnues.get(cle(c)) ?? null]))
}

/** « v4.6.3 », « 7.1.2.11103+abc » → « 4.6.3 », « 7.1.2.11103 ». */
export function normaliser(...candidats) {
  for (const c of candidats) {
    const m = /\d+(?:\.\d+)+/.exec(c ?? '')
    if (m) return m[0]
  }
  return null
}

/** Compare deux versions pointées : négatif si a est plus ancienne. Les zéros de fin ne comptent pas (5.3.0 = 5.3). */
export function comparer(a, b) {
  const x = String(a ?? '').split('.').map(Number)
  const y = String(b ?? '').split('.').map(Number)
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0)
    if (d) return d
  }
  return 0
}

/** Télécharge en suivant la progression ; vérifie l'empreinte si on la connaît. */
export async function telecharger(url, fichier, { progression, sha256 } = {}) {
  mkdirSync(dirname(fichier), { recursive: true })
  let r
  try {
    r = await fetch(url, { headers: { 'User-Agent': 'Seance' }, redirect: 'follow', signal: AbortSignal.timeout(30 * 60000) })
  } catch {
    throw new Erreur(`Téléchargement impossible : ${new URL(url).host} ne répond pas.`)
  }
  if (!r.ok || !r.body) throw new Erreur(`Téléchargement impossible : ${new URL(url).host} répond ${r.status}.`)
  const total = Number(r.headers.get('content-length')) || 0
  const empreinte = createHash('sha256')
  const flux = createWriteStream(fichier)
  let recu = 0
  let dernier = 0
  try {
    for await (const morceau of r.body) {
      empreinte.update(morceau)
      recu += morceau.length
      if (!flux.write(morceau)) await new Promise((ok) => flux.once('drain', ok))
      if (progression && Date.now() - dernier > 300) {
        dernier = Date.now()
        progression(recu, total)
      }
    }
  } finally {
    await new Promise((ok) => flux.end(ok))
  }
  if (sha256 && empreinte.digest('hex') !== sha256.toLowerCase()) {
    rmSync(fichier, { force: true })
    throw new Erreur('Le fichier téléchargé est abîmé (empreinte différente). Réessaie.')
  }
  return fichier
}

/** tar.exe (Windows 10 et plus) lit les zip ; sinon PowerShell s'en charge, plus lentement. */
export async function extraireZip(zip, dossier) {
  rmSync(dossier, { recursive: true, force: true })
  mkdirSync(dossier, { recursive: true })
  const tar = join(SYSTEME, 'System32', 'tar.exe')
  if (existsSync(tar)) {
    const r = await executer(tar, ['-xf', zip, '-C', dossier], { delai: 600000 })
    if (r.code === 0) return dossier
  }
  await powershell('$a=[Console]::In.ReadToEnd()|ConvertFrom-Json;Expand-Archive -LiteralPath $a[0] -DestinationPath $a[1] -Force', { entree: JSON.stringify([zip, dossier]), delai: 600000 })
  return dossier
}

/** Guillemets à la manière de Windows, pour une ligne de commande passée telle quelle. */
export function citer(a) {
  if (a && !/[\s"]/.test(a)) return a
  return `"${a.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')}"`
}

/** Lance avec les droits d'administrateur : Windows demande l'autorisation. Renvoie le code de sortie. */
export async function eleve(exe, args = []) {
  const ligne = args.map(citer).join(' ')
  // Process.Start plutôt que Start-Process : sous PowerShell 5.1, un refus y donne toujours le code Windows 1223.
  const script = "[Console]::OutputEncoding=[Text.Encoding]::UTF8;$a=[Console]::In.ReadToEnd()|ConvertFrom-Json;$i=New-Object Diagnostics.ProcessStartInfo $a.exe;$i.Verb='runas';$i.UseShellExecute=$true;if($a.ligne){$i.Arguments=$a.ligne};try{$p=[Diagnostics.Process]::Start($i)}catch{$e=$_.Exception;while($e){if($e.NativeErrorCode -eq 1223){exit 1223};$e=$e.InnerException};$m=if($_.Exception.InnerException){$_.Exception.InnerException.Message}else{$_.Exception.Message};[Console]::Error.WriteLine($m);exit 1};$p.WaitForExit();exit $p.ExitCode"
  const r = await executer('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], { entree: JSON.stringify({ exe, ligne }), delai: 30 * 60000 })
  if (r.code === 1223) throw new Erreur('Windows n’a pas reçu l’autorisation. Réessaie et réponds « Oui ».', 400)
  // Le programme n'a pas pu être lancé (et non : il s'est lancé puis a échoué) : on dit pourquoi.
  if (r.code !== 0 && r.erreur.trim()) throw new Erreur(`Windows n’a pas pu lancer le programme en administrateur : ${r.erreur.trim()}`)
  return r.code
}

export const commandes = { executer, detacher, powershell, processus, tuer, portOuvert, attendre, versionsFichiers, telecharger, extraireZip, eleve, pause }
