import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useSeance } from '../App.jsx'
import { minuscule } from '../langue.js'
import { accord, api, pct } from '../outils.js'
import { Dialogue } from './Dialogue.jsx'
import { Icone } from './Icone.jsx'

/** Les langues des pistes (codes des fichiers MKV). */
const NOMS = {
  fre: 'Français', eng: 'Anglais', spa: 'Espagnol', ger: 'Allemand', ita: 'Italien', por: 'Portugais', dut: 'Néerlandais', ara: 'Arabe', jpn: 'Japonais',
  kor: 'Coréen', chi: 'Chinois', rus: 'Russe', pol: 'Polonais', tur: 'Turc', swe: 'Suédois', dan: 'Danois', nor: 'Norvégien', fin: 'Finnois', gre: 'Grec',
  heb: 'Hébreu', hin: 'Hindi', cze: 'Tchèque', hun: 'Hongrois', rum: 'Roumain', ukr: 'Ukrainien'
}
/** La langue originale d'un film, telle que Radarr la nomme. */
const ORIGINALES = {
  French: 'fre', English: 'eng', Spanish: 'spa', 'Spanish (Latino)': 'spa', German: 'ger', Italian: 'ita', Portuguese: 'por', 'Portuguese (Brazil)': 'por', Dutch: 'dut',
  Flemish: 'dut', Arabic: 'ara', Japanese: 'jpn', Korean: 'kor', Chinese: 'chi', Russian: 'rus', Polish: 'pol', Turkish: 'tur', Swedish: 'swe', Danish: 'dan',
  Norwegian: 'nor', Finnish: 'fin', Greek: 'gre', Hebrew: 'heb', Hindi: 'hin', Czech: 'cze', Hungarian: 'hun', Romanian: 'rum', Ukrainian: 'ukr'
}
export const nomLangue = (code) => (code ? (NOMS[code] ?? code) : 'Langue inconnue')
const FORMATS = { subrip: 'SRT', ass: 'ASS', hdmv_pgs_subtitle: 'PGS', dvd_subtitle: 'DVD', eac3: 'E-AC3', ac3: 'AC3', dts: 'DTS', truehd: 'TrueHD', aac: 'AAC', flac: 'FLAC', opus: 'Opus' }
const CANAUX = { 1: 'mono', 2: 'stéréo', 6: '5.1', 8: '7.1' }
/** Une piste forcée ne traduit que quelques passages : elle ne remplace pas de vrais sous-titres. */
const complet = (p) => p.type === 'sous-titre' && !p.force
const PREMIERS = 6

const lireFichier = (f) =>
  new Promise((ok, non) => {
    const r = new FileReader()
    r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1))
    r.onerror = () => non(new Error('Ce fichier de sous-titres ne peut pas être lu.'))
    r.readAsDataURL(f)
  })

/** La fenêtre glisse vers sa nouvelle hauteur quand son contenu change, au lieu de sauter. Rend la référence du contenu à suivre. */
function useGlisse(pret) {
  const contenu = useRef(null)
  useLayoutEffect(() => {
    const corps = contenu.current.closest('.dialogue-corps')
    const ajuster = () => {
      const avant = corps.offsetHeight
      corps.style.transition = 'none'
      corps.style.height = 'auto'
      const apres = corps.offsetHeight
      corps.style.height = `${avant}px`
      void corps.offsetHeight
      corps.style.transition = ''
      corps.style.height = `${apres}px`
    }
    const suivi = new ResizeObserver(ajuster)
    suivi.observe(contenu.current)
    window.addEventListener('resize', ajuster)
    return () => {
      suivi.disconnect()
      window.removeEventListener('resize', ajuster)
    }
  }, [pret])
  return contenu
}

function Piste({ groupe, coche, choisir, nom, detail, neuf, retiree, children }) {
  return (
    <li className={`ligne-piste${retiree ? ' retiree' : ''}`}>
      <label>
        <input type="radio" name={groupe} checked={coche} disabled={retiree} onChange={choisir} />
        <span>
          <strong>{nom}</strong>
          {neuf && <em>À ajouter</em>}
          {detail && <small>{detail}</small>}
        </span>
      </label>
      {children}
    </li>
  )
}

function Contenu({ f, fermer }) {
  const { agir, confirmer } = useSeance()
  const [fichier, setFichier] = useState(null)
  const [erreur, setErreur] = useState('')
  const [reglages, setReglages] = useState(null)
  const [retirees, setRetirees] = useState([])
  /** [{ langue, resultat } ou { langue, nom, contenu }] : un seul par langue. */
  const [ajouts, setAjouts] = useState([])
  const [audio, setAudio] = useState(null)
  /** Le numéro d'une piste, ou la langue d'un ajout, ou null : aucun. */
  const [lus, setLus] = useState(null)
  const [langue, setLangue] = useState('')
  const [recherche, setRecherche] = useState(null)
  const [tous, setTous] = useState(false)
  const [envoi, setEnvoi] = useState(false)
  const choixFichier = useRef(null)
  const ajout = useRef(null)
  const contenu = useGlisse(Boolean(fichier) || Boolean(erreur))

  useEffect(() => {
    let parti = false
    api('GET', `films/${f.id}/pistes`).then(
      (r) => {
        if (parti) return
        setFichier(r)
        setAudio(r.pistes.find((p) => p.type === 'audio' && p.defaut)?.index ?? r.pistes.find((p) => p.type === 'audio')?.index ?? null)
        setLus(r.pistes.find((p) => p.type === 'sous-titre' && p.defaut)?.index ?? null)
      },
      (e) => !parti && setErreur(e.message)
    )
    api('GET', 'reglages/langues').then((r) => !parti && setReglages(r), () => {})
    return () => (parti = true)
  }, [f.id])

  const enRecherche = recherche?.etat === 'encours'
  useEffect(() => {
    if (!enRecherche) return
    const m = setInterval(() => api('GET', `films/${f.id}/sous-titres/recherche`).then((r) => r && setRecherche(r), () => {}), 1000)
    return () => clearInterval(m)
  }, [enRecherche, f.id])

  // La recherche commence ou aboutit : elle vient en haut de la fenêtre.
  const etape = recherche?.etat
  useEffect(() => {
    if (etape) ajout.current.closest('.dialogue-defile').scrollTo({ top: ajout.current.offsetTop - contenu.current.offsetTop, behavior: 'smooth' })
  }, [etape])

  const depart = useMemo(() => fichier && { audio: fichier.pistes.find((p) => p.type === 'audio' && p.defaut)?.index ?? fichier.pistes.find((p) => p.type === 'audio')?.index ?? null, lus: fichier.pistes.find((p) => p.type === 'sous-titre' && p.defaut)?.index ?? null }, [fichier])

  if (erreur) return <p ref={contenu} className="souci">{erreur}</p>
  if (!fichier) return <p ref={contenu} className="texte-second" role="status">Lecture du fichier…</p>

  const garde = (p) => !retirees.includes(p.index)
  const pistes = (type) => fichier.pistes.filter((p) => p.type === type)
  const presente = (code) => fichier.pistes.some((p) => complet(p) && garde(p) && p.langue === code) || ajouts.some((a) => a.langue === code)
  const gardees = pistes('audio').filter(garde)
  const detail = (p) => [p.force && 'Forcés : seulement quelques passages', p.sourds && 'Pour sourds et malentendants', FORMATS[p.format] ?? p.format.toUpperCase(), CANAUX[p.canaux], p.titre && p.titre !== nomLangue(p.langue) && p.titre].filter(Boolean).join(' · ')

  const retirer = (l) => {
    const suite = [...new Set([...retirees, ...l])]
    setRetirees(suite)
    if (suite.includes(audio)) setAudio(pistes('audio').find((p) => !suite.includes(p.index))?.index ?? null)
    if (suite.includes(lus)) setLus(null)
  }
  const remettre = (p) => {
    setRetirees(retirees.filter((i) => i !== p.index))
    // Pas deux fois la même langue : la piste d'origine reprend la place de celle qui devait la remplacer.
    if (complet(p) && ajouts.some((a) => a.langue === p.langue)) enlever(p.langue)
  }
  const enlever = (code) => {
    setAjouts(ajouts.filter((a) => a.langue !== code))
    if (lus === code) setLus(null)
  }
  const ajouter = (a) => {
    const remplacees = pistes('sous-titre').filter((p) => complet(p) && garde(p) && p.langue === a.langue).map((p) => p.index)
    retirer(remplacees)
    setAjouts([...ajouts.filter((x) => x.langue !== a.langue), a])
    if (remplacees.includes(lus) || (lus === null && depart.lus === null && !ajouts.length)) setLus(a.langue)
    setRecherche(null)
    setLangue('')
  }
  const chercher = (code) => {
    setLangue(code)
    setTous(false)
    setRecherche({ langue: code, etat: 'encours', trouves: 0, prets: 0, resultats: [] })
    void agir(() => api('POST', `films/${f.id}/sous-titres/chercher`, { langue: code }).catch((e) => {
      setRecherche(null)
      throw e
    }))
  }
  const prendreFichier = (e) => {
    const x = e.target.files[0]
    e.target.value = ''
    if (!x) return
    void agir(async () => {
      if (x.size > 1_500_000) throw new Error('Ce fichier de sous-titres ne peut pas être lu.')
      ajouter({ langue, nom: x.name, contenu: await lireFichier(x) })
    })
  }

  // Ce que les réglages retireraient. Version originale inconnue : l'audio reste entier.
  const originale = ORIGINALES[f.langue]
  const autres = !reglages ? [] : fichier.pistes.filter((p) => {
    if (!garde(p) || !p.langue) return false
    if (p.type === 'sous-titre') return reglages.retirer && !reglages.sousTitres.includes(p.langue)
    if (!reglages.audio.length || (reglages.originale && !originale)) return false
    return !reglages.audio.includes(p.langue) && !(reglages.originale && p.langue === originale)
  })
  const retirables = autres.filter((p) => p.type === 'sous-titre' || pistes('audio').some((a) => garde(a) && !autres.includes(a)))

  const change = retirees.length > 0 || ajouts.length > 0 || audio !== depart.audio || lus !== depart.lus
  const enregistrer = async () => {
    setEnvoi(true)
    const fait = await agir(async () => {
      if (retirees.length) {
        const noms = fichier.pistes.filter((p) => !garde(p)).map((p) => `${p.type === 'audio' ? 'audio' : 'sous-titres'} (${minuscule(nomLangue(p.langue))})`)
        if (!(await confirmer('Retirer ces pistes du fichier ?', `${'Elles seront effacées définitivement :'} ${noms.join(', ')}.`, 'Retirer'))) return false
      }
      await api('PUT', `films/${f.id}/pistes`, {
        taille: fichier.taille,
        pistes: fichier.pistes.map((p) => ({ index: p.index, garder: garde(p), defaut: p.index === (p.type === 'audio' ? audio : lus) })),
        ajouts: ajouts.map((a) => ({ langue: a.langue, defaut: lus === a.langue, ...(a.resultat ? { resultat: a.resultat.id } : { nom: a.nom, contenu: a.contenu }) }))
      })
    }, 'Le film est mis à jour en arrière-plan. Ça prend une minute ou deux.')
    setEnvoi(false)
    if (fait) fermer()
  }

  const corbeille = (p) =>
    garde(p) ? (
      <button type="button" className="bouton-icone danger" disabled={p.type === 'audio' && gardees.length < 2} title="Retirer du fichier" aria-label={`Retirer : ${nomLangue(p.langue)}`} onClick={() => retirer([p.index])}>
        <Icone nom="corbeille" taille={16} />
      </button>
    ) : (
      <button type="button" className="bouton discret petit" onClick={() => remettre(p)}>
        Remettre
      </button>
    )
  const visibles = recherche ? (tous ? recherche.resultats : recherche.resultats.slice(0, PREMIERS)) : []

  return (
    <div className="dialogue-colonne">
      <div className="dialogue-defile pistes">
        <div ref={contenu}>
        <section aria-labelledby="pistes-audio">
          <h3 id="pistes-audio">Audio</h3>
          <p>La piste cochée est lue par défaut.</p>
          <ul>
            {pistes('audio').map((p) => (
              <Piste key={p.index} groupe="audio" coche={audio === p.index} choisir={() => setAudio(p.index)} nom={nomLangue(p.langue)} detail={detail(p)} retiree={!garde(p)}>
                {corbeille(p)}
              </Piste>
            ))}
          </ul>
        </section>
        <section aria-labelledby="pistes-st">
          <h3 id="pistes-st">Sous-titres</h3>
          <p>Ceux qui sont cochés s’affichent par défaut.</p>
          <ul>
            <Piste groupe="st" coche={lus === null} choisir={() => setLus(null)} nom={'Aucun'} />
            {pistes('sous-titre').map((p) => (
              <Piste key={p.index} groupe="st" coche={lus === p.index} choisir={() => setLus(p.index)} nom={nomLangue(p.langue)} detail={detail(p)} retiree={!garde(p)}>
                {garde(p) && complet(p) && fichier.langues.includes(p.langue) && (
                  <button type="button" className="bouton discret petit" disabled={enRecherche} aria-label={`Remplacer : ${nomLangue(p.langue)}`} onClick={() => chercher(p.langue)}>
                    Remplacer
                  </button>
                )}
                {corbeille(p)}
              </Piste>
            ))}
            {ajouts.map((a) => (
              <Piste key={a.langue} groupe="st" coche={lus === a.langue} choisir={() => setLus(a.langue)} nom={nomLangue(a.langue)} neuf detail={a.resultat ? `${a.resultat.source} · ${a.resultat.nom}` : a.nom}>
                <button type="button" className="bouton-icone" title="Ne pas ajouter" aria-label={`Ne pas ajouter : ${nomLangue(a.langue)}`} onClick={() => enlever(a.langue)}>
                  <Icone nom="effacer" taille={16} />
                </button>
              </Piste>
            ))}
          </ul>
        </section>
        <section aria-labelledby="pistes-ajout" ref={ajout}>
          <h3 id="pistes-ajout">Ajouter des sous-titres</h3>
          <div className="pistes-ajout">
            <select aria-label="Langue des sous-titres" value={langue} disabled={enRecherche} onChange={(e) => (setLangue(e.target.value), setRecherche(null))}>
              <option value="">Choisis une langue</option>
              {fichier.langues
                .map((c) => [c, nomLangue(c)])
                .sort((a, b) => a[1].localeCompare(b[1]))
                .map(([c, nom]) => (
                  <option key={c} value={c} disabled={presente(c)}>
                    {presente(c) ? `${nom} · ${'déjà dans le film'}` : nom}
                  </option>
                ))}
            </select>
            <button type="button" className="bouton" disabled={!langue || enRecherche} onClick={() => chercher(langue)}>
              <Icone nom="chercher" taille={16} />
              Chercher en ligne
            </button>
            <button type="button" className="bouton discret" disabled={!langue || enRecherche} onClick={() => choixFichier.current.click()}>
              <Icone nom="dossier" taille={16} />
              Utiliser mon fichier
            </button>
            <input ref={choixFichier} type="file" accept=".srt,.vtt" hidden onChange={prendreFichier} />
          </div>
          {recherche && (
            <div className="pistes-recherche">
              <p role="status" className={recherche.etat === 'erreur' ? 'souci' : 'texte-second'}>
                {enRecherche
                  ? recherche.trouves
                    ? `${nomLangue(recherche.langue)} : ${accord(recherche.trouves, 'fichier trouvé', 'fichiers trouvés')}, calage sur les voix…`
                    : `${nomLangue(recherche.langue)} : recherche sur une dizaine de sites…`
                  : recherche.etat === 'erreur'
                    ? 'La recherche n’a pas abouti. Réessaie dans un moment.'
                    : recherche.resultats.length
                      ? 'Les mieux calés sur les voix d’abord :'
                      : 'Aucun sous-titre trouvé dans cette langue.'}
              </p>
              <ul>
                {visibles.map((r) => (
                  <li key={r.id} className="ligne-piste">
                    <span>
                      <strong>{r.calage === null ? r.source : `${'Calé à'} ${pct(r.calage)}`}</strong>
                      {r.exact && <em>Fait pour ce fichier</em>}
                      <small>{[r.calage !== null && r.source, r.auto && 'Traduction automatique', r.sourds && 'Pour sourds et malentendants', r.nom].filter(Boolean).join(' · ')}</small>
                    </span>
                    <button type="button" className="bouton discret petit" aria-label={`Prendre : ${r.nom}`} onClick={() => ajouter({ langue: recherche.langue, resultat: r })}>
                      Prendre
                    </button>
                  </li>
                ))}
              </ul>
              {!tous && recherche.resultats.length > PREMIERS && (
                <button type="button" className="bouton discret petit" onClick={() => setTous(true)}>
                  Voir les autres
                </button>
              )}
            </div>
          )}
        </section>
        </div>
      </div>
      <div className="dialogue-pied">
        <button type="button" className="bouton ambre" disabled={!change || envoi} onClick={enregistrer}>
          Enregistrer
        </button>
        {retirables.length > 0 && (
          <button type="button" className="bouton discret" title={retirables.map((p) => nomLangue(p.langue)).join(', ')} onClick={() => retirer(retirables.map((p) => p.index))}>
            Retirer les autres langues
          </button>
        )}
        <button type="button" className="bouton discret" onClick={fermer}>
          Annuler
        </button>
      </div>
    </div>
  )
}

/** Les pistes d'un film déjà là : choisir l'audio et les sous-titres lus, en ajouter, en retirer. */
export function Pistes({ f, ouvert, fermer }) {
  return (
    <Dialogue ouvert={ouvert} fermer={fermer} titre="Audio et sous-titres" classe="dialogue-pistes">
      <Contenu f={f} fermer={fermer} />
    </Dialogue>
  )
}
