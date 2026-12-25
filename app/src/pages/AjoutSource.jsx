import { useCallback, useEffect, useRef, useState } from 'react'
import { useSeance } from '../App.jsx'
import { Catalogue, TEXTE_ACCES } from '../composants/Catalogue.jsx'
import { Dialogue, useDernier } from '../composants/Dialogue.jsx'
import { Icone } from '../composants/Icone.jsx'
import { api } from '../outils.js'

const PAGE = '#/sources/ajouter'
/** « #/sources/ajouter/12 » → « 12 » : la source ouverte est dans l'adresse, Précédent ramène donc à la liste. */
const ouverteDe = (hash) => (hash.startsWith(`${PAGE}/`) ? hash.slice(PAGE.length + 1) : null)

const departs = (champs) =>
  Object.fromEntries(champs.filter((c) => c.type !== 'info').map((c) => [c.nom, c.type === 'checkbox' ? c.valeur === true : c.options.length ? Math.max(0, c.options.findIndex((o) => o.valeur === c.valeur)) : (c.valeur ?? '')]))
/** Ce qu'il faut regarder : l'adresse et ce qui s'écrit. Le reste a déjà une bonne valeur. */
const essentiel = (c) => c.type === 'info' || c.nom === 'baseUrl' || (!c.options.length && ['textbox', 'password', 'cardigannCaptcha'].includes(c.type))

/** Les champs qui reviennent d'un site à l'autre ; les autres gardent le nom que leur donne Prowlarr. */
const LIBELLES = {
  Username: 'Identifiant', Password: 'Mot de passe', Email: 'Adresse e-mail', 'API Key': 'Clé API', 'Base Url': 'Adresse du site', '2FA code': 'Code à deux facteurs',
  'Search freeleech only': 'Seulement les téléchargements « freeleech »', 'Sort requested from site': 'Tri demandé au site', 'Order requested from site': 'Ordre demandé au site'
}
const libelle = (c) => LIBELLES[c.libelle] ?? c.libelle

function Champ({ c, valeur, changer }) {
  const aide = c.aide && <small>{c.aide}</small>
  if (c.type === 'info')
    return (
      <p className="champ-note">
        <strong>{libelle(c)}</strong> {c.aide}
      </p>
    )
  if (c.type === 'checkbox')
    return (
      <label className="champ case">
        <input type="checkbox" checked={valeur} onChange={(e) => changer(e.target.checked)} />
        <span>{libelle(c)}</span>
        {aide}
      </label>
    )
  return (
    <label className="champ">
      {libelle(c)}
      {c.options.length ? (
        <select value={valeur} onChange={(e) => changer(Number(e.target.value))}>
          {c.options.map((o, i) => (
            <option key={i} value={i}>
              {o.nom}
            </option>
          ))}
        </select>
      ) : (
        <input type={c.type === 'password' ? 'password' : c.type === 'number' ? 'number' : 'text'} step="any" autoComplete="off" value={valeur ?? ''} onChange={(e) => changer(e.target.value)} />
      )}
      {aide}
    </label>
  )
}

function Formulaire({ n, brouillons, fermer, fini }) {
  const { dire, actualiser } = useSeance()
  const [s, setS] = useState(null)
  const [valeurs, setValeurs] = useState({})
  const [attente, setAttente] = useState(false)
  const [erreur, setErreur] = useState('')
  const formulaire = useRef(null)
  useEffect(() => {
    let parti = false
    api('GET', `sources/catalogue/${n}`).then(
      (x) => {
        if (parti) return
        setS(x)
        setValeurs(brouillons.get(n) ?? departs(x.champs))
      },
      (e) => {
        if (parti) return
        dire(e.message, true)
        fermer()
      }
    )
    return () => {
      parti = true
    }
  }, [n, brouillons, dire, fermer])
  // Le clavier arrive sur le premier champ à remplir ou, s'il n'y en a pas, sur le bouton.
  useEffect(() => {
    if (s) formulaire.current?.querySelector('.essentiels :is(input, select), [type="submit"]')?.focus()
  }, [s])
  if (!s) return <p className="texte-second">Chargement…</p>

  const changer = (nom, v) => {
    const suite = { ...valeurs, [nom]: v }
    // Quitter puis revenir retrouve ce qu'on avait écrit.
    brouillons.set(n, suite)
    setValeurs(suite)
  }
  const envoyer = async (e) => {
    e.preventDefault()
    setAttente(true)
    setErreur('')
    const envoi = Object.fromEntries(
      s.champs
        .filter((c) => c.type !== 'info')
        .map((c) => {
          const v = valeurs[c.nom]
          if (c.options.length) return [c.nom, c.options[v]?.valeur]
          if (c.type === 'number') return [c.nom, v === '' ? null : Number(v)]
          return [c.nom, v]
        })
    )
    try {
      await api('POST', 'sources', { n: Number(n), valeurs: envoi })
      brouillons.delete(n)
      dire(`${s.nom} est ajoutée.`)
      void actualiser()
      fini(n)
    } catch (x) {
      // Près du bouton, et tant qu'on n'a pas réessayé : un mot de passe refusé se corrige ici.
      if (!x.annule) setErreur(x.message)
    }
    setAttente(false)
  }
  // Une seule adresse possible : rien à choisir.
  const montres = s.champs.filter((c) => !(c.nom === 'baseUrl' && c.options.length === 1))
  const premiers = montres.filter(essentiel)
  const options = montres.filter((c) => !essentiel(c))
  const champ = (c) => <Champ key={c.nom} c={c} valeur={valeurs[c.nom]} changer={(v) => changer(c.nom, v)} />
  return (
    <form ref={formulaire} className="dialogue-colonne" onSubmit={envoyer}>
      <div className="dialogue-defile">
        <p className="texte-second">{[TEXTE_ACCES[s.acces], s.description].filter(Boolean).join('. ')}</p>
        <div className="essentiels">{premiers.map(champ)}</div>
        {!premiers.some((c) => c.type !== 'info') && <p className="champ">Rien à remplir : elle est prête à être ajoutée.</p>}
        {options.length > 0 && (
          <details className="champs-options">
            <summary>
              Options <span className="compte">{options.length}</span>
            </summary>
            {options.map(champ)}
          </details>
        )}
      </div>
      <div className="dialogue-pied">
        {erreur && (
          <p className="souci" role="alert">
            {erreur}
          </p>
        )}
        <button type="submit" className="bouton ambre" disabled={attente}>
          {attente ? 'Test en cours…' : 'Tester et ajouter'}
        </button>
        <button type="button" className="bouton discret" onClick={fermer}>
          Retour à la liste
        </button>
      </div>
    </form>
  )
}

/** Ajouter une source : le catalogue occupe la page, chaque source s'ouvre par-dessus. La quitter ramène à la liste. */
export function AjoutSource() {
  const [n, setN] = useState(() => ouverteDe(location.hash))
  const [nom, setNom] = useState('')
  const [ajoutees, setAjoutees] = useState(() => new Set())
  const [brouillons] = useState(() => new Map())
  /** Ouverte depuis la liste : la fermer revient en arrière au lieu d'allonger l'historique. */
  const depuisListe = useRef(false)
  const enRetour = useRef(false)
  const vue = useDernier(n)

  useEffect(() => {
    const suivre = () => {
      const suivante = ouverteDe(location.hash)
      enRetour.current = false
      if (!suivante) depuisListe.current = false
      setN(suivante)
    }
    addEventListener('hashchange', suivre)
    return () => removeEventListener('hashchange', suivre)
  }, [])

  const choisir = useCallback((s) => {
    depuisListe.current = true
    location.hash = `${PAGE}/${s.n}`
  }, [])
  // Appelée aussi quand la fenêtre finit de se fermer : il n'y a alors plus rien à quitter.
  const fermer = useCallback(() => {
    if (!ouverteDe(location.hash) || enRetour.current) return
    enRetour.current = true
    if (depuisListe.current) history.back()
    else location.replace(PAGE)
  }, [])
  const fini = useCallback(
    (ajoutee) => {
      setAjoutees((x) => new Set(x).add(Number(ajoutee)))
      // Le test peut durer : entre-temps, on a pu ouvrir une autre source.
      if (ouverteDe(location.hash) === ajoutee) fermer()
    },
    [fermer]
  )

  return (
    <div className="ecran ecran-large">
      <a className="lien retour" href="#/sources">
        <Icone nom="gauche" taille={16} />
        Mes sources
      </a>
      <div className="ecran-tete">
        <h1>Ajouter une source</h1>
      </div>
      <Catalogue choisir={choisir} ouverte={n} ajoutees={ajoutees} nommer={setNom} />
      <Dialogue ouvert={Boolean(n)} fermer={fermer} titre={nom || 'Source'}>
        {vue && <Formulaire key={vue} n={vue} brouillons={brouillons} fermer={fermer} fini={fini} />}
      </Dialogue>
    </div>
  )
}
