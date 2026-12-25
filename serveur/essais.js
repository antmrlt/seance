// Quelles sources du catalogue fonctionnent ? Prowlarr les teste sans les ajouter ; les résultats sont gardés une semaine.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Erreur } from './arr.js'

const SEMAINE = 7 * 24 * 3600_000

/** La raison d'un échec en quelques mots, à partir du message de Prowlarr. */
export function raison(message = '') {
  if (/cloudflare|captcha|ddos/i.test(message)) return 'Protégée contre les robots'
  if (/redirected/i.test(message)) return 'Le site a changé d’adresse'
  if (/trop de temps|timed? ?out|timeout/i.test(message)) return 'Trop lente'
  if (/no results|aucun résultat/i.test(message)) return 'Ne renvoie aucun résultat'
  return 'Ne répond pas'
}

/** tester(source) : lève une erreur si elle ne fonctionne pas ; `arret: true` si continuer ne sert à rien. */
export function creerEssais({ dossier, tester, parallele = 4 }) {
  const fichier = dossier && join(dossier, 'essais-sources.json')
  let resultats = {}
  try {
    if (fichier) resultats = JSON.parse(readFileSync(fichier, 'utf8'))
  } catch {
    // jamais testées
  }
  let passe = null
  let numero = 0

  function garder() {
    if (!fichier) return
    try {
      mkdirSync(dossier, { recursive: true })
      writeFileSync(fichier, JSON.stringify(resultats))
    } catch {
      // les résultats restent en mémoire
    }
  }
  const noter = (nom, ok, pourquoi = null) => (resultats[nom] = { ok, raison: pourquoi, date: Date.now() })

  return {
    noter(nom, ok, pourquoi) {
      noter(nom, ok, pourquoi)
      garder()
    },
    etat: () => ({
      passe: passe && { id: passe.id, total: passe.total, faits: passe.faits, marchent: passe.marchent, fin: passe.fin, erreur: passe.erreur },
      resultats: Object.fromEntries(Object.entries(resultats).filter(([, r]) => Date.now() - r.date < SEMAINE))
    }),
    /** Démarre sans attendre la fin. */
    lancer(liste) {
      if (passe && !passe.fin) throw new Erreur('Un test des sources est déjà en cours.', 409)
      if (!liste.length) throw new Erreur('Aucune de ces sources ne peut être testée sans compte.', 400)
      const p = { id: ++numero, total: liste.length, faits: 0, marchent: 0, fin: false, erreur: null }
      passe = p
      const reste = [...liste]
      const travailler = async () => {
        while (reste.length && !p.fin) {
          const s = reste.shift()
          try {
            await tester(s)
            noter(s.name, true)
            p.marchent++
          } catch (e) {
            if (e.arret) {
              p.erreur = e.message
              reste.length = 0
              return
            }
            noter(s.name, false, raison(e.message))
          }
          p.faits++
        }
      }
      p.promesse = Promise.all(Array.from({ length: parallele }, travailler)).then(() => {
        p.fin = true
        garder()
      })
    },
    arreter() {
      if (passe) passe.fin = true
      garder()
    },
    attendre: () => passe?.promesse
  }
}
