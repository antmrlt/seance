// Les pistes d'un film déjà là : voir ses sous-titres et son audio, en ajouter, en retirer, choisir celles lues d'abord.
// Le travail est fait par outils/sous-titres.js, lancé à part ; ici on vérifie la demande et on garde les résultats.
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { Erreur } from './arr.js'

/** Les langues que les sites de sous-titres connaissent (codes des fichiers MKV). */
export const LANGUES = ['fre', 'eng', 'spa', 'ger', 'ita', 'por', 'dut', 'ara', 'jpn', 'kor', 'chi', 'rus', 'pol', 'tur', 'swe', 'dan', 'nor', 'fin', 'gre', 'heb', 'hin', 'cze', 'hun', 'rum', 'ukr']
const RECHERCHE_MAX = 10 * 60_000
const FICHIER_MAX = 1_500_000

/** Un sous-titre complet dans cette langue. Les pistes forcées ne traduisent que quelques passages : elles ne comptent pas. */
export const dejaLa = (pistes, langue) => pistes.some((p) => p.type === 'sous-titre' && p.garder !== false && !p.force && p.langue === langue)

export function creerSousTitres({ config, filmDe, admise, enCours, oublier = () => {} }) {
  /** film → { langue, etat: 'encours' | 'fini' | 'erreur', trouves, prets, resultats, fin } */
  const recherches = new Map()
  /** film → tout ce qui a été trouvé, d'une langue à l'autre : { id → résultat complet }. */
  const trouvailles = new Map()
  /** Les films dont une réécriture demandée ici n'est pas finie. */
  const lances = new Set()

  const script = () => {
    const s = config.scriptSousTitres ?? join(config.outils, 'sous-titres.js')
    if (!existsSync(s)) throw new Erreur('Le script de sous-titres est introuvable.', 400)
    return s
  }
  async function fichierDe(id) {
    const m = await filmDe(id)
    const chemin = admise(m.movieFile.path)
    if (!chemin) throw new Erreur('Ce film n’est pas dans le dossier des films.', 400)
    return chemin
  }

  /** Lance le script et lit ce qu'il dit : une ligne de JSON à la fois. */
  function demander(args, recevoir, delai) {
    const p = spawn(process.execPath, [script(), ...args], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] })
    const fin = new Promise((ok, non) => {
      const minuteur = setTimeout(() => p.kill(), delai)
      let reste = ''
      const lire = (l) => {
        try {
          recevoir(JSON.parse(l))
        } catch {
          // pas une réponse
        }
      }
      p.stdout.setEncoding('utf8').on('data', (d) => {
        const lignes = (reste + d).split('\n')
        reste = lignes.pop()
        lignes.forEach(lire)
      })
      p.on('error', non)
      p.on('close', (code) => {
        clearTimeout(minuteur)
        if (reste) lire(reste)
        code === 0 ? ok() : non(new Error(`code ${code}`))
      })
    })
    return { fin, arreter: () => p.kill(), pid: p.pid }
  }

  async function pistesDe(chemin) {
    let r = null
    await demander(['--pistes', chemin], (x) => (r = x), 60_000).fin.catch(() => {})
    if (!r?.pistes) throw new Erreur('Les pistes de ce fichier n’ont pas pu être lues.')
    return r
  }

  const publique = (r) => r && { langue: r.langue, etat: r.etat, trouves: r.trouves, prets: r.prets, resultats: r.resultats.map(({ fichier: _, decalage: __, vitesse: ___, ...x }) => x) }

  const routes = {
    'GET films/:id/pistes': async ([id]) => ({ ...(await pistesDe(await fichierDe(id))), langues: LANGUES }),

    'POST films/:id/sous-titres/chercher': async ([id], { langue }) => {
      if (!LANGUES.includes(langue)) throw new Erreur('Choisis une langue.', 400)
      const chemin = await fichierDe(id)
      recherches.get(id)?.arreter()
      const r = { langue, etat: 'encours', trouves: 0, prets: 0, resultats: [] }
      const { fin, arreter, pid } = demander(
        ['--chercher', chemin, String(id), 'radarr', langue],
        (x) => {
          if (x.avance) Object.assign(r, { trouves: x.avance.trouves, prets: x.avance.prets })
          if (!x.resultats) return
          r.resultats = x.resultats
          r.fini = true
          const tout = trouvailles.get(id) ?? new Map()
          for (const s of x.resultats) tout.set(s.id, { ...s, langue })
          trouvailles.set(id, tout)
        },
        RECHERCHE_MAX
      )
      r.arreter = arreter
      recherches.set(id, r)
      fin.catch(() => {}).then(() => {
        r.etat = r.fini ? 'fini' : 'erreur'
        // Arrêté en route, le script n'a pas pu ranger son second nom du film (un lien, sans copie).
        if (pid) rmSync(join(dirname(chemin), `.seance-${pid}`), { recursive: true, force: true })
      })
      return publique(r)
    },
    'GET films/:id/sous-titres/recherche': async ([id]) => publique(recherches.get(id)) ?? null,

    /**
     * taille : celle du fichier qu'on a regardé, pour ne pas changer un autre fichier que lui.
     * pistes : [{ index, garder, defaut }]. ajouts : [{ langue, defaut, resultat }] ou [{ langue, defaut, nom, contenu (base64) }].
     */
    'PUT films/:id/pistes': async ([id], { taille, pistes, ajouts = [] }) => {
      const chemin = await fichierDe(id)
      if (lances.has(id) || (await enCours(id))) throw new Erreur('Ce fichier est déjà en train de changer. Attends qu’il soit prêt.', 409)
      const actuel = await pistesDe(chemin)
      if (actuel.taille !== taille) throw new Erreur('Ce fichier a changé entre-temps. Rouvre la fenêtre.', 409)
      if (!Array.isArray(pistes) || !Array.isArray(ajouts) || ajouts.length > 10) throw new Erreur('Demande illisible.', 400)
      const voulues = new Map(pistes.map((p) => [p?.index, p]))
      const choix = actuel.pistes.map((p) => {
        const v = voulues.get(p.index)
        if (typeof v?.garder !== 'boolean') throw new Erreur('Demande illisible.', 400)
        return { ...p, garder: v.garder, defautVoulu: v.garder && v.defaut === true }
      })
      const audio = choix.filter((p) => p.type === 'audio')
      if (audio.length && !audio.some((p) => p.garder)) throw new Erreur('Garde au moins une piste audio.', 400)
      const parDefaut = (l) => l.filter(Boolean).length
      if (parDefaut(audio.map((p) => p.defautVoulu)) > 1 || parDefaut([...choix.filter((p) => p.type === 'sous-titre').map((p) => p.defautVoulu), ...ajouts.map((a) => a?.defaut === true)]) > 1) throw new Erreur('Une seule piste peut être lue par défaut.', 400)

      const langues = new Set()
      const prets = ajouts.map((a) => {
        if (!LANGUES.includes(a?.langue)) throw new Erreur('Choisis une langue.', 400)
        if (dejaLa(choix, a.langue) || langues.has(a.langue)) throw new Erreur('Ce film a déjà des sous-titres dans cette langue.', 400)
        langues.add(a.langue)
        const commun = { langue: a.langue, defaut: a.defaut === true }
        if (typeof a.resultat === 'string') {
          const r = trouvailles.get(id)?.get(a.resultat)
          if (!r || r.langue !== a.langue || !existsSync(r.fichier)) throw new Erreur('Ce sous-titre n’est plus disponible. Relance la recherche.', 400)
          return { ...commun, fichier: r.fichier, decalage: r.decalage, vitesse: r.vitesse, sourds: r.sourds, source: r.source, calage: r.calage }
        }
        const contenu = typeof a.contenu === 'string' ? Buffer.from(a.contenu, 'base64') : null
        if (!contenu?.length || contenu.length > FICHIER_MAX) throw new Erreur('Ce fichier de sous-titres ne peut pas être lu.', 400)
        return { ...commun, contenu, synchroniser: true }
      })
      if (!prets.length && choix.every((p) => p.garder && p.defautVoulu === p.defaut)) throw new Erreur('Rien à changer.', 400)

      const dossier = join(config.outils, 'demandes')
      const nom = join(dossier, randomUUID())
      mkdirSync(dossier, { recursive: true })
      try {
        const liste = prets.map(({ contenu, ...a }, i) => {
          if (!contenu) return a
          const fichier = `${nom}.${i}.srt`
          writeFileSync(fichier, contenu)
          return { ...a, fichier, jetable: true }
        })
        writeFileSync(`${nom}.json`, JSON.stringify({ taille, pistes: choix.map((p) => ({ index: p.index, garder: p.garder, defaut: p.defautVoulu })), ajouts: liste }))
        const p = spawn(process.execPath, [script(), '--appliquer', chemin, String(id), 'radarr', `${nom}.json`], { detached: true, stdio: 'ignore', windowsHide: true })
        const fini = () => {
          lances.delete(id)
          oublier()
        }
        lances.add(id)
        p.on('error', fini).on('exit', fini).unref()
      } catch (e) {
        rmSync(`${nom}.json`, { force: true })
        throw e
      }
      oublier()
    }
  }
  return { routes }
}
