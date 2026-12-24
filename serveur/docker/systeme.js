// La place de serveur/systeme en conteneur : Docker installe, lance et met à jour les programmes, Séance les
// relie entre eux et dit s'ils répondent.
import { existsSync } from 'node:fs'
import { creerArr, Erreur } from '../arr.js'
import { cleApi, VERSION } from '../config.js'
import { attendre } from '../systeme/commandes.js'
import { nouveauMotDePasse, relierProwlarr, relierRadarr, relierSonarr } from '../systeme/liaison.js'
import { creerTaches } from '../systeme/taches.js'

const PAR_DOCKER = 'En Docker, les programmes se gèrent avec docker compose (voir le README).'

/**
 * Un mot de passe demandé à tout le monde. Sous Windows il ne l'est pas depuis le PC ; ici « les adresses locales »
 * couvriraient tout le réseau Docker, et le réseau local si le port était publié.
 */
export async function exigerConnexion(app, nom, garderIdentifiant) {
  const h = await app('GET', 'config/host')
  if (h.authenticationMethod && h.authenticationMethod !== 'none') return false
  const id = { utilisateur: 'admin', motDePasse: nouveauMotDePasse() }
  // Enregistré avant d'être appliqué : un mot de passe en place n'est jamais perdu.
  await garderIdentifiant(nom, id)
  await app('PUT', `config/host/${h.id}`, { ...h, authenticationMethod: 'forms', authenticationRequired: 'enabled', username: id.utilisateur, password: id.motDePasse, passwordConfirmation: id.motDePasse })
  return true
}

export function creerSystemeDocker({ config, donnees, qb, coffre, delai = 300000, intervalle = 3000 }) {
  const taches = creerTaches((texte) => console.log(texte))
  const arr = (nom, titre, api, role) => ({ nom, titre, role, adresse: config[nom], fichierConfig: config[`config${titre}`], client: creerArr(titre, `${config[nom]}/api/${api}`, config[`config${titre}`]) })
  const prowlarr = arr('prowlarr', 'Prowlarr', 'v1', 'Cherche dans les sources')
  const radarr = arr('radarr', 'Radarr', 'v3', 'Trouve, range et renomme les films')
  const sonarr = arr('sonarr', 'Sonarr', 'v3', 'Trouve, range et renomme les séries')
  const qbS = { nom: 'qbittorrent', titre: 'qBittorrent', role: 'Télécharge les versions choisies', adresse: config.qbittorrent }
  const services = [qbS, prowlarr, radarr, sonarr]
  const page = (s) => config.docker.pages[s.nom]

  async function identifiants() {
    return (await coffre.lire()) ?? {}
  }
  async function garderIdentifiant(nom, id) {
    await coffre.ecrire({ ...(await identifiants()), [nom]: { utilisateur: id.utilisateur, motDePasse: id.motDePasse } })
  }

  // ---------- relier ----------
  const patienter = (f) => attendre(f, delai, intervalle)

  async function relierTout({ pas, note }) {
    const echecs = []
    let qbId = null
    try {
      await pas('qBittorrent prêt', async () => {
        if (!(await patienter(async () => (await qb.etat()) !== 'eteint'))) throw new Erreur('qBittorrent ne répond pas.')
        qbId = (await qb.identifiant()) ?? (await identifiants()).qBittorrent ?? null
        if (!qbId) return note('Connecte qBittorrent depuis les réglages, puis relance la liaison.')
        await qb.connecter(qbId)
        for (const c of [config.categorie, config.categorieSeries]) await qb.creerCategorie(c, `${config.media}/downloads`)
      })
    } catch (e) {
      qbId = null
      echecs.push(e.message)
    }
    const prets = []
    for (const s of [prowlarr, radarr, sonarr]) {
      try {
        await pas(`${s.titre} prêt`, async () => {
          // La clé API apparaît dans son dossier à son premier démarrage.
          if (!(await patienter(() => s.client('GET', 'system/status', undefined, 5000).then(() => true)))) throw new Erreur(`${s.titre} ne répond pas.`)
          await exigerConnexion(s.client, s.titre, garderIdentifiant)
        })
        prets.push(s)
      } catch (e) {
        echecs.push(e.message)
      }
    }
    const essayer = (texte, f) => pas(texte, f).catch((e) => echecs.push(e.message))
    const hote = new URL(config.qbittorrent)
    const reglage = { script: null, qb: { host: hote.hostname, port: Number(hote.port) || 80 } }
    if (prets.includes(radarr)) await essayer('Radarr relié aux dossiers et à qBittorrent', () => relierRadarr(radarr.client, config, qbId, reglage))
    if (prets.includes(sonarr)) await essayer('Sonarr relié aux dossiers et à qBittorrent', () => relierSonarr(sonarr.client, config, qbId, reglage))
    if (prets.includes(prowlarr)) {
      const apps = [radarr, sonarr].filter((s) => prets.includes(s)).map((s) => ({ nom: s.titre, base: s.adresse, prowlarr: prowlarr.adresse, cle: cleApi(s.fichierConfig) }))
      if (apps.length) await essayer('Prowlarr donne ses sources à Radarr et Sonarr', () => relierProwlarr(prowlarr.client, apps))
    }
    if (echecs.length) throw new Erreur(`Liaison incomplète : ${echecs.join(' ')}`)
  }

  const relier = () => taches.lancer('Liaison des programmes', relierTout)

  /** Au démarrage de la pile : relie, et recommence un peu plus tard si un programme n'était pas prêt. */
  async function surveiller(essais = 10, attente = 30000) {
    for (let i = 0; i < essais; i++) {
      if (!taches.occupee()) relier()
      await taches.attendre()
      if (!taches.etat().erreur) return
      await new Promise((ok) => setTimeout(ok, attente).unref())
    }
  }

  // ---------- ce que voit l'interface ----------
  async function etatDe(s) {
    let version = null
    let enMarche = false
    try {
      if (s === qbS) {
        enMarche = (await qb.etat()) !== 'eteint'
        version = await qb.version().catch(() => null)
      } else {
        version = (await s.client('GET', 'system/status', undefined, 4000)).version ?? null
        enMarche = true
      }
    } catch {
      // arrêté, ou pas encore prêt
    }
    return { nom: s.nom, titre: s.titre, role: s.role, installe: true, version, enMarche, auto: null, disponible: null, adresse: page(s) }
  }

  async function liste() {
    const programmes = await Promise.all(services.map(etatDe))
    const present = existsSync(config.scriptSousTitres)
    return {
      services: [...programmes, { nom: 'soustitres', titre: 'Sous-titres', role: 'Trouve, synchronise et intègre les sous-titres français (srtmerger)', installe: present, version: null, enMarche: null, auto: null, disponible: null }],
      seance: { nom: 'seance', titre: 'Séance', version: VERSION, node: process.versions.node, nodeDisponible: null, avecWindows: false, installee: false, docker: true, dossier: donnees, media: config.media },
      tache: taches.etat()
    }
  }

  async function resume() {
    const t = taches.etat()
    return { manquants: [], arretes: [], misesAJour: 0, tache: t && { titre: t.titre, fin: t.fin, erreur: t.erreur } }
  }

  const refuser = async () => {
    throw new Erreur(PAR_DOCKER, 400)
  }
  const routes = {
    'GET systeme': liste,
    'POST systeme/verifier': liste,
    'POST systeme/installer': async () => relier(),
    'POST systeme/relier': async () => relier(),
    'GET systeme/identifiants': async () => {
      const ids = await identifiants()
      return services.filter((s) => ids[s.titre]).map((s) => ({ titre: s.titre, adresse: page(s) ?? '', utilisateur: ids[s.titre].utilisateur, motDePasse: ids[s.titre].motDePasse }))
    },
    'POST systeme/:nom/installer': refuser,
    'POST systeme/:nom/demarrer': refuser,
    'POST systeme/:nom/arreter': refuser,
    'POST systeme/:nom/redemarrer': refuser,
    'PUT systeme/:nom': refuser
  }

  return { routes, liste, resume, surveiller, taches, identifiants }
}
