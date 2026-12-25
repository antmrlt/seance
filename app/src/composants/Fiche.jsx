import { useMemo, useState } from 'react'
import { useSeance } from '../App.jsx'
import { minuscule } from '../langue.js'
import { arrivees, texteEtat } from '../modele.js'
import { NOMS_LANGUES } from './Langues.jsx'
import { api, DISTANT, dureeFilm, genre, langue, pct, taille } from '../outils.js'
import { ActionPrincipale } from './Carte.jsx'
import { useDernier } from './Dialogue.jsx'
import { Etapes } from './Etapes.jsx'
import { FenetreFilm, GrandEcran } from './GrandEcran.jsx'
import { Icone } from './Icone.jsx'
import { PanneauVersions, useVersions } from './Versions.jsx'

const liste = (codes) => codes.map((c) => NOMS_LANGUES[c] ?? c).join(', ')

const SOUS_TITRES = {
  encours: 'Recherche en cours',
  absent: 'Aucun',
  'not-found': 'Aucun assez bien synchronisé',
  error: 'Échec de l’ajout',
  nothing: 'Aucun',
  merged: 'Ajoutés, Radarr relit le fichier'
}

function VersionsDuFilm({ f }) {
  const { prefs } = useSeance()
  const aFichier = Boolean(f.sousTitres)
  const cible = useMemo(() => ({ filmId: f.id, titre: f.titre, titreOriginal: f.titreOriginal, annee: f.annee, aFichier }), [f.id])
  const versions = useVersions({ cible, prefs })
  const [prise, setPrise] = useState('')
  return <PanneauVersions versions={versions} page={{ prise: versions.liste.find((v) => v.guid === prise), prendre: (v) => setPrise(v.guid), verbe: aFichier ? 'Remplacer' : 'Choisir', bouton: true }} />
}

function Contenu({ f, fermer }) {
  const { etat, agir, confirmer, parFilm } = useSeance()
  // Un film déjà là : ses versions ne sont cherchées que si on veut en changer.
  const [changer, setChanger] = useState(false)
  const t = parFilm.get(f.id)
  const arrivee = etat ? arrivees(etat).find((a) => a.film.id === f.id) : null
  const st = f.sousTitres

  const infos = [['État', texteEtat(f, t)]]
  if (st) {
    infos.push(['Fichier', `${f.fichier} · ${taille(f.taille)}${f.qualite ? ` · ${f.qualite}` : ''}`])
    const details = `${st.source ? `, ${st.source}` : ''}${st.synchro ? `, calés à ${pct(st.synchro)} sur la voix` : ''}`
    infos.push(['Sous-titres', st.etat === 'ok' ? `${liste(st.langues)}${details}${st.manquantes.length ? ` · manquant : ${minuscule(liste(st.manquantes))}` : ''}` : SOUS_TITRES[st.etat]])
  }
  const avecVersions = ['introuvable', 'arrete'].includes(f.etat) || (f.etat === 'pret' && changer)

  const appliquer = () =>
    agir(async () => {
      if (st.filtre && !(await confirmer('Appliquer tes langues ?', 'Les pistes des langues que tu n’as pas choisies seront retirées de ce fichier.', 'Appliquer'))) return false
      await api('POST', `films/${f.id}/sous-titres`)
    }, st?.manquantes.length ? 'Recherche de sous-titres lancée.' : 'Tes langues sont appliquées en arrière-plan.')

  const supprimer = () =>
    agir(async () => {
      const texte = st ? `Le film et son fichier (${taille(f.taille)}) seront supprimés définitivement de ton PC.` : 'Le film sera retiré de ta liste.'
      if (!(await confirmer(`Supprimer ${f.titre} ?`, texte, 'Supprimer'))) return false
      await api('DELETE', `films/${f.id}?fichiers=${st ? 'oui' : 'non'}`)
      fermer()
    }, 'Film supprimé.')

  return (
    <GrandEcran
      film={f}
      fermer={fermer}
      infos={<span>{[f.annee, dureeFilm(f.duree), f.genres?.map(genre).join(', '), f.langue && `VO ${langue(f.langue)}`].filter(Boolean).join(' · ')}</span>}
      actions={
        <>
          <ActionPrincipale film={f} telechargement={t} petit={false} />
          {f.etat === 'pret' && !changer && (
            <button type="button" className="bouton discret" onClick={() => setChanger(true)}>
              <Icone nom="liste" taille={16} />
              Changer de version
            </button>
          )}
          {st && !['encours', 'merged'].includes(st.etat) && (st.manquantes.length > 0 || st.filtre) && (
            <button type="button" className="bouton discret" onClick={appliquer}>
              {st.manquantes.length ? 'Chercher des sous-titres' : 'Appliquer mes langues'}
            </button>
          )}
        </>
      }
      fin={
        <button type="button" className="bouton discret danger seul" onClick={supprimer} aria-label="Supprimer ce film" title="Supprimer">
          <Icone nom="corbeille" />
        </button>
      }
    >
      <section className="film-section" aria-label="Où en est ce film">
        {arrivee && (
          <div className="fiche-arrivee">
            <p className={arrivee.bloque ? 'souci' : 'texte-second'}>{arrivee.texte}</p>
            <Etapes etapes={arrivee.etapes} progression={t && t.etape === 'telechargement' ? t.progression : null} />
          </div>
        )}
        <dl className="fiche-infos">
          {infos.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        {DISTANT && st && <p className="astuce-telecharger">Pour choisir le dossier : clic droit sur « Télécharger ici », puis « Enregistrer le lien sous… ».</p>}
      </section>
      {avecVersions && (
        <section className="film-section" aria-labelledby="film-versions">
          <h3 id="film-versions">Versions sur tes sources</h3>
          <VersionsDuFilm f={f} />
        </section>
      )}
    </GrandEcran>
  )
}

/** La fiche d'un film de la bibliothèque, en pleine page. */
export function Fiche({ id, fermer }) {
  const { etat } = useSeance()
  const actuel = id ? etat?.films?.find((x) => x.id === id) : null
  const f = useDernier(actuel)
  return (
    <FenetreFilm film={f} ouvert={Boolean(actuel)} fermer={fermer}>
      {f && <Contenu key={f.id} f={f} fermer={fermer} />}
    </FenetreFilm>
  )
}
