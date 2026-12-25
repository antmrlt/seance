import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { useSeance } from '../App.jsx'
import { CODE, S } from '../langue.js'
import { accord, api, entier } from '../outils.js'
import { Bouton, Roue } from './Bouton.jsx'
import { Icone } from './Icone.jsx'

/** La confidentialité, dans les mots de Prowlarr. L'ordre sert aussi au tri « sans compte d'abord ». */
const ACCES = [
  ['public', 'Public', 'Sans compte'],
  ['semiPrivate', 'Semi-privé', 'Inscription ouverte'],
  ['private', 'Privé', 'Compte, souvent sur invitation']
]
export const TEXTE_ACCES = { public: 'Accès libre', private: 'Compte nécessaire', semiPrivate: 'Inscription nécessaire' }
const NOM_ACCES = Object.fromEntries(ACCES)
const RANG_ACCES = Object.fromEntries(ACCES.map(([v], i) => [v, i]))

/** Le dernier test d'une source, sans l'ajouter. L'ordre sert au tri « celles qui fonctionnent d'abord ». */
const TESTS = [
  ['ok', 'Fonctionne'],
  ['non', 'Pas testée'],
  ['ko', 'Ne fonctionne pas']
]
const RANG_TEST = Object.fromEntries(TESTS.map(([v], i) => [v, i]))
const testDe = (r) => (!r ? 'non' : r.ok ? 'ok' : 'ko')

/** Les catégories proposées d'emblée ; les autres se déplient. */
const PRINCIPALES = [2000, 5000, 5070, 5080]
const GROUPES = [2000, 5000, 3000, 7000, 1000, 4000, 8000, 6000]
const CATEGORIES = {
  1000: 'Jeux sur console', 1010: 'Nintendo DS', 1020: 'PSP', 1030: 'Wii', 1040: 'Xbox', 1050: 'Xbox 360', 1060: 'WiiWare', 1070: 'DLC Xbox 360', 1080: 'PS3', 1090: 'Autres consoles', 1110: '3DS', 1120: 'PS Vita', 1130: 'Wii U', 1140: 'Xbox One', 1180: 'PS4',
  2000: 'Films', 2010: 'Films étrangers', 2020: 'Autres films', 2030: 'Films SD', 2040: 'Films HD', 2045: 'Films 4K', 2050: 'Films Blu-ray', 2060: 'Films 3D', 2070: 'Films DVD', 2080: 'Films WEB-DL',
  3000: 'Musique et audio', 3010: 'MP3', 3020: 'Clips', 3030: 'Livres audio', 3040: 'Audio sans perte', 3050: 'Autre audio', 3060: 'Audio étranger',
  4000: 'Logiciels', 4010: '0day', 4020: 'Images ISO', 4030: 'Mac', 4040: 'Mobile (autre)', 4050: 'Jeux PC', 4060: 'iOS', 4070: 'Android',
  5000: 'Séries', 5010: 'Séries WEB-DL', 5020: 'Séries étrangères', 5030: 'Séries SD', 5040: 'Séries HD', 5045: 'Séries 4K', 5050: 'Autres séries', 5060: 'Sport', 5070: 'Anime', 5080: 'Documentaires', 5090: 'Séries x265',
  6000: 'Adultes', 6010: 'Adultes DVD', 6020: 'Adultes WMV', 6030: 'Adultes XviD', 6040: 'Adultes x264', 6045: 'Adultes 4K', 6050: 'Packs', 6060: 'Images', 6070: 'Autres (adultes)', 6080: 'Adultes SD', 6090: 'Adultes WEB-DL',
  7000: 'Livres', 7010: 'Magazines', 7020: 'Livres numériques', 7030: 'Bandes dessinées', 7040: 'Livres techniques', 7050: 'Autres livres', 7060: 'Livres étrangers',
  8000: 'Divers', 8010: 'Autres fichiers', 8020: 'Fichiers sans nom'
}

const langues = new Intl.DisplayNames([CODE], { type: 'language' })
/** « fr-FR » → « Français ». Les variantes régionales d'une même langue sont réunies. */
function nomLangue(code) {
  let nom = code
  try {
    nom = langues.of(code) ?? code
  } catch {
    // code que le navigateur ne connaît pas : on le montre tel quel
  }
  return nom.charAt(0).toUpperCase() + nom.slice(1)
}

const simple = (t) => t.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
const parNom = (a, b) => a.nom.localeCompare(b.nom, CODE, { sensitivity: 'base' })
const TRIS = {
  nom: ['Nom', () => 0],
  acces: ['Sans compte d’abord', (a, b) => (RANG_ACCES[a.acces] ?? 9) - (RANG_ACCES[b.acces] ?? 9)],
  langue: ['Langue', (a, b) => a.nomLangue.localeCompare(b.nomLangue, CODE)],
  test: ['Celles qui fonctionnent d’abord', (a, b, etat) => RANG_TEST[etat(a)] - RANG_TEST[etat(b)]]
}

function preparer({ sources, categories, usenet }) {
  const noms = new Map(categories.map(([id, nom]) => [id, CATEGORIES[id] ?? nom]))
  const liste = sources.map((s) => {
    const code = (s.langue ?? '').split('-')[0]
    const cats = new Set(s.categories)
    return { ...s, code, nomLangue: nomLangue(code), cats, nomSimple: simple(s.nom), texte: simple(`${s.nom} ${s.description}`), genres: [2000, 5000, 5070, 5080, 3000, 7000, 1000, 4050, 4000, 6000].filter((id) => cats.has(id)).map((id) => CATEGORIES[id]) }
  })
  liste.sort(parNom)
  return {
    liste,
    noms,
    usenet: usenet.map((nom) => ({ nom, nomSimple: simple(nom) })),
    langues: [...new Map(liste.map((s) => [s.code, s.nomLangue]))].sort((a, b) => a[1].localeCompare(b[1], CODE))
  }
}

const basculer = (liste, v) => (liste.includes(v) ? liste.filter((x) => x !== v) : [...liste, v])

function Cases({ options, choisies, compte, onChange }) {
  return options.map(([v, nom, detail]) => (
    <label key={v} className={`cat-case${compte(v) || choisies.includes(v) ? '' : ' sans'}`}>
      <input type="checkbox" checked={choisies.includes(v)} onChange={() => onChange(basculer(choisies, v))} />
      <span>
        {nom}
        {detail && <small>{detail}</small>}
      </span>
      <span className="compte">{entier(compte(v))}</span>
    </label>
  ))
}

/** Un filtre : le courant à cocher d'emblée, le reste se déplie dessous. */
function Filtre({ titre, plus, note, reste, children }) {
  const [ouvert, setOuvert] = useState(false)
  return (
    <fieldset className="cat-filtre">
      <legend>{titre}</legend>
      {children}
      {ouvert && reste}
      {plus && (
        <button type="button" className="cat-plus" aria-expanded={ouvert} onClick={() => setOuvert(!ouvert)}>
          {ouvert ? 'Réduire' : plus}
          <Icone nom="bas" taille={14} />
        </button>
      )}
      {note && <p className="cat-note">{note}</p>}
    </fieldset>
  )
}

/** Les résultats des tests, relus chaque seconde et demie pendant qu'ils tournent. */
function useEssais() {
  const [e, setE] = useState({ passe: null, resultats: {} })
  const encours = Boolean(e.passe && !e.passe.fin)
  useEffect(() => {
    const lire = () => api('GET', 'essais-sources').then(setE, () => {})
    void lire()
    if (!encours) return
    const m = setInterval(lire, 1500)
    return () => clearInterval(m)
  }, [encours])
  return { ...e, encours, setE }
}

const Ligne = memo(function Ligne({ s, essai, ajoutee, choisir }) {
  return (
    <li>
      <button type="button" data-n={s.n} aria-disabled={ajoutee || undefined} onClick={() => !ajoutee && choisir(s)}>
        <span className="cat-nom">
          <strong>{s.nom}</strong>
          {ajoutee ? (
            <span className="cat-deja">
              <Icone nom="coche" taille={13} />
              Déjà ajoutée
            </span>
          ) : (
            essai && <span className={`cat-test ${essai.ok ? 'ok' : 'ko'}`}>{essai.ok ? 'Fonctionne' : S(essai.raison)}</span>
          )}
        </span>
        <span className="cat-infos">{[NOM_ACCES[s.acces] ?? s.acces, s.nomLangue, s.genres.join(', ')].filter(Boolean).join(' · ')}</span>
        {s.description && <span className="cat-description">{s.description}</span>}
      </button>
    </li>
  )
})

/** Le catalogue des sources : les filtres de Prowlarr (nom, confidentialité, langue, catégories) et leur compte. */
export function Catalogue({ choisir, ouverte, ajoutees, nommer }) {
  const { agir } = useSeance()
  const { passe, resultats: essais, encours, setE } = useEssais()
  const [donnees, setDonnees] = useState(null)
  const [erreur, setErreur] = useState('')
  const [q, setQ] = useState('')
  const [acces, setAcces] = useState([])
  const [codes, setCodes] = useState([])
  const [cats, setCats] = useState([])
  const [tests, setTests] = useState([])
  const [tri, setTri] = useState('nom')
  const [deplie, setDeplie] = useState(false)
  const deplier = useRef(null)
  const zone = useRef(null)

  useEffect(() => {
    api('GET', 'sources/catalogue').then(
      (d) => setDonnees(preparer(d)),
      (e) => setErreur(e.message)
    )
  }, [])

  // Le nom de la source ouverte, pour le titre de sa fenêtre (l'adresse n'en donne que le numéro).
  useEffect(() => {
    const s = ouverte && donnees?.liste.find((x) => String(x.n) === ouverte)
    if (s) nommer(s.nom)
  }, [ouverte, donnees, nommer])

  const texte = simple(useDeferredValue(q).trim())
  const vue = useMemo(() => {
    if (!donnees) return null
    const etat = (s) => testDe(essais[s.nom])
    // Comme Prowlarr : plusieurs accès ou langues s'additionnent, les catégories doivent toutes y être.
    const garde = (s, sauf) =>
      (!texte || s.texte.includes(texte)) &&
      (sauf === 'acces' || !acces.length || acces.includes(s.acces)) &&
      (sauf === 'langue' || !codes.length || codes.includes(s.code)) &&
      (sauf === 'test' || !tests.length || tests.includes(etat(s))) &&
      cats.every((c) => s.cats.has(c))
    const compter = (liste, cle) => {
      const n = new Map()
      for (const s of liste) for (const v of cle(s)) n.set(v, (n.get(v) ?? 0) + 1)
      return (v) => n.get(v) ?? 0
    }
    const resultats = donnees.liste.filter((s) => garde(s))
    // En cherchant : les noms qui commencent par le texte, puis ceux qui le contiennent, puis les descriptions.
    const rang = (s) => (!texte || s.nomSimple.startsWith(texte) ? 0 : s.nomSimple.includes(texte) ? 1 : 2)
    resultats.sort((a, b) => rang(a) - rang(b) || TRIS[tri][1](a, b, etat) || parNom(a, b))
    return {
      resultats,
      parAcces: compter(donnees.liste.filter((s) => garde(s, 'acces')), (s) => [s.acces]),
      parLangue: compter(donnees.liste.filter((s) => garde(s, 'langue')), (s) => [s.code]),
      parTest: compter(donnees.liste.filter((s) => garde(s, 'test')), (s) => [etat(s)]),
      parCategorie: compter(resultats, (s) => s.cats),
      usenet: texte.length > 2 ? donnees.usenet.find((s) => s.nomSimple.includes(texte)) : null
    }
  }, [donnees, texte, acces, codes, cats, tests, essais, tri])

  const actifs = acces.length + codes.length + cats.length + tests.length
  const effacer = () => {
    setAcces([])
    setCodes([])
    setCats([])
    setTests([])
    setQ('')
  }
  // Parmi celles affichées : les publiques jamais testées, ou toutes les publiques quand elles l'ont déjà été.
  const publiques = vue ? vue.resultats.filter((s) => s.acces === 'public' && !s.ajoutee && !ajoutees.has(s.n)) : []
  const neuves = publiques.filter((s) => !essais[s.nom])
  const aTester = neuves.length ? neuves : publiques
  const tester = () => agir(async () => setE(await api('POST', 'essais-sources', { n: aTester.map((s) => s.n) })))
  const arreter = () => agir(async () => setE(await api('DELETE', 'essais-sources')))
  /** Flèches haut et bas : de la recherche à la liste, puis d'une ligne à l'autre. */
  const fleches = (e) => {
    const pas = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (!pas) return
    const champ = zone.current.querySelector('input[type="search"]')
    const lignes = [champ, ...zone.current.querySelectorAll('.catalogue button[data-n]')]
    const i = lignes.indexOf(e.target)
    if (i < 0) return
    e.preventDefault()
    lignes[i + pas]?.focus()
  }

  const nomCategorie = (id) => donnees.noms.get(id) ?? CATEGORIES[id]
  // Une langue ou une catégorie cochée reste visible une fois le reste replié.
  const languesEnTete = donnees ? donnees.langues.filter(([c]) => ['fr', 'en'].includes(c) || codes.includes(c)) : []
  const categoriesEnTete = donnees ? [...new Set([...PRINCIPALES, ...cats])].filter((c) => donnees.noms.has(c)).map((id) => [id, nomCategorie(id)]) : []
  const enTete = new Set([...languesEnTete, ...categoriesEnTete].map(([v]) => v))
  const resume = vue && accord(vue.resultats.length, 'source', 'sources', entier(vue.resultats.length))

  if (erreur) return <p className="souci">{erreur}</p>
  return (
    <div className="cat" ref={zone} onKeyDown={fleches}>
      <div className="cat-tete">
        <label className="filtre-texte cat-recherche">
          <span className="invisible">Chercher un site par nom ou description</span>
          <Icone nom="chercher" />
          <input type="search" placeholder="Nom du site ou description" autoComplete="off" autoFocus={!ouverte} value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <button type="button" ref={deplier} className="bouton discret cat-deplier" aria-expanded={deplie} onClick={() => setDeplie(!deplie)}>
          Filtres{actifs ? ` (${actifs})` : ''}
        </button>
        <label className="cat-tri">
          Trier par
          <select value={tri} onChange={(e) => setTri(e.target.value)}>
            {Object.entries(TRIS).map(([v, [nom]]) => (
              <option key={v} value={v}>
                {nom}
              </option>
            ))}
          </select>
        </label>
      </div>

      {!vue ? (
        <p className="texte-second cat-attente">Chargement du catalogue…</p>
      ) : (
        <>
          <div className={`cat-filtres${deplie ? ' deplie' : ''}`}>
            <Filtre titre="Accès">
              <Cases options={ACCES} choisies={acces} compte={vue.parAcces} onChange={setAcces} />
            </Filtre>
            <Filtre titre="Test" note="Seules les sources publiques se testent sans compte.">
              <Cases options={TESTS} choisies={tests} compte={vue.parTest} onChange={setTests} />
            </Filtre>
            <Filtre
              titre="Langue"
              plus="Autres langues"
              reste={<Cases options={donnees.langues.filter(([c]) => !enTete.has(c))} choisies={codes} compte={vue.parLangue} onChange={setCodes} />}
            >
              <Cases options={languesEnTete} choisies={codes} compte={vue.parLangue} onChange={setCodes} />
            </Filtre>
            <Filtre
              titre="Contenu"
              plus="Plus de catégories"
              note={cats.length > 1 ? 'Une source doit avoir toutes les catégories choisies.' : ''}
              reste={GROUPES.filter((g) => donnees.noms.has(g)).map((g) => (
                <div key={g} role="group" aria-label={nomCategorie(g)} className="cat-groupe">
                  <Cases options={[...donnees.noms.keys()].filter((id) => id - (id % 1000) === g && !enTete.has(id)).sort((a, b) => a - b).map((id) => [id, nomCategorie(id)])} choisies={cats} compte={vue.parCategorie} onChange={setCats} />
                </div>
              ))}
            >
              <Cases options={categoriesEnTete} choisies={cats} compte={vue.parCategorie} onChange={setCats} />
            </Filtre>
            {donnees.usenet.length > 0 && <p className="cat-note">Torrent seulement : les sites Usenet ne sont pas listés, qBittorrent ne les lit pas.</p>}
            {/* Sur un petit écran, les filtres prennent toute la place : ce bouton ramène la liste. */}
            <button
              type="button"
              className="bouton ambre cat-voir"
              onClick={() => {
                setDeplie(false)
                deplier.current.focus()
              }}
            >
              Voir {resume}
            </button>
          </div>

          <div className="cat-resultats">
            <div className="cat-barre">
              <p role="status">
                <strong>{resume}</strong>
                {vue.resultats.length < donnees.liste.length && <span className="texte-second"> sur {entier(donnees.liste.length)}</span>}
              </p>
              {(actifs > 0 || q) && (
                <button type="button" className="lien-bouton" onClick={effacer}>
                  Effacer les filtres
                </button>
              )}
              {!encours && aTester.length > 0 && (
                <Bouton className="bouton discret petit cat-tester" onClick={tester}>
                  {neuves.length ? 'Tester' : 'Retester'} {aTester.length > 1 ? `ces ${entier(aTester.length)} sources publiques` : 'cette source publique'}
                </Bouton>
              )}
            </div>
            {passe && (
              <div className="cat-passe" role="status">
                {encours && <Roue />}
                <span>
                  {encours ? `Test des sources : ${entier(passe.faits)} sur ${entier(passe.total)}` : passe.erreur ? `Test interrompu : ${S(passe.erreur)}` : `${entier(passe.faits)} ${passe.faits > 1 ? 'sources testées' : 'source testée'}`}
                  {', '}
                  {accord(passe.marchent, 'fonctionne', 'fonctionnent', entier(passe.marchent))}
                </span>
                {encours && (
                  <button type="button" className="lien-bouton" onClick={arreter}>
                    Arrêter
                  </button>
                )}
                {passe.marchent > 0 && tri !== 'test' && (
                  <button type="button" className="lien-bouton" onClick={() => setTri('test')}>
                    Les mettre en premier
                  </button>
                )}
              </div>
            )}
            {vue.resultats.length > 0 ? (
              <ul className="catalogue">
                {vue.resultats.map((s) => (
                  <Ligne key={s.n} s={s} essai={essais[s.nom]} ajoutee={s.ajoutee || ajoutees.has(s.n)} choisir={choisir} />
                ))}
              </ul>
            ) : (
              <p className="texte-second">{vue.usenet ? `${vue.usenet.nom} est un site Usenet : Séance télécharge avec qBittorrent, qui ne lit que les torrents.` : 'Aucune source ne correspond. Essaie avec moins de filtres.'}</p>
            )}
          </div>
        </>
      )}
    </div>
  )
}
