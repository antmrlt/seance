// Le compte, depuis la machine où tourne Séance. Avoir la main dessus suffit : c'est aussi ce qui protège ses données.
//   Docker  : docker compose exec seance node serveur/compte/secours.js [effacer]
//   Windows : "%LOCALAPPDATA%\Seance\node\node.exe" "%LOCALAPPDATA%\Seance\app\serveur\compte\secours.js" [effacer]
import { DONNEES } from '../config.js'
import { creerCompte } from './compte.js'

const exigerCode = process.env.SEANCE_DOCKER === '1'
const compte = creerCompte({ donnees: DONNEES, exigerCode })
const existe = () => {
  try {
    return compte.existe()
  } catch (e) {
    console.log(e.message)
    return true
  }
}

if (process.argv[2] === 'effacer') {
  compte.effacer()
  console.log('Compte effacé : mot de passe, codes, clés d’accès et appareils connectés. Tes films et tes réglages n’ont pas bougé.')
}
if (existe()) console.log('Le compte existe. Pour repartir de zéro si tu as tout perdu, ajoute : effacer')
else if (exigerCode) console.log(`Code d’installation : ${compte.codeInstallation()}\nOuvre Séance et saisis-le pour créer ton compte.`)
else console.log('Pas de compte. Ouvre Séance sur ce PC pour en créer un.')
