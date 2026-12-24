// Lancé une fois par docker compose avant tout le reste (service « preparer », en root) : crée les dossiers avec le
// bon propriétaire et règle qBittorrent avant son premier démarrage, avec un identifiant que Séance connaît.
// Sans cela l'image de qBittorrent tire un mot de passe au hasard, visible seulement dans ses journaux.
import { chownSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { creerCoffreFichier } from '../secret.js'
import { lireIni, nouveauMotDePasse, reglerCategories, reglerIni, reglerQb } from '../systeme/liaison.js'

export async function preparer({ configs, media, uid = 1000, gid = 1000, portQb = 8090, categories = ['radarr', 'sonarr'] }) {
  const donner = (f) => {
    // Sans droits (tests, ou utilisateur ordinaire) rien n'est à changer.
    try {
      chownSync(f, uid, gid)
    } catch (e) {
      if (!['EPERM', 'ENOSYS', 'EINVAL'].includes(e.code)) throw e
    }
  }
  /** Un dossier que Docker vient de créer appartient à root ; un dossier à toi n'est pas touché. */
  const dossier = (chemin) => {
    mkdirSync(chemin, { recursive: true })
    if (statSync(chemin).uid === 0 && uid !== 0) donner(chemin)
    return chemin
  }
  const ecrire = (fichier, texte) => {
    writeFileSync(fichier, texte)
    donner(fichier)
  }

  dossier(media)
  for (const d of ['films', 'series', 'downloads']) dossier(join(media, d))
  dossier(configs)
  for (const d of ['prowlarr', 'radarr', 'sonarr']) dossier(join(configs, d))
  const donnees = dossier(join(configs, 'seance'))
  dossier(join(donnees, 'outils'))
  dossier(join(donnees, 'srtmerger'))
  const qb = dossier(join(dossier(join(configs, 'qbittorrent')), 'qBittorrent'))

  const identifiants = creerCoffreFichier(join(donnees, 'identifiants.secret'))
  const connexion = creerCoffreFichier(join(donnees, 'qbittorrent.secret'))
  const ini = join(qb, 'qBittorrent.conf')
  const texte = existsSync(ini) ? readFileSync(ini, 'utf8') : ''
  const tous = (await identifiants.lire()) ?? {}
  const connu = (await connexion.lire()) ?? tous.qBittorrent
  // Après son premier démarrage, qBittorrent 5 déplace ces réglages dans une section [WebUI].
  const regle = Boolean(lireIni(texte, 'Preferences', 'WebUI\\Password_PBKDF2') ?? lireIni(texte, 'WebUI', 'Password_PBKDF2'))

  // Un mot de passe déjà en place que Séance ne connaît pas est le tien : l'interface proposera de le saisir.
  if (!regle) {
    const id = connu ?? { utilisateur: 'admin', motDePasse: nouveauMotDePasse() }
    // Enregistré avant d'être appliqué : un mot de passe en place n'est jamais perdu.
    await identifiants.ecrire({ ...tous, qBittorrent: id })
    await connexion.ecrire(id)
    const telechargements = join(media, 'downloads')
    let t = reglerQb(texte, { identifiant: id, telechargements, adresse: '*', port: portQb })
    t = reglerIni(t, 'Preferences', { 'WebUI\\ServerDomains': '*', 'Connection\\UPnP': 'false' })
    t = reglerIni(t, 'BitTorrent', { 'Session\\DefaultSavePath': telechargements.replaceAll('\\', '/'), 'Session\\Port': '6881' })
    t = reglerIni(t, 'Network', { PortForwardingEnabled: 'false' })
    ecrire(ini, t)
    const cat = join(qb, 'categories.json')
    ecrire(cat, reglerCategories(existsSync(cat) ? readFileSync(cat, 'utf8') : '', categories, telechargements))
  }
  for (const f of readdirSync(donnees, { withFileTypes: true })) if (f.isFile() && statSync(join(donnees, f.name)).uid === 0) donner(join(donnees, f.name))
  return { regle: !regle }
}

if (process.argv[1] === import.meta.filename) {
  const env = process.env
  const r = await preparer({
    configs: env.SEANCE_CONFIGS ?? '/config-tout',
    media: env.SEANCE_MEDIA ?? '/data',
    uid: Number(env.PUID ?? 1000),
    gid: Number(env.PGID ?? 1000),
    portQb: Number(new URL(env.SEANCE_QBITTORRENT ?? 'http://qbittorrent:8090').port) || 8090
  })
  console.log(r.regle ? 'Dossiers prêts, qBittorrent réglé.' : 'Dossiers prêts, réglages de qBittorrent conservés.')
}
