// Affiche le code de connexion des autres appareils, sur un serveur sans écran :
//   docker compose exec seance node serveur/docker/code.js
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DONNEES } from '../config.js'

let acces = {}
try {
  acces = JSON.parse(readFileSync(join(DONNEES, 'acces.json'), 'utf8'))
} catch {
  // jamais activé
}
console.log(acces.actif ? `Code : ${acces.code.slice(0, 4)} ${acces.code.slice(4)}` : 'L’accès des autres appareils est coupé. Active-le dans Paramètres, partie Réseau et appareils, ou avec SEANCE_ACCES_RESEAU=1 dans .env.')
