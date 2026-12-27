// Prévient quand un film est prêt : suit le journal du script de sous-titres, même fenêtre fermée.
import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'

// Titre et texte passent par l'environnement, jamais dans la commande.
const SCRIPT = `
[void][Windows.UI.Notifications.ToastNotificationManager,Windows.UI.Notifications,ContentType=WindowsRuntime]
$x=[Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent('ToastText02')
$t=$x.GetElementsByTagName('text')
[void]$t.Item(0).AppendChild($x.CreateTextNode($env:SEANCE_TITRE))
[void]$t.Item(1).AppendChild($x.CreateTextNode($env:SEANCE_TEXTE))
$id='{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe'
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($id).Show([Windows.UI.Notifications.ToastNotification]::new($x))`

export function notifier(titre, texte) {
  spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', SCRIPT], {
    windowsHide: true,
    stdio: 'ignore',
    env: { ...process.env, SEANCE_TITRE: titre, SEANCE_TEXTE: texte }
  }).on('error', () => {})
}

export function texteDe(e) {
  if (e.choix) return { merged: 'Les pistes que tu as choisies sont en place.', error: 'Les pistes n’ont pas pu être changées. Le film est resté comme avant.' }[e.etat] ?? ''
  if (e.etat === 'merged') return `Prêt, avec sous-titres (${Math.round((e.synchro ?? 0) * 100)} % calés sur la voix).`
  if (e.etat === 'nothing') return 'Prêt, déjà sous-titré.'
  if (e.etat === 'not-found') return 'Prêt, sans sous-titres : aucun n’était assez bien synchronisé.'
  if (e.etat === 'error') return 'Prêt, mais les sous-titres n’ont pas pu être ajoutés.'
  return ''
}

/** Vérifie le journal toutes les 5 s et signale les lignes nouvelles. */
export function surveiller(journal, titreDe, envoyer = notifier, ms = 5000) {
  const lire = async () => (await readFile(journal, 'utf8').catch(() => '')).split('\n').slice(0, -1)
  let vues = null
  const passe = async () => {
    const lignes = await lire()
    const nouvelles = vues === null ? [] : lignes.slice(vues)
    vues = lignes.length
    for (const l of nouvelles) {
      let e
      try {
        e = JSON.parse(l)
      } catch {
        continue
      }
      const texte = texteDe(e)
      if (texte) envoyer(await titreDe(e), texte)
    }
  }
  const premiere = passe()
  const minuteur = setInterval(() => void passe(), ms)
  minuteur.unref()
  return { passe, premiere, arreter: () => clearInterval(minuteur) }
}
