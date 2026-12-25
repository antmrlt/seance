import { useEffect, useState } from 'react'
import { api } from './outils.js'

/** Ce qu'on veut quand on ajoute un film : la qualité, et la meilleure version ou la plus légère. Retenu d'une fois sur l'autre. */
export function usePreferences(actif) {
  const [profils, setProfils] = useState([])
  const [profil, setProfil] = useState('')
  const [leger, setLeger] = useState(() => localStorage.getItem('seance.taille') === 'leger')
  const [langue, setLangue] = useState(() => localStorage.getItem('seance.langue') ?? 'vo')
  const [notes, setNotes] = useState(() => (localStorage.getItem('seance.notes') === 'tmdb' ? 'tmdb' : 'allocine'))
  useEffect(() => {
    if (!actif) return
    let minuteur
    const charger = async () => {
      try {
        const p = await api('GET', 'profils')
        setProfils(p)
        const garde = Number(localStorage.getItem('seance.profil'))
        setProfil(String(p.find((x) => x.id === garde)?.id ?? p.find((x) => x.nom === 'HD-1080p')?.id ?? p[0]?.id ?? ''))
      } catch {
        minuteur = setTimeout(charger, 5000)
      }
    }
    void charger()
    return () => clearTimeout(minuteur)
  }, [actif])
  return {
    profils,
    profil,
    leger,
    choisirProfil: (v) => {
      setProfil(v)
      localStorage.setItem('seance.profil', v)
    },
    notes,
    choisirNotes: (v) => {
      setNotes(v)
      localStorage.setItem('seance.notes', v)
    },
    langue,
    choisirLangue: (v) => {
      setLangue(v)
      localStorage.setItem('seance.langue', v)
    },
    choisirLeger: (v) => {
      setLeger(v)
      localStorage.setItem('seance.taille', v ? 'leger' : 'meilleure')
    }
  }
}

export const nomProfil = (nom) => (nom === 'Any' ? 'Toutes qualités' : nom)
/** La résolution qu'un profil vise, d'après son nom (HD-1080p, Ultra-HD…). 0 si on ne sait pas. */
export const resolutionDe = (nom = '') => (/2160|ultra|4k/i.test(nom) ? 2160 : /1080/.test(nom) ? 1080 : /720/.test(nom) ? 720 : 0)
const LANGUES = [
  ['vf', 'VF'],
  ['vo', 'VO'],
  ['tous', 'Peu importe']
]

/** La ligne de réglages sous la recherche. */
export function Preferences({ profils, profil, choisirProfil, leger, choisirLeger, langue, choisirLangue }) {
  return (
    <div className="preferences">
      {profils.length > 0 && (
        <label className="preference">
          <span>Qualité</span>
          <select value={profil} onChange={(e) => choisirProfil(e.target.value)}>
            {profils.map((p) => (
              <option key={p.id} value={p.id}>
                {nomProfil(p.nom)}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="preference">
        <span id="pref-langue">Langue</span>
        <div className="segment" role="group" aria-labelledby="pref-langue">
          {LANGUES.map(([k, nom]) => (
            <button key={k} type="button" aria-pressed={langue === k} onClick={() => choisirLangue(k)}>
              {nom}
            </button>
          ))}
        </div>
      </div>
      <div className="preference">
        <span id="pref-fichier">Fichier</span>
        <div className="segment" role="group" aria-labelledby="pref-fichier">
          <button type="button" aria-pressed={!leger} onClick={() => choisirLeger(false)}>
            Meilleure qualité
          </button>
          <button type="button" aria-pressed={leger} onClick={() => choisirLeger(true)}>
            Le plus léger
          </button>
        </div>
      </div>
    </div>
  )
}
