// Garde l'identifiant de qBittorrent chiffré par Windows (DPAPI) : seul ce compte Windows peut le relire.
import { spawn } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

function dpapi(sens, base64) {
  const script = `$ErrorActionPreference='Stop';Add-Type -AssemblyName System.Security;$b=[Convert]::FromBase64String([Console]::In.ReadToEnd());[Console]::Out.Write([Convert]::ToBase64String([Security.Cryptography.ProtectedData]::${sens}($b,$null,'CurrentUser')))`
  return new Promise((ok, non) => {
    const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true })
    let out = ''
    p.stdout.on('data', (d) => (out += d))
    p.on('error', non)
    p.on('close', (c) => (c === 0 ? ok(out.trim()) : non(new Error('Chiffrement Windows indisponible.'))))
    p.stdin.end(base64)
  })
}

export function creerCoffre(fichier) {
  return {
    async lire() {
      if (!existsSync(fichier)) return null
      try {
        return JSON.parse(Buffer.from(await dpapi('Unprotect', readFileSync(fichier, 'utf8')), 'base64').toString('utf8'))
      } catch {
        return null
      }
    },
    async ecrire(valeur) {
      const chiffre = await dpapi('Protect', Buffer.from(JSON.stringify(valeur)).toString('base64'))
      mkdirSync(dirname(fichier), { recursive: true })
      writeFileSync(fichier, chiffre)
    },
    oublier: () => rmSync(fichier, { force: true })
  }
}

/** En Docker, pas de chiffrement Windows : le fichier reste dans le volume de Séance, lisible par son seul utilisateur. */
export function creerCoffreFichier(fichier) {
  return {
    async lire() {
      try {
        return JSON.parse(readFileSync(fichier, 'utf8'))
      } catch {
        return null
      }
    },
    async ecrire(valeur) {
      mkdirSync(dirname(fichier), { recursive: true })
      writeFileSync(fichier, JSON.stringify(valeur), { mode: 0o600 })
      chmodSync(fichier, 0o600)
    },
    oublier: () => rmSync(fichier, { force: true })
  }
}
