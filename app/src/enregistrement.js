// Surveille ce que ce navigateur attend, et l'enregistre sur l'appareil dès que c'est prêt.
import { useEffect, useRef } from 'react'
import { actif, aEnvoyer, attendus, reserver, suivre } from './livraisons.js'
import { api } from './outils.js'

const TOUTES_LES = 10_000
/** Des téléchargements lancés coup sur coup, le navigateur en perd. */
const ENTRE_DEUX = 1500
const AUTORISER = 'Si le navigateur le demande, autorise les téléchargements multiples pour Séance.'
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms))

/** Un lien ordinaire : le navigateur gère le fichier, sa reprise et son dossier. */
function telecharger(url) {
  const a = document.createElement('a')
  a.href = url
  a.download = ''
  document.body.append(a)
  a.click()
  a.remove()
}

export function useEnregistrement(etat, dire) {
  suivre(actif(etat))
  // Même sans le réglage : ce qu'on a demandé « ici » doit arriver.
  const oui = Boolean(etat?.docker)
  /** Combien de fichiers cette page a déjà enregistrés : dès le deuxième, le navigateur peut demander une autorisation. */
  const envoyes = useRef(0)

  useEffect(() => {
    if (!oui) return
    let fini = false
    let enCours = false
    /** Un message écrit dans un onglet caché disparaîtrait sans être lu : il attend qu'on revienne. */
    let enReserve = ''
    const annoncer = (texte) => (document.hidden ? (enReserve = texte) : dire(texte))

    async function tour() {
      const { films, series } = attendus()
      if (!films.length && !series.length) return
      const envois = aEnvoyer(await api('GET', `livraisons?films=${films}&series=${series}`))
      if (!envois.length || fini) return
      const rappel = envois.length > 1 || envoyes.current ? ` ${AUTORISER}` : ''
      annoncer(envois.length > 1 ? `${envois.length} téléchargements commencent sur cet appareil.${rappel}` : `Téléchargement de « ${envois[0].titre} » commencé sur cet appareil.${rappel}`)
      for (const [i, envoi] of envois.entries()) {
        if (i) await pause(ENTRE_DEUX)
        // Page quittée ou réglage coupé entre-temps : ce qui n'est pas parti reste à recevoir.
        if (fini) return
        if (!reserver(envoi)) continue
        telecharger(envoi.url)
        envoyes.current++
      }
    }

    const passer = () => {
      if (enCours) return
      enCours = true
      // Deux onglets ouverts : un seul envoie à la fois (l'API manque en HTTP sur le réseau : reserver suffit alors).
      const faire = navigator.locks ? navigator.locks.request('seance-livraisons', { ifAvailable: true }, (verrou) => verrou && tour()) : tour()
      // Déconnecté ou serveur muet : au prochain tour.
      void Promise.resolve(faire).catch(() => {}).finally(() => (enCours = false))
    }
    const visible = () => {
      if (document.hidden) return
      if (enReserve) dire(enReserve)
      enReserve = ''
      passer()
    }
    passer()
    const minuteur = setInterval(passer, TOUTES_LES)
    document.addEventListener('visibilitychange', visible)
    return () => {
      fini = true
      clearInterval(minuteur)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [oui, dire])
}
