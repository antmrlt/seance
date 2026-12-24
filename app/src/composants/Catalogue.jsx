import { memo, useCallback, useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Icone } from './Icone.jsx'
import { api, entier } from '../outils.js'

/** La confidentialité, dans les mots de Prowlarr. L'ordre sert aussi au tri « sans compte d'abord ». */
const ACCES = [
  ['public', 'Public'],
  ['semiPrivate', 'Semi-privé'],
  ['private', 'Privé']
]
const NOM_ACCES = Object.fromEntries(ACCES)
const RANG_ACCES = Object.fromEntries(ACCES.map(([v], i) => [v, i]))

/** Les catégories proposées d'emblée ; les autres sont dans « Plus de catégories ». */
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

const langues = new Intl.DisplayNames(['fr'], { type: 'language' })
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
const parNom = (a, b) => a.nom.localeCompare(b.nom, 'fr', { sensitivity: 'base' })
const TRIS = {
  nom: ['Nom', () => 0],
  acces: ['Sans compte d’abord', (a, b) => (RANG_ACCES[a.acces] ?? 9) - (RANG_ACCES[b.acces] ?? 9)],
  langue: ['Langue', (a, b) => a.nomLangue.localeCompare(b.nomLangue, 'fr')]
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
    langues: [...new Map(liste.map((s) => [s.code, s.nomLangue]))].sort((a, b) => a[1].localeCompare(b[1], 'fr'))
  }
}

const basculer = (liste, v) => (liste.includes(v) ? liste.filter((x) => x !== v) : [...liste, v])

function Pastille({ actif, compte, onClick, children }) {
  return (
    <button type="button" className="pastille" aria-pressed={actif} onClick={onClick}>
      {children}
      <span className="compte">{entier(compte)}</span>
    </button>
  )
}

function Cases({ options, choisies, compte, onChange }) {
  return options.map(([v, nom]) => (
    <label key={v} className={compte(v) || choisies.includes(v) ? '' : 'sans'}>
      <input type="checkbox" checked={choisies.includes(v)} onChange={() => onChange(basculer(choisies, v))} />
      <span>{nom}</span>
      <span className="compte">{entier(compte(v))}</span>
    </label>
  ))
}

/** Des pastilles pour le courant, et un volet à cocher pour tout le reste. */
function Filtre({ titre, pastilles, plus, ouvert, ouvrir, note, children }) {
  const bouton = useRef(null)
  const id = useId()
  const echap = (e) => {
    if (e.key !== 'Escape' || !ouvert) return
    // La fenêtre reste ouverte : Échap ne ferme que le volet.
    e.preventDefault()
    e.stopPropagation()
    ouvrir(false)
    bouton.current.focus()
  }
  return (
    <div className="cat-filtre" role="group" aria-labelledby={id} onKeyDown={echap}>
      <span id={id} className="cat-titre">
        {titre}
      </span>
      <div className="cat-pastilles">
        {pastilles}
        {plus && (
          <button type="button" ref={bouton} className="pastille cat-plus" aria-expanded={ouvert} onClick={() => ouvrir(!ouvert)}>
            {plus}
            <Icone nom="bas" taille={14} />
          </button>
        )}
      </div>
      {ouvert && <div className="cat-volet">{children}</div>}
      {note && <p className="cat-note">{note}</p>}
    </div>
  )
}

const Ligne = memo(function Ligne({ s, choisir }) {
  return (
    <li>
      <button type="button" data-n={s.n} aria-disabled={s.ajoutee || undefined} onClick={() => !s.ajoutee && choisir({ n: s.n, nom: s.nom })}>
        <span className="cat-nom">
          <strong>{s.nom}</strong>
          {s.ajoutee && (
            <span className="cat-deja">
              <Icone nom="coche" taille={13} />
              Déjà ajoutée
            </span>
          )}
        </span>
        <span className="cat-infos">{[NOM_ACCES[s.acces] ?? s.acces, s.nomLangue, s.genres.join(', ')].filter(Boolean).join(' · ')}</span>
        {s.description && <span className="cat-description">{s.description}</span>}
      </button>
    </li>
  )
})

/** La fenêtre « Ajouter une source » : les filtres de Prowlarr (nom, confidentialité, langue, catégories) et leur compte. */
export function Catalogue({ choisir, cache }) {
  const [donnees, setDonnees] = useState(null)
  const [erreur, setErreur] = useState('')
  const [q, setQ] = useState('')
  const [acces, setAcces] = useState([])
  const [codes, setCodes] = useState([])
  const [cats, setCats] = useState([])
  const [tri, setTri] = useState('nom')
  const [panneau, setPanneau] = useState(null)
  const [deplie, setDeplie] = useState(false)
  const choisie = useRef(null)
  const deplier = useRef(null)
  const zone = useRef(null)

  useEffect(() => {
    api('GET', 'sources/catalogue').then(
      (d) => setDonnees(preparer(d)),
      (e) => setErreur(e.message)
    )
  }, [])

  const ouvrirLigne = useCallback(
    (s) => {
      choisie.current = s.n
      choisir(s)
    },
    [choisir]
  )
  // Au retour du formulaire, le clavier reprend sur la source qu'on venait d'ouvrir, avec ses filtres.
  useEffect(() => {
    if (!cache && choisie.current !== null) zone.current?.querySelector(`[data-n="${choisie.current}"]`)?.focus()
  }, [cache])

  const texte = simple(useDeferredValue(q).trim())
  const vue = useMemo(() => {
    if (!donnees) return null
    // Comme Prowlarr : plusieurs accès ou langues s'additionnent, les catégories doivent toutes y être.
    const garde = (s, sauf) =>
      (!texte || s.texte.includes(texte)) &&
      (sauf === 'acces' || !acces.length || acces.includes(s.acces)) &&
      (sauf === 'langue' || !codes.length || codes.includes(s.code)) &&
      cats.every((c) => s.cats.has(c))
    const compter = (liste, cle) => {
      const n = new Map()
      for (const s of liste) for (const v of cle(s)) n.set(v, (n.get(v) ?? 0) + 1)
      return (v) => n.get(v) ?? 0
    }
    const resultats = donnees.liste.filter((s) => garde(s))
    // En cherchant : les noms qui commencent par le texte, puis ceux qui le contiennent, puis les descriptions.
    const rang = (s) => (!texte || s.nomSimple.startsWith(texte) ? 0 : s.nomSimple.includes(texte) ? 1 : 2)
    resultats.sort((a, b) => rang(a) - rang(b) || TRIS[tri][1](a, b) || parNom(a, b))
    return {
      resultats,
      parAcces: compter(donnees.liste.filter((s) => garde(s, 'acces')), (s) => [s.acces]),
      parLangue: compter(donnees.liste.filter((s) => garde(s, 'langue')), (s) => [s.code]),
      parCategorie: compter(resultats, (s) => s.cats),
      usenet: texte.length > 2 ? donnees.usenet.find((s) => s.nomSimple.includes(texte)) : null
    }
  }, [donnees, texte, acces, codes, cats, tri])

  const actifs = acces.length + codes.length + cats.length
  const effacer = () => {
    setAcces([])
    setCodes([])
    setCats([])
    setQ('')
  }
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
  const pastillesLangue = donnees ? [...new Set(['fr', 'en', ...codes])].filter((c) => donnees.langues.some(([v]) => v === c)) : []
  const pastillesCategorie = donnees ? [...new Set([...PRINCIPALES, ...cats])].filter((c) => donnees.noms.has(c)) : []

  return (
    <div className="cat" hidden={cache} ref={zone} onKeyDown={fleches}>
      <div className="cat-recherche">
        <label>
          <span className="invisible">Chercher un site par nom ou description</span>
          <input type="search" placeholder="Nom du site ou description" autoComplete="off" autoFocus value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <button type="button" ref={deplier} className="bouton discret cat-deplier" aria-expanded={deplie} onClick={() => setDeplie(!deplie)}>
          Filtres{actifs ? ` (${actifs})` : ''}
        </button>
      </div>

      {erreur ? (
        <p className="souci">{erreur}</p>
      ) : !vue ? (
        <p className="texte-second">Chargement du catalogue…</p>
      ) : (
        <>
          <div className={`cat-filtres${deplie ? ' deplie' : ''}`}>
            <Filtre
              titre="Confidentialité"
              note="Public : sans compte. Semi-privé : inscription ouverte. Privé : il faut y avoir un compte, souvent sur invitation."
              pastilles={ACCES.map(([v, nom]) => (
                <Pastille key={v} actif={acces.includes(v)} compte={vue.parAcces(v)} onClick={() => setAcces(basculer(acces, v))}>
                  {nom}
                </Pastille>
              ))}
            />
            <Filtre
              titre="Catégories"
              plus="Plus de catégories"
              ouvert={panneau === 'categories'}
              ouvrir={(o) => setPanneau(o ? 'categories' : null)}
              note={cats.length > 1 ? 'Une source doit avoir toutes les catégories choisies.' : ''}
              pastilles={pastillesCategorie.map((v) => (
                <Pastille key={v} actif={cats.includes(v)} compte={vue.parCategorie(v)} onClick={() => setCats(basculer(cats, v))}>
                  {nomCategorie(v)}
                </Pastille>
              ))}
            >
              {GROUPES.filter((g) => donnees.noms.has(g)).map((g) => (
                <div key={g} role="group" aria-label={nomCategorie(g)} className="cat-groupe">
                  <Cases options={[...donnees.noms.keys()].filter((id) => id - (id % 1000) === g).sort((a, b) => a - b).map((id) => [id, nomCategorie(id)])} choisies={cats} compte={vue.parCategorie} onChange={setCats} />
                </div>
              ))}
            </Filtre>
            <Filtre
              titre="Langue"
              plus="Autres langues"
              ouvert={panneau === 'langues'}
              ouvrir={(o) => setPanneau(o ? 'langues' : null)}
              pastilles={pastillesLangue.map((v) => (
                <Pastille key={v} actif={codes.includes(v)} compte={vue.parLangue(v)} onClick={() => setCodes(basculer(codes, v))}>
                  {nomLangue(v)}
                </Pastille>
              ))}
            >
              <div className="cat-groupe">
                <Cases options={donnees.langues} choisies={codes} compte={vue.parLangue} onChange={setCodes} />
              </div>
            </Filtre>
            {donnees.usenet.length > 0 && <p className="cat-note">Torrent seulement : qBittorrent ne lit pas l’Usenet, les {entier(donnees.usenet.length)} sites de ce protocole sont écartés.</p>}
          </div>

          <div className="cat-barre">
            <p role="status">
              <strong>{entier(vue.resultats.length)}</strong> {vue.resultats.length > 1 ? 'sources' : 'source'}
              {vue.resultats.length < donnees.liste.length && <span className="texte-second"> sur {entier(donnees.liste.length)}</span>}
            </p>
            {(actifs > 0 || q) && (
              <button type="button" className="bouton discret petit" onClick={effacer}>
                Effacer les filtres
              </button>
            )}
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

          {/* Sur un petit écran, les filtres prennent toute la place : ce bouton ramène la liste. */}
          {deplie && (
            <button
              type="button"
              className="bouton ambre cat-voir"
              onClick={() => {
                setDeplie(false)
                deplier.current.focus()
              }}
            >
              Voir {entier(vue.resultats.length)} {vue.resultats.length > 1 ? 'sources' : 'source'}
            </button>
          )}

          <div className="catalogue">
            {vue.resultats.length > 0 ? (
              <ul>
                {vue.resultats.map((s) => (
                  <Ligne key={s.n} s={s} choisir={ouvrirLigne} />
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
