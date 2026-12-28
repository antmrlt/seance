// Supprimer les téléchargements une fois rangés : sans partage, ils ne servent plus. Éteint par défaut, car certains
// sites privés exigent de partager un certain temps.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Rangé depuis au moins ce délai avant d'être supprimé. Radarr et Sonarr qui démarrent ont une file vide un instant :
 * une saison rangée à moitié passerait pour finie.
 */
const PATIENCE = 3 * 60_000

/**
 * @param rangees    () => les téléchargements finis, rangés et sortis de la file
 * @param supprimer  (hashes) => les retire de qBittorrent, fichiers compris
 */
export function creerMenageAuto({ dossier, rangees, supprimer, patience = PATIENCE }) {
  const fichier = dossier && join(dossier, 'menage.json')
  let auto = false
  try {
    if (fichier) auto = JSON.parse(readFileSync(fichier, 'utf8')).auto === true
  } catch {
    // pas encore réglé
  }
  /** hash → vu rangé pour la première fois */
  let vus = new Map()
  let enCours = null

  const passe = () =>
    (enCours ??= (async () => {
      if (!auto) return void vus.clear()
      const maintenant = Date.now()
      const liste = await rangees()
      vus = new Map(liste.map((t) => [t.hash, vus.get(t.hash) ?? maintenant]))
      const murs = [...vus].filter(([, depuis]) => maintenant - depuis >= patience).map(([h]) => h)
      // Éteint pendant la lecture : on ne supprime plus rien.
      if (!murs.length || !auto) return
      await supprimer(murs)
      console.log(`ménage : ${liste.filter((t) => murs.includes(t.hash)).map((t) => t.nom).join(', ')}`)
    })()
      // Un programme éteint : on repassera, en recomptant depuis zéro.
      .catch(() => vus.clear())
      .finally(() => (enCours = null)))

  return {
    actif: () => auto,
    regler(oui) {
      if (fichier) {
        mkdirSync(dossier, { recursive: true })
        writeFileSync(fichier, JSON.stringify({ auto: oui }))
      }
      auto = oui
      void passe()
    },
    passe,
    surveiller(ms = 60_000) {
      void passe()
      const m = setInterval(() => void passe(), ms)
      m.unref()
      return () => clearInterval(m)
    }
  }
}
