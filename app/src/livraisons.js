// « Enregistrer sur cet appareil dès que c'est prêt » : ce que ce navigateur a demandé, gardé chez lui, et ce qu'il
// lui reste à recevoir. Rien ici ne parle au serveur.
const CLE = 'seance.livraisons'
const CHOIX = 'seance.enregistrer'
/** Le serveur donne l'âge de chaque fichier : les deux machines n'ont pas besoin d'être à la même heure. */
const MARGE = 5000
/** Un titre que Séance ne connaît plus est oublié, mais pas dans les minutes qui suivent la demande. */
const OUBLI = 10 * 60_000

/** Faut-il retenir ce qu'on demande ? Décidé par le réglage et par le serveur (suivre). */
let retenir = false
export const suivre = (oui) => (retenir = oui)

const tactile = () => Boolean(globalThis.matchMedia?.('(pointer: coarse)').matches)
/** Un compte limité à son appareil : ce qu'il demande y arrive toujours, le serveur ne le garde pas. */
export const surAppareil = (etat) => Boolean(etat?.utilisateur && !etat.utilisateur.admin && etat.utilisateur.droit === 'appareil')
/** Au moment de demander, choisir « ici » : le serveur l'envoie puis le supprime. Un compte limité à son appareil n'a pas à choisir. */
export const peutIci = (etat) => Boolean(etat?.docker && etat.utilisateur && !surAppareil(etat))
/** En Docker seulement. Sans choix de ta part : oui sur un ordinateur, si Jellyfin n'est pas là pour regarder. */
export const actif = (etat) => Boolean(etat?.docker) && (surAppareil(etat) || (localStorage.getItem(CHOIX) ?? (etat.jellyfin || tactile() ? 'non' : 'oui')) === 'oui')

/** Allumé ou éteint, on repart de zéro : jamais tout un arriéré d'un coup. Ce qui est demandé « ici » reste attendu. */
export function choisir(oui) {
  localStorage.setItem(CHOIX, oui ? 'oui' : 'non')
  const v = lire()
  for (const l of [v.films, v.series]) for (const id of Object.keys(l)) if (!l[id].ici) delete l[id]
  ecrire(v)
  suivre(oui)
}

function lire() {
  try {
    const v = JSON.parse(localStorage.getItem(CLE))
    if (v?.films && v?.series) return v
  } catch {
    // illisible : on repart de rien
  }
  return { films: {}, series: {} }
}

function ecrire(v) {
  for (const [id, s] of Object.entries(v.series)) if (!Object.keys(s.saisons).length && !Object.keys(s.episodes ?? {}).length && !s.suite) delete v.series[id]
  if (Object.keys(v.films).length || Object.keys(v.series).length) localStorage.setItem(CLE, JSON.stringify(v))
  else localStorage.removeItem(CLE)
}

/**
 * Après chaque demande acceptée par le serveur. t : quand elle est partie.
 * Une série : saisons { numéro: date de la demande } ; suite { apres, t } pour les saisons au-delà d'un numéro
 * (les nouvelles) ; episodes { épisode: date de la demande } pour ceux pris un par un ; recus { épisode: date d'enregistrement }.
 */
export function noter(methode, chemin, corps, reponse, t = Date.now()) {
  if (methode === 'GET') return
  const ici = corps?.ici === true
  const [route, requete] = chemin.split('?')
  const quoi = `${methode} ${route}`
  const v = lire()
  const titre = /^(films|series)\/(\d+)/.exec(route)
  if (!retenir && !ici && !(titre ? v[titre[1]][titre[2]]?.ici : methode === 'DELETE')) return
  const film = (id) => id && (v.films[id] = { t, ...((ici || v.films[id]?.ici) && { ici: true }) })
  const serie = (id) => {
    const s = (v.series[id] ??= { saisons: {}, suite: null, recus: {} })
    if (ici) s.ici = true
    return s
  }
  const episode = (id, e) => ((serie(id).episodes ??= {})[e] = t)
  let m
  if (quoi === 'POST films' || quoi === 'POST versions/choisir') film(reponse?.id)
  else if ((m = /^POST films\/(\d+)\/(?:versions|chercher)$/.exec(quoi))) film(m[1])
  else if (quoi === 'POST series' && reponse?.episodes) for (const e of reponse.episodes) episode(reponse.id, e)
  else if ((m = /^POST series\/(\d+)\/episodes\/(\d+)\/chercher$/.exec(quoi))) episode(m[1], m[2])
  else if ((m = /^PUT series\/(\d+)\/episodes\/(\d+)$/.exec(quoi))) {
    if (corps?.suivi) episode(m[1], m[2])
    else delete v.series[m[1]]?.episodes?.[m[2]]
  } else if ((quoi === 'POST series' || quoi === 'POST versions/choisir-serie') && reponse?.id) {
    const s = serie(reponse.id)
    for (const n of corps?.saisons ?? [corps?.saison || 1]) s.saisons[n] = t
    // Les saisons qui sortiront après : leur point de départ n'est connu qu'à la première réponse du serveur.
    s.suite ??= { apres: null, t }
  } else if ((m = /^POST series\/(\d+)\/versions$/.exec(quoi))) serie(m[1]).saisons[Number(corps?.saison) || 1] = t
  else if ((m = /^POST series\/(\d+)\/saisons\/(\d+)\/chercher$/.exec(quoi))) serie(m[1]).saisons[m[2]] = t
  else if ((m = /^PUT series\/(\d+)\/saisons\/(\d+)$/.exec(quoi))) {
    if (corps?.suivie) serie(m[1]).saisons[m[2]] = t
    else delete v.series[m[1]]?.saisons[m[2]]
  } else if ((m = /^POST series\/(\d+)\/chercher$/.exec(quoi))) serie(m[1]).suite = { apres: 0, t }
  else if ((m = /^DELETE films\/(\d+)$/.exec(quoi))) delete v.films[m[1]]
  else if ((m = /^DELETE series\/(\d+)$/.exec(quoi))) delete v.series[m[1]]
  else if (/^DELETE telechargements\/\d+$/.test(quoi)) delete v.films[new URLSearchParams(requete).get('film')]
  else return
  ecrire(v)
}

export function attendus() {
  const v = lire()
  return { films: Object.keys(v.films).map(Number), series: Object.keys(v.series).map(Number) }
}

/** La demande qui couvre cet épisode, ou undefined. */
function demandeDe(s, { id, saison }) {
  const parSaison = s.saisons[saison] ?? (s.suite && s.suite.apres !== null && saison > s.suite.apres ? s.suite.t : undefined)
  const seul = s.episodes?.[id]
  return seul === undefined ? parSaison : Math.max(seul, parSaison ?? 0)
}
const derniereDemande = (s) => Math.max(0, s.suite?.t ?? 0, ...Object.values(s.saisons), ...Object.values(s.episodes ?? {}))
const numero = (n) => String(n).padStart(2, '0')

/**
 * D'après la réponse de GET livraisons : les fichiers à enregistrer maintenant. Seulement ceux qui sont définitifs
 * et arrivés après la demande (jamais ce qui était déjà là).
 */
export function aEnvoyer(reponse, maintenant = Date.now()) {
  const v = lire()
  const envois = []
  const arrive = (fichier, demande) => fichier.pret && maintenant - fichier.age >= demande - MARGE
  for (const f of reponse?.films ?? []) {
    const d = v.films[f.id]
    if (!d) continue
    if (!f.connu) {
      if (maintenant - d.t > OUBLI) delete v.films[f.id]
    } else if (arrive(f, d.t)) envois.push({ film: f.id, demande: d.t, titre: f.titre, url: `/fichier/films/${f.id}` })
  }
  for (const r of reponse?.series ?? []) {
    const s = v.series[r.id]
    if (!s) continue
    if (!r.connu) {
      if (maintenant - derniereDemande(s) > OUBLI) delete v.series[r.id]
      continue
    }
    if (s.suite && s.suite.apres === null) s.suite.apres = Math.max(0, ...r.saisons)
    for (const e of r.episodes) {
      const demande = demandeDe(s, e)
      if (demande === undefined || (s.recus[e.id] ?? 0) >= demande || !arrive(e, demande)) continue
      envois.push({ serie: r.id, episode: e.id, demande, titre: `${r.titre} S${numero(e.saison)}E${numero(e.numero)}`, url: `/fichier/series/${r.id}/${e.id}` })
    }
  }
  ecrire(v)
  return envois
}

/** Juste avant d'enregistrer : marque le fichier reçu. false si un autre onglet l'a pris, ou si on n'en veut plus. */
export function reserver(envoi) {
  const v = lire()
  if (envoi.film) {
    if (v.films[envoi.film]?.t !== envoi.demande) return false
    delete v.films[envoi.film]
  } else {
    const s = v.series[envoi.serie]
    if (!s || (s.recus[envoi.episode] ?? 0) >= envoi.demande) return false
    s.recus[envoi.episode] = Date.now()
  }
  ecrire(v)
  return true
}
