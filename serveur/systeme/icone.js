// L'icône de Séance à côté de l'horloge : ouvrir la page, ou tout fermer. Dessinée par installation/icone.ps1.
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { RACINE } from '../config.js'

const COMMANDE = ['powershell.exe', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-STA', '-File', join(RACINE, 'installation', 'icone.ps1')]

/**
 * @param ouvrir      ouvre la page de Séance
 * @param fermer      ferme tout ; si elle échoue, sa raison s'affiche à côté de l'icône et Séance continue
 * @param journaliser reçoit ce qui a empêché l'icône de s'afficher : Séance marche sans elle
 */
export function montrerIcone({ ouvrir, fermer, journaliser = () => {}, commande: [exe, ...args] = COMMANDE }) {
  const p = spawn(exe, args, { windowsHide: true })
  let erreur = ''
  p.on('error', (e) => journaliser(`icône : ${e.message}`))
  p.stdin.on('error', () => {})
  p.stderr.on('data', (d) => (erreur += d))
  p.on('close', (code) => code && journaliser(`icône : ${erreur.trim() || `code ${code}`}`))
  createInterface({ input: p.stdout }).on('line', async (choix) => {
    try {
      if (choix === 'ouvrir') await ouvrir()
      else if (choix === 'fermer') await fermer()
    } catch (e) {
      p.stdin.write(`${e.message.replace(/\s+/g, ' ')}\n`)
    }
  })
  return p
}
