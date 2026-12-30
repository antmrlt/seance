import { useMemo, useState } from 'react'
import { useSeance } from '../App.jsx'
import { minuscule } from '../langue.js'
import { arrivees, texteEtat } from '../modele.js'
import { api, DISTANT, dureeFilm, genre, langue, pct, taille } from '../outils.js'
import { ActionPrincipale } from './Carte.jsx'
import { useDernier } from './Dialogue.jsx'
import { Etapes } from './Etapes.jsx'
import { FenetreFilm, GrandEcran } from './GrandEcran.jsx'
import { Icone } from './Icone.jsx'
import { BoutonRegarder, Lecteur } from './Lecteur.jsx'
import { nomLangue, Pistes } from './Pistes.jsx'
import { PanneauVersions, useVersions } from './Versions.jsx'

const liste = (codes) => codes.map(nomLangue).join(', ')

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
  const { admin, etat, agir, confirmer, parFilm } = useSeance()
  // Un film déjà là : ses versions ne sont cherchées que si on veut en changer.
  const [changer, setChanger] = useState(false)
  const [pistes, setPistes] = useState(false)
  const [lecture, setLecture] = useState(null)
  const t = parFilm.get(f.id)
  const arrivee = etat ? arrivees(etat).find((a) => a.film.id === f.id) : null
  const st = f.sousTitres

  const infos = [['État', texteEtat(f, t)]]
  if (st) {
    infos.push(['Fichier', `${f.fichier} · ${taille(f.taille)}${f.qualite ? ` · ${f.qualite}` : ''}`])
    const details = `${st.source ? `, ${st.source}` : ''}${st.synchro ? `, calés à ${pct(st.synchro)} sur la voix` : ''}`
    infos.push(['Sous-titres', st.choix && st.etat === 'encours' ? 'Changement en cours' : st.langues.length || st.autres.length ? `${liste([...st.langues, ...st.autres])}${details}${st.manquantes.length ? ` · manquant : ${minuscule(liste(st.manquantes))}` : ''}` : SOUS_TITRES[st.etat]])
  }
  const avecVersions = f.gerable && (['introuvable', 'arrete'].includes(f.etat) || (f.etat === 'pret' && changer))
  // Là, en route, ou à lancer par qui gère ce film : la lecture commence pendant le téléchargement.
  const regardable = ['pret', 'telechargement'].includes(f.etat) || (f.gerable && ['introuvable', 'arrete'].includes(f.etat))
  const regarder = () => setLecture({ n: Date.now(), titre: f.titre, chemin: `films/${f.id}/regarder`, corps: {} })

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
          {regardable && <BoutonRegarder regarder={regarder} libelle={f.etat === 'pret' ? 'Regarder' : 'Regarder maintenant'} classe={f.etat === 'pret' ? 'discret' : 'ambre'} />}
          <ActionPrincipale film={f} telechargement={t} petit={false} />
          {f.gerable && f.etat === 'pret' && !changer && (
            <button type="button" className="bouton discret" onClick={() => setChanger(true)}>
              <Icone nom="liste" taille={16} />
              Changer de version
            </button>
          )}
          {f.gerable && st && st.etat !== 'encours' && (
            <button type="button" className="bouton discret" onClick={() => setPistes(true)}>
              <Icone nom="soustitres" taille={16} />
              Audio et sous-titres
            </button>
          )}
        </>
      }
      fin={f.gerable && (
        <button type="button" className="bouton discret danger seul" onClick={supprimer} aria-label="Supprimer ce film" title="Supprimer">
          <Icone nom="corbeille" />
        </button>
      )}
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
        {f.passage && (
          <p className="texte-second">
            Ce film ne fait que passer par le serveur : supprimé une fois envoyé à qui l’a demandé.{' '}
            {admin && (
              <button type="button" className="lien-bouton" onClick={() => agir(() => api('POST', `films/${f.id}/garder`), 'Gardé sur le serveur.')}>
                Le garder sur le serveur
              </button>
            )}
          </p>
        )}
        {st?.rate && <p className="souci">Les pistes n’ont pas pu être changées. Le film est resté comme avant.</p>}
        {DISTANT && st && <p className="astuce-telecharger">Pour choisir le dossier : clic droit sur « Télécharger ici », puis « Enregistrer le lien sous… ».</p>}
      </section>
      {avecVersions && (
        <section className="film-section" aria-labelledby="film-versions">
          <h3 id="film-versions">Versions sur tes sources</h3>
          <VersionsDuFilm f={f} />
        </section>
      )}
      {st && <Pistes f={f} ouvert={pistes} fermer={() => setPistes(false)} />}
      <Lecteur demande={lecture} fermer={() => setLecture(null)} />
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
