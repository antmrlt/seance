import { appendFileSync, mkdirSync } from 'node:fs'
import { basename, join } from 'node:path'
import { creerAcces } from './acces.js'
import { creerApplication } from './application.js'
import { DONNEES, lireConfig } from './config.js'
import { creerServeur } from './http.js'
import { surveiller } from './notifications.js'
import { creerQb } from './qbittorrent.js'
import { creerNom } from './nom.js'
import { creerCoffre } from './secret.js'
import { creerSysteme } from './systeme/systeme.js'

// Séance tourne sans fenêtre : une panne laisse sa trace dans donnees/seance.log.
process.on('uncaughtException', (e) => {
  mkdirSync(DONNEES, { recursive: true })
  appendFileSync(join(DONNEES, 'seance.log'), `${new Date().toISOString()} ${e.stack ?? e}\n`)
  process.exit(1)
})

const config = lireConfig()
const qb = creerQb(config.qbittorrent, creerCoffre(join(DONNEES, 'qbittorrent.secret')))
const systeme = creerSysteme({ config, donnees: DONNEES, qb, coffre: creerCoffre(join(DONNEES, 'identifiants.secret')) })
const acces = creerAcces({ donnees: DONNEES, port: config.portTelephone, portCourt: 80, annonce: creerNom() })
const application = creerApplication({ ...config, donnees: DONNEES }, qb, systeme, acces)

surveiller(application.journal, async (e) => {
  if (e.serieId) {
    const s = (await application.series().catch(() => [])).find((x) => x.id === e.serieId)
    return s?.title ?? basename(e.fichier ?? 'Épisode')
  }
  const m = (await application.films().catch(() => [])).find((x) => x.id === e.filmId)
  return m?.title ?? basename(e.fichier ?? 'Film')
})

// Après une mise à jour, la nouvelle copie attend que l'ancienne libère le port.
const relance = process.argv.includes('--relance')
const debut = Date.now()
const serveur = creerServeur(application)
serveur.on('error', (e) => {
  if (e.code !== 'EADDRINUSE') throw e
  if (relance && Date.now() - debut < 20000) return void setTimeout(() => serveur.listen(config.port, '127.0.0.1'), 500)
  // Déjà lancée : la deuxième copie s'arrête sans bruit.
  process.exit(0)
})
serveur.on('listening', () => {
  console.log(`Séance : http://127.0.0.1:${config.port}`)
  // Les programmes qui doivent rester lancés démarrent avec Séance, et sont relancés s'ils s'arrêtent.
  systeme.surveiller()
  // Le téléphone, si l'accès est activé. Un port pris n'empêche pas Séance de tourner sur le PC.
  acces.demarrer(application).catch((e) => appendFileSync(join(DONNEES, 'seance.log'), `${new Date().toISOString()} téléphone : ${e.message}\n`))
})
serveur.listen(config.port, '127.0.0.1')
