// Séance en conteneur (docker compose). Même application que sous Windows, sans rien de ce qui appartient à
// Windows : ni gestion des programmes, ni DPAPI, ni pare-feu, ni notifications.
// Trois ports : le principal, que Docker ne publie que sur 127.0.0.1 de l'hôte ; celui du relais HTTPS, quand Séance
// est ouverte à Internet ; et celui des autres appareils du réseau local, qui demande un code, quand on l'active.
// Les deux premiers demandent le compte.
import { mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { creerAcces } from '../acces.js'
import { creerApplication } from '../application.js'
import { creerArr } from '../arr.js'
import { creerCompte } from '../compte/compte.js'
import { DONNEES, lireConfig } from '../config.js'
import { creerServeur } from '../http.js'
import { creerQb } from '../qbittorrent.js'
import { creerCoffreFichier } from '../secret.js'
import { creerImports } from './imports.js'
import { hoteTelephone, porteLocale } from './portes.js'
import { creerSystemeDocker } from './systeme.js'

const config = lireConfig()
if (!config.docker) throw new Error('Ce point d’entrée est réservé à Docker (SEANCE_DOCKER=1). Sous Windows : serveur/index.js.')

// Le script des sous-titres, lancé à part, doit savoir où écrire et où sont Radarr et Sonarr.
Object.assign(process.env, {
  SEANCE_OUTILS: config.outils,
  SEANCE_RADARR: config.radarr,
  SEANCE_SONARR: config.sonarr,
  SEANCE_CONFIG_RADARR: config.configRadarr,
  SEANCE_CONFIG_SONARR: config.configSonarr
})
mkdirSync(config.outils, { recursive: true })
// Un verrou laissé par le conteneur précédent porterait un numéro de processus réutilisé.
rmSync(join(config.outils, 'sous-titres.lock'), { force: true })

const qb = creerQb(config.qbittorrent, creerCoffreFichier(join(DONNEES, 'qbittorrent.secret')))
const systeme = creerSystemeDocker({ config, donnees: DONNEES, qb, coffre: creerCoffreFichier(join(DONNEES, 'identifiants.secret')) })
const { adresses, sources, accesReseau, domaine, port: portPublic, portTelephone } = config.docker
/** Le port que le relais joint, sur leur réseau à eux. Jamais publié. */
const PORT_RELAIS = 7912
// Ouverte à Internet, Séance n'a qu'une sorte d'entrée : un code à 8 chiffres sans chiffrement n'y a pas sa place.
const acces = domaine ? null : creerAcces({
  donnees: DONNEES,
  port: config.portTelephone,
  portPublic: portTelephone,
  // Ni pare-feu ni type de réseau à demander à Windows.
  reseau: { regleOuverte: async () => true, ouvrir: async () => {}, profils: async () => adresses.map((ip) => ({ ip, public: false })) },
  adresses: () => adresses,
  hoteAdmis: hoteTelephone({ portPublic: portTelephone, adresses })
})
const imports = creerImports({
  donnees: DONNEES,
  script: config.scriptSousTitres,
  sources: {
    radarr: creerArr('Radarr', `${config.radarr}/api/v3`, config.configRadarr),
    sonarr: creerArr('Sonarr', `${config.sonarr}/api/v3`, config.configSonarr)
  }
})
const application = creerApplication(Object.assign(config, { donnees: DONNEES }), qb, systeme, acces, imports)

const compte = creerCompte({ donnees: DONNEES, exigerCode: true, appareilPossible: true, dire: (m) => console.log(m) })
const serveur = creerServeur(application, { compte, admet: porteLocale({ port: config.port, portPublic, sources }) })
if (domaine) creerServeur(application, { compte, domaine }).listen(PORT_RELAIS, '0.0.0.0', () => console.log(`Séance : https://${domaine}`))
serveur.listen(config.port, '0.0.0.0', async () => {
  console.log(`Séance : http://127.0.0.1:${portPublic}`)
  compte.demarrer()
  void systeme.surveiller()
  imports.surveiller()
  application.titres.surveiller()
  application.menage.surveiller()
  application.decouverte.surveiller()
  application.demandes.surveiller()
  if (!acces) {
    if (accesReseau) console.log('SEANCE_ACCES_RESEAU est ignoré : avec SEANCE_DOMAINE, on entre par le compte.')
    return
  }
  try {
    await acces.demarrer(application, compte)
    // Serveur sans écran : l'accès s'active depuis .env, et le code se lit avec serveur/docker/code.js.
    if (accesReseau) {
      await acces.routes['PUT acces'](null, { actif: true })
      console.log(`Accès des autres appareils activé, port ${portTelephone}. Code : docker compose exec seance node serveur/docker/code.js`)
    }
  } catch (e) {
    console.error(`Accès des autres appareils : ${e.message}`)
  }
})

for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => process.exit(0))
