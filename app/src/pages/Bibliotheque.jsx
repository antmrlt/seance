import { useEffect, useMemo, useRef, useState } from 'react'
import { changerAdresse, useParametre, useTexte } from '../adresse.js'
import { useSeance } from '../App.jsx'
import { Carte } from '../composants/Carte.jsx'
import { CarteArrivee } from '../composants/CarteArrivee.jsx'
import { Icone } from '../composants/Icone.jsx'
import { Rangee } from '../composants/Rangee.jsx'
import { Resultats } from '../composants/Resultats.jsx'
import { Rouleau } from '../composants/Rouleau.jsx'
import { arrivees, categorie, cle } from '../modele.js'
import { CODE } from '../langue.js'
import { api } from '../outils.js'
import { Preferences } from '../preferences.jsx'

const FILTRES = [
  ['tous', 'Tous'],
  ['pret', 'Prêts'],
  ['route', 'En route'],
  ['souci', 'À régler'],
  ['avenir', 'À venir']
]
const TRIS = {
  ajout: ['Ajout récent', (a, b) => b.ajoute.localeCompare(a.ajoute)],
  titre: ['Titre', (a, b) => a.titre.localeCompare(b.titre, CODE, { sensitivity: 'base' })],
  annee: ['Année', (a, b) => (b.annee || 0) - (a.annee || 0)]
}
const sansAccents = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

function Recherche({ q, setQ, champ, type, setType }) {
  const quoi = type === 'series' ? 'Chercher une série' : 'Chercher un film'
  return (
    <form className="recherche" role="search" onSubmit={(e) => e.preventDefault()}>
      <Icone nom="chercher" taille={22} />
      <label htmlFor="q" className="invisible">
        {quoi}
      </label>
      <input
        id="q"
        ref={champ}
        type="search"
        placeholder={quoi}
        autoComplete="off"
        spellCheck="false"
        autoFocus
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && setQ('')}
      />
      {q && (
        <button type="button" className="bouton-icone" aria-label="Effacer la recherche" onClick={() => (setQ(''), champ.current?.focus())}>
          <Icone nom="effacer" />
        </button>
      )}
      <Rouleau
        choix={[
          ['films', 'Films'],
          ['series', 'Séries']
        ]}
        valeur={type}
        changer={setType}
        titre={type === 'series' ? 'Séries. Passer aux films' : 'Films. Passer aux séries'}
      />
    </form>
  )
}

/** Films (Radarr) ou séries (Sonarr) : seulement ce qu'on a choisi, avec une attente courte entre deux lettres. */
function useRecherche(q, type) {
  const [resultats, setResultats] = useState(null)
  const [chargement, setChargement] = useState(false)
  const [erreur, setErreur] = useState('')
  const [essai, setEssai] = useState(0)
  useEffect(() => {
    const t = q.trim()
    setErreur('')
    // D'une sorte à l'autre, rien de l'ancienne liste ne reste.
    setResultats((r) => (t.length >= 2 && r?.type === type ? r : null))
    if (t.length < 2) return void setChargement(false)
    let annule = false
    setChargement(true)
    const minuteur = setTimeout(async () => {
      try {
        const liste = await api('GET', `${type === 'series' ? 'recherche/series' : 'recherche'}?q=${encodeURIComponent(t)}`)
        if (!annule) setResultats({ type, liste })
      } catch (e) {
        if (!annule) setErreur(e.message)
      }
      if (!annule) setChargement(false)
    }, 350)
    return () => {
      annule = true
      clearTimeout(minuteur)
    }
  }, [q, type, essai])
  return { resultats, chargement, erreur, reessayer: () => setEssai((n) => n + 1) }
}

/** Films ou séries : le choix est retenu d'une fois sur l'autre. */
function useType() {
  const [type, setType] = useState(() => (localStorage.getItem('seance.recherche') === 'series' ? 'series' : 'films'))
  return [
    type,
    (v) => {
      setType(v)
      localStorage.setItem('seance.recherche', v)
    }
  ]
}

function ToutLaBibliotheque({ films, series }) {
  const { telechargementDe } = useSeance()
  const type = useParametre('type') === 'series' ? 'series' : 'films'
  const voulu = useParametre('etat')
  const filtre = FILTRES.some(([id]) => id === voulu) ? voulu : 'tous'
  const [texte, setTexte] = useTexte('titre')
  const triVoulu = useParametre('tri')
  const tri = Object.hasOwn(TRIS, triVoulu) ? triVoulu : 'ajout'
  const titres = type === 'series' && series.length ? series : films
  const cats = useMemo(() => new Map(titres.map((f) => [cle(f), categorie(f, telechargementDe(f))])), [titres, telechargementDe])
  const nombres = Object.fromEntries(FILTRES.map(([id]) => [id, id === 'tous' ? titres.length : titres.filter((f) => cats.get(cle(f)) === id).length]))
  const cherche = sansAccents(texte.trim())
  const liste = titres.filter((f) => (filtre === 'tous' || cats.get(cle(f)) === filtre) && (!cherche || sansAccents(f.titre).includes(cherche))).sort(TRIS[tri][1])
  return (
    <section className="bibliotheque" aria-labelledby="titre-biblio">
      <div className="bibliotheque-tete">
        <h2 id="titre-biblio">
          Toute la bibliothèque <span className="compte">{films.length + series.length}</span>
        </h2>
        {series.length > 0 && (
          <div className="segment" role="group" aria-label="Films ou séries">
            <button type="button" aria-pressed={type === 'films'} onClick={() => changerAdresse({ type: '' })}>
              Films <span className="compte">{films.length}</span>
            </button>
            <button type="button" aria-pressed={type === 'series'} onClick={() => changerAdresse({ type: 'series' })}>
              Séries <span className="compte">{series.length}</span>
            </button>
          </div>
        )}
        <div className="filtres" role="group" aria-label="Filtrer par état">
          {FILTRES.map(([id, nom]) => (
            <button key={id} type="button" className="pastille" aria-pressed={filtre === id} onClick={() => changerAdresse({ etat: id === 'tous' ? '' : id })}>
              {nom} <span className="compte">{nombres[id]}</span>
            </button>
          ))}
        </div>
        <div className="bibliotheque-outils">
          <label className="filtre-texte">
            <Icone nom="chercher" taille={16} />
            <span className="invisible">{type === 'series' ? 'Filtrer mes séries' : 'Filtrer mes films'}</span>
            <input type="search" placeholder={type === 'series' ? 'Filtrer mes séries' : 'Filtrer mes films'} value={texte} onChange={(e) => setTexte(e.target.value)} />
          </label>
          <label className="tri">
            <span className="invisible">Trier par</span>
            <select value={tri} onChange={(e) => changerAdresse({ tri: e.target.value === 'ajout' ? '' : e.target.value })}>
              {Object.entries(TRIS).map(([id, [nom]]) => (
                <option key={id} value={id}>
                  {nom}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      {liste.length ? (
        <div className="grille">
          {liste.map((f) => (
            <Carte key={cle(f)} film={f} />
          ))}
        </div>
      ) : (
        <p className="vide">{type === 'series' ? 'Aucune série ne correspond.' : 'Aucun film ne correspond.'}</p>
      )}
    </section>
  )
}

/** La teinte de la dernière visite, pour que la suivante s'en éloigne nettement. */
let derniere = null
/** Quatre teintes qui vont ensemble : deux voisines, et deux qui leur répondent. */
function tirerTeintes() {
  derniere = derniere === null ? Math.random() * 360 : (derniere + 80 + Math.random() * 200) % 360
  return [0, 45, 150, 285].map((ecart) => Math.round(derniere + ecart + Math.random() * 20) % 360)
}

/** La lumière de l'accueil : des nappes de couleur qui dérivent, comme un écran vu de loin. D'autres couleurs à chaque visite. */
function Lumiere() {
  const [teintes] = useState(tirerTeintes)
  return (
    <div className="lumiere" aria-hidden="true">
      {teintes.map((t, i) => (
        <span key={i} style={{ '--teinte': t }} />
      ))}
    </div>
  )
}

export function Bibliotheque() {
  const { etat, prefs, telechargementDe, estArrive } = useSeance()
  const [q, setQ] = useTexte('q', true)
  const champ = useRef(null)
  const [type, setType] = useType()
  const recherche = useRecherche(q, type)
  const cherche = q.trim().length > 0

  const films = etat?.films
  const series = etat?.series ?? []
  const enRoute = etat ? arrivees(etat) : []
  const prets = (films ?? []).filter((f) => categorie(f, telechargementDe(f)) === 'pret').sort((a, b) => estArrive(b.id) - estArrive(a.id))
  const soucis = [...(films ?? []), ...series].filter((f) => categorie(f, telechargementDe(f)) === 'souci')
  const avenir = (films ?? []).filter((f) => f.etat === 'attente')

  return (
    <div className={`accueil ${cherche ? 'cherche' : ''}`}>
      <div className="accueil-recherche">
        <Lumiere />
        <div className="accueil-texte" aria-hidden={cherche}>
          <div>
            <h1>On regarde quoi ce soir ?</h1>
            <p>Un film ou une série : tape un titre. Séance trouve une version, la télécharge et ajoute les sous-titres dans tes langues.</p>
          </div>
        </div>
        <Recherche q={q} setQ={setQ} champ={champ} type={type} setType={setType} />
        <Preferences {...prefs} />
        {cherche && q.trim().length < 2 && <p className="texte-second centre">Encore une lettre.</p>}
      </div>

      {cherche ? (
        <section aria-label="Résultats" className="resultats">
          <Resultats {...recherche} changer={() => setType(type === 'series' ? 'films' : 'series')} />
        </section>
      ) : !etat ? null : !films ? (
        <p className="vide">La liste reviendra dès que Radarr répondra.</p>
      ) : !films.length && !series.length ? (
        <p className="vide">Ta bibliothèque est vide. Cherche un film ou une série juste au-dessus pour l’ajouter.</p>
      ) : (
        <div className="rangees">
          {enRoute.length > 0 && (
            <Rangee titre="Arrivées" nombre={enRoute.length} large action={<a className="lien" href="#/arrivees">Tout voir</a>}>
              {enRoute.map((a) => (
                <CarteArrivee key={a.cle} arrivee={a} />
              ))}
            </Rangee>
          )}
          {prets.length > 0 && (
            <Rangee titre="Prêts à regarder" nombre={prets.length}>
              {prets.map((f) => <Carte key={f.id} film={f} />)}
            </Rangee>
          )}
          {soucis.length > 0 && (
            <Rangee titre="À régler" nombre={soucis.length}>
              {soucis.map((f) => <Carte key={cle(f)} film={f} />)}
            </Rangee>
          )}
          {films.length > 0 && (
            <Rangee titre="Films ajoutés récemment">
              {films.slice(0, 20).map((f) => <Carte key={f.id} film={f} />)}
            </Rangee>
          )}
          {series.length > 0 && (
            <Rangee titre="Tes séries" nombre={series.length}>
              {series.map((f) => <Carte key={cle(f)} film={f} />)}
            </Rangee>
          )}
          {avenir.length > 0 && (
            <Rangee titre="À venir" nombre={avenir.length}>
              {avenir.map((f) => <Carte key={f.id} film={f} />)}
            </Rangee>
          )}
          <ToutLaBibliotheque films={films} series={series} />
        </div>
      )}
    </div>
  )
}
