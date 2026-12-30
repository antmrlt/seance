// « Regarder maintenant » comme un service de streaming : ce que Séance fait venir seulement pour être regardé ne reste pas.
// Chaque lecture note ce qu'elle a créé (la version prise, le titre ajouté, le suivi allumé, l'épisode suivant préparé) ;
// la lecture finie, tout est retiré, sauf si on a choisi de le garder. Noté dans un fichier : après un redémarrage, ce qui
// reste d'une lecture disparue est retiré aussi, et rien d'autre que ce que Séance a elle-même noté.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const minuscule = (h) => String(h ?? '').toLowerCase()
const union = (a = [], b = []) => [...new Set([...a, ...b].filter(Boolean))]

/**
 * Un élément, par clé (« f:12 » pour un film, « e:3:201 » pour l'épisode 201 de la série 3) :
 * { type: 'film' | 'episode', titre (film ou série), episode, compte (qui l'a fait venir), lectures (celles qui le regardent :
 *   il part quand toutes sont finies), versions (titres des versions prises),
 *   hashes (leurs torrents), suivi (Séance a allumé le suivi), ajoute (titre ajouté pour ça), precharge (épisode suivant
 *   préparé, pas encore regardé), gardeSiVu (« Garder » pressé pendant l'épisode d'avant), apres (retiré à partir de) }
 *
 * retirer(element) : retire ce qu'il a créé ; rend true quand c'est fait (une erreur : on réessaiera plus tard).
 * grace() : entre la fin d'une lecture et le retrait, le temps de la reprendre (téléphone en veille, épisode suivant).
 * demarrage : après un redémarrage, avant de retirer les restes.
 */
export function creerEphemeres({ dossier, retirer, grace = () => 3 * 60_000, demarrage = 10 * 60_000, intervalle = 30_000 }) {
  const fichier = dossier && join(dossier, 'ephemeres.json')
  /** @type {Record<string, any>} */
  let v = {}
  try {
    if (fichier) v = JSON.parse(readFileSync(fichier, 'utf8')).elements ?? {}
  } catch {
    // rien de noté
  }
  // Les lectures ne survivent pas à un redémarrage : leurs restes partiront après un délai.
  for (const e of Object.values(v)) Object.assign(e, { lectures: [], apres: Date.now() + demarrage })
  const enregistrer = () => {
    if (!fichier) return
    try {
      mkdirSync(dossier, { recursive: true })
      writeFileSync(`${fichier}.nouveau`, JSON.stringify({ elements: v }))
      renameSync(`${fichier}.nouveau`, fichier)
    } catch (e) {
      console.error(`éphémères : ${e.message}`)
    }
  }
  if (Object.keys(v).length) enregistrer()
  /** Les lectures finies (un préparatif peut encore noter après la fermeture) et celles qu'on garde. */
  const finies = new Set()
  const gardees = new Set()
  const delai = () => Date.now() + Math.max(0, grace())
  /** Les lectures encore en cours parmi celles-ci, plus celle-là. */
  const avec = (l = [], lecture) => union(l, [lecture]).filter((x) => !finies.has(x))

  /** La lecture a créé cela pour être regardé. Un titre ajouté pour une lecture l'est pour toutes celles qui suivent. */
  function noter(lecture, { cle, ...champs }) {
    const avant = v[cle]
    const ajoute = Boolean(champs.ajoute || avant?.ajoute || Object.values(v).some((x) => x.type === champs.type && x.titre === champs.titre && x.ajoute))
    v[cle] = {
      ...avant,
      ...champs,
      versions: union(avant?.versions, champs.versions),
      hashes: union(avant?.hashes, (champs.hashes ?? []).map(minuscule)),
      suivi: Boolean(avant?.suivi || champs.suivi),
      ajoute,
      precharge: Boolean(champs.precharge ?? avant?.precharge),
      lectures: avec(avant?.lectures, lecture)
    }
    v[cle].apres = v[cle].lectures.length ? null : delai()
    if (lecture && gardees.has(lecture) && !v[cle].precharge) delete v[cle]
    enregistrer()
  }

  /**
   * Une lecture tombe sur ce qu'une autre a créé (la même, rouverte ; l'épisode suivant préparé ; un pack déjà pris ; le même
   * film regardé par un autre compte) : il est aussi le sien, et ne part qu'une fois les deux finies. Rend 'garde' si on avait
   * choisi de le garder en le regardant, 'adopte', ou null.
   */
  function adopter(lecture, { cle, hash }) {
    const h = minuscule(hash)
    let r = null
    for (const [k, e] of Object.entries(v)) {
      if (k !== cle && !(h && e.hashes.includes(h))) continue
      if (e.gardeSiVu || gardees.has(lecture)) {
        delete v[k]
        gardees.add(lecture)
        r = 'garde'
      } else {
        e.lectures = avec(e.lectures, lecture)
        Object.assign(e, { precharge: false, apres: e.lectures.length ? null : delai() })
        r ??= 'adopte'
      }
    }
    if (r) enregistrer()
    return r
  }

  /** Le torrent d'une version prise, une fois connu. */
  function torrent(cle, hash) {
    const e = v[cle]
    if (!e || !hash || e.hashes.includes(minuscule(hash))) return
    e.hashes.push(minuscule(hash))
    enregistrer()
  }

  /** « Garder » : ce que la lecture a fait venir reste. L'épisode suivant préparé ne reste que s'il est regardé. */
  function garder(lecture) {
    gardees.add(lecture)
    for (const [k, e] of Object.entries(v))
      if (e.lectures.includes(lecture)) {
        if (e.precharge) e.gardeSiVu = true
        else delete v[k]
      }
    enregistrer()
  }

  /** La lecture est finie : ce qu'elle seule regardait part après le délai, sauf si une autre lecture le reprend d'ici là. */
  function finir(lecture) {
    finies.add(lecture)
    let n = 0
    for (const e of Object.values(v))
      if (e.lectures.includes(lecture)) {
        e.lectures = e.lectures.filter((x) => x !== lecture)
        if (!e.lectures.length) {
          e.apres = delai()
          n++
        }
      }
    if (!n) return
    enregistrer()
    setTimeout(() => void passe(), Math.max(0, grace()) + 50).unref?.()
  }

  let enCours = null
  /** Retire ce dont le délai est passé. */
  const passe = () =>
    (enCours ??= (async () => {
      for (const [k, e] of Object.entries(v)) {
        if (!e.apres || e.apres > Date.now()) continue
        try {
          if (await retirer({ cle: k, ...e })) delete v[k]
        } catch (x) {
          e.essais = (e.essais ?? 0) + 1
          e.apres = Date.now() + Math.min(60 * 60_000, 60_000 * 2 ** e.essais)
          console.error(`éphémère ${k} : ${x.message}`)
        }
        enregistrer()
      }
    })().finally(() => (enCours = null)))

  const minuteur = setInterval(() => void passe(), intervalle)
  minuteur.unref?.()

  return {
    noter,
    adopter,
    torrent,
    garder,
    finir,
    passe,
    /** Pour le lecteur : ce que cette lecture retirera en se fermant, et si on a choisi de le garder. */
    etat: (lecture) => ({ ephemere: Object.values(v).some((e) => e.lectures.includes(lecture) && !e.precharge), garde: gardees.has(lecture) }),
    /** Ce qui est noté (pour les tests). */
    elements: () => structuredClone(v),
    fermer: () => clearInterval(minuteur)
  }
}
