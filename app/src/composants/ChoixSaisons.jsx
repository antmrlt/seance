import { useEffect, useState } from 'react'
import { useSeance } from '../App.jsx'
import { accord, api } from '../outils.js'
import { nomProfil } from '../preferences.jsx'
import { BoutonIci } from './BoutonIci.jsx'
import { Dialogue, useDernier } from './Dialogue.jsx'

const LANGUE = { vf: 'en VF', vo: 'en VO', tous: 'toutes langues' }
/** Par défaut : toute la série si elle est courte, sinon la première saison pour commencer. */
const parDefaut = (saisons) => new Set(saisons.length <= 3 ? saisons.map((x) => x.numero) : saisons.slice(0, 1).map((x) => x.numero))

/** Ajouter une série : on coche les saisons voulues ; les nouveaux épisodes suivent ensuite tout seuls. */
export function ChoixSaisons({ cible, prefs, fermer }) {
  const { agir } = useSeance()
  const vue = useDernier(cible)
  const [saisons, setSaisons] = useState(null)
  const [choisies, setChoisies] = useState(() => new Set())
  const [erreur, setErreur] = useState('')
  const [envoi, setEnvoi] = useState(false)

  useEffect(() => {
    if (!cible) return
    let fini = false
    setErreur('')
    setEnvoi(false)
    const prendre = (l) => {
      if (fini) return
      setSaisons(l)
      setChoisies(parDefaut(l))
    }
    if (cible.saisons) prendre(cible.saisons)
    else {
      setSaisons(null)
      api('GET', `series/lookup/${cible.tvdbId}`).then((s) => prendre(s.saisons), (e) => !fini && setErreur(e.message))
    }
    return () => {
      fini = true
    }
  }, [cible])

  const basculer = (n) =>
    setChoisies((x) => {
      const s = new Set(x)
      if (s.has(n)) s.delete(n)
      else s.add(n)
      return s
    })
  const ajouter = async (ici) => {
    setEnvoi(true)
    const ok = await agir(
      () => api('POST', 'series', { tvdbId: vue.tvdbId, profil: prefs.profil, langue: prefs.langue, taille: prefs.leger ? 'leger' : undefined, saisons: [...choisies], ici: ici || undefined }),
      ici ? `${vue.titre} arrivera ici dès que c’est prêt, puis disparaîtra du serveur.` : `${vue.titre} ajoutée : ${accord(choisies.size, 'saison', 'saisons')} en route.`
    )
    setEnvoi(false)
    if (ok) fermer(true)
  }

  const profil = prefs.profils.find((p) => String(p.id) === String(prefs.profil))
  const derniere = saisons?.at(-1)?.numero
  return (
    <Dialogue ouvert={Boolean(cible)} fermer={() => fermer(false)} titre={vue ? `Ajouter ${vue.titre}` : ''} classe="dialogue-etroit dialogue-saisons">
      <p className="texte-second">Coche les saisons à télécharger. Les nouveaux épisodes arriveront ensuite tout seuls.</p>
      {erreur && <p className="souci">{erreur}</p>}
      {!saisons && !erreur && <p className="texte-tertiaire">Chargement des saisons…</p>}
      {saisons && saisons.length > 1 && (
        <div className="filtres" role="group" aria-label="Sélection rapide">
          <button type="button" className="pastille" aria-pressed={choisies.size === saisons.length} onClick={() => setChoisies(new Set(saisons.map((x) => x.numero)))}>
            Toutes
          </button>
          <button type="button" className="pastille" aria-pressed={choisies.size === 1 && choisies.has(derniere)} onClick={() => setChoisies(new Set([derniere]))}>
            La dernière
          </button>
          <button type="button" className="pastille" aria-pressed={choisies.size === 0} onClick={() => setChoisies(new Set())}>
            Aucune
          </button>
        </div>
      )}
      {saisons?.length === 0 && <p className="texte-second">Aucune saison annoncée pour l’instant : les épisodes arriveront à leur sortie.</p>}
      {saisons?.length > 0 && (
        <ul className="saisons-choix dialogue-defile">
          {saisons.map((x) => (
            <li key={x.numero}>
              <label>
                <input type="checkbox" checked={choisies.has(x.numero)} onChange={() => basculer(x.numero)} />
                <span>Saison {x.numero}</span>
                {x.total > 0 && <span className="texte-tertiaire">{accord(x.total, 'épisode', 'épisodes')}</span>}
              </label>
            </li>
          ))}
        </ul>
      )}
      <p className="texte-tertiaire saisons-reglages">
        {[profil && nomProfil(profil.nom), LANGUE[prefs.langue], prefs.leger ? 'le plus léger' : 'meilleure qualité'].filter(Boolean).join(' · ')}
      </p>
      <div className="boutons">
        <button type="button" className="bouton ambre" onClick={() => ajouter(false)} disabled={envoi || !saisons || (saisons.length > 0 && !choisies.size)}>
          {envoi ? 'Ajout…' : saisons?.length ? `Ajouter ${accord(choisies.size, 'saison', 'saisons')}` : 'Ajouter la série'}
        </button>
        <BoutonIci prendre={() => ajouter(true)} disabled={envoi || !saisons || (saisons.length > 0 && !choisies.size)} />
        <button type="button" className="bouton discret" onClick={() => fermer(false)}>
          Annuler
        </button>
      </div>
    </Dialogue>
  )
}
