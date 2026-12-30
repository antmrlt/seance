import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSeance } from '../App.jsx'
import { LOCALE, S } from '../langue.js'
import { arrivees, texteEtat } from '../modele.js'
import { accord, api, genre, langue, saisons as nbSaisons, taille, DISTANT } from '../outils.js'
import { ActionPrincipale } from './Carte.jsx'
import { BoutonIci } from './BoutonIci.jsx'
import { useDernier } from './Dialogue.jsx'
import { Etapes } from './Etapes.jsx'
import { FenetreFilm, GrandEcran } from './GrandEcran.jsx'
import { Icone } from './Icone.jsx'
import { Lecteur } from './Lecteur.jsx'
import { Saisons } from './Saisons.jsx'
import { PanneauVersions, useVersions, VersionPrise, Versions } from './Versions.jsx'

const jour = (d) => new Date(d).toLocaleDateString(LOCALE, { day: 'numeric', month: 'long', year: 'numeric' })
const STATUTS = { continuing: 'En cours', ended: 'Terminée', upcoming: 'Annoncée' }

/** La recherche donne les saisons ; une suggestion, la plus récente seulement. */
const saisonsDe = (s) => (Array.isArray(s.saisons) ? s.saisons : Array.from({ length: s.saison ?? 0 }, (_, i) => ({ numero: i + 1, total: 0 })))
/** La saison ouverte d'abord : celle où il manque quelque chose, sinon la dernière commencée, sinon la première. */
const premiere = (s) => {
  const l = saisonsDe(s)
  return (l.find((x) => x.suivie && x.fichiers < x.total) ?? l.findLast((x) => x.fichiers > 0) ?? l.find((x) => x.numero === s.saison) ?? l[0])?.numero ?? 0
}

/** f : la série si elle est dans ta liste. s : la même, ou ce qu'on en sait avant de l'ajouter. */
function Contenu({ f, s, fermer, ajoute, ajouter, marquer, bloque }) {
  const { admin, etat, agir, confirmer, prefs, telechargementDe } = useSeance()
  const [saison, setSaison] = useState(() => premiere(s))
  const [etats, setEtats] = useState(null)
  const [fenetre, setFenetre] = useState(null)
  const [occupe, setOccupe] = useState(false)
  const [prise, setPrise] = useState('')
  const [lecture, setLecture] = useState(null)
  const id = f?.id ?? 0
  const t = f ? telechargementDe(f) : null
  const arrivee = f && etat ? arrivees(etat).find((a) => a.film.type === 'serie' && a.film.id === f.id) : null
  const saisons = saisonsDe(s)

  // Pas encore dans ta liste : les versions des sources, pour la saison ouverte.
  const nouvelle = !f && !ajoute
  const cible = useMemo(() => (nouvelle && s.sorti !== false && saison ? { type: 'serie', tvdbId: s.tvdbId, titre: s.titre, annee: s.annee, saison, saisons: [saison] } : null), [nouvelle, s.tvdbId, saison])
  const choix = useVersions({ cible, prefs, termine: () => marquer(s) })
  const voulue = choix.liste.find((v) => v.guid === prise)

  const charger = useCallback(() => {
    if (id) api('GET', `series/${id}/episodes`).then(setEtats, () => {})
  }, [id])
  useEffect(() => {
    if (!id) return
    charger()
    const minuteur = setInterval(() => !document.hidden && charger(), 5000)
    return () => clearInterval(minuteur)
  }, [id, charger])

  const action = async (faire, reussite) => {
    setOccupe(true)
    const ok = await agir(faire, reussite)
    setOccupe(false)
    charger()
    return ok
  }
  /** ici : envoyé sur cet appareil dès que c'est prêt, puis supprimé du serveur. */
  const reglagesPour = (ici) => ({ taille: prefs.leger ? 'leger' : undefined, ici: ici === true || undefined })
  /** Une série pas encore dans ta liste s'y ajoute avec ce qu'on lui demande, rien de plus. */
  const ajouterAvec = async (quoi, texte) => {
    if (await action(() => api('POST', 'series', { tvdbId: s.tvdbId, profil: prefs.profil, langue: prefs.langue, ...quoi }), texte)) marquer(s)
  }
  const prendreSaison = (ici) => {
    const reglages = reglagesPour(ici)
    const texte = `Recherche de la saison ${saison} lancée.`
    return f ? action(() => api('POST', `series/${id}/saisons/${saison}/chercher`, reglages), texte) : ajouterAvec({ ...reglages, saisons: [saison] }, texte)
  }
  const prendreEpisode = (e, ici) => {
    const reglages = reglagesPour(ici)
    const texte = `Recherche de l’épisode ${e.numero} lancée.`
    return f ? action(() => api('POST', `series/${id}/episodes/${e.id}/chercher`, reglages), texte) : ajouterAvec({ ...reglages, episodes: [{ saison, numero: e.numero }] }, texte)
  }
  /** Regarder un épisode : celui de la liste par son numéro Sonarr ; sinon la série s'ajoute avec cet épisode seul, comme « Télécharger ». */
  const regarderEpisode = (e) => {
    const titre = `${s.titre} S${String(saison).padStart(2, '0')}E${String(e.numero).padStart(2, '0')}`
    const base = { n: Date.now(), titre, serie: true }
    setLecture(
      f
        ? { ...base, chemin: `series/${id}/episodes/${e.id}/regarder`, corps: {}, prise: charger }
        : { ...base, chemin: 'versions/regarder-serie', corps: { tvdbId: s.tvdbId, profil: prefs.profil, langue: prefs.langue, episodes: [{ saison, numero: e.numero }] }, prise: () => marquer(s) }
    )
  }
  const versionsEpisode = (e) =>
    setFenetre({ type: 'serie', serieId: f?.id, tvdbId: s.tvdbId, titre: s.titre, annee: s.annee, saison, saisons: [saison], episode: { id: e.id, numero: e.numero, aFichier: e.etat === 'pret' } })
  const supprimer = () =>
    agir(async () => {
      const texte = f.fichiers ? `La série et ses ${accord(f.fichiers, 'épisode', 'épisodes')} (${taille(f.taille)}) seront supprimés définitivement de ton PC.` : 'La série sera retirée de ta liste.'
      if (!(await confirmer(`Supprimer ${f.titre} ?`, texte, 'Supprimer'))) return false
      await api('DELETE', `series/${f.id}?fichiers=${f.fichiers ? 'oui' : 'non'}`)
      fermer()
    }, 'Série supprimée.')

  const infos = []
  if (f) {
    infos.push(['État', texteEtat(f, t)])
    if (f.voulus) infos.push(['Épisodes', `${f.fichiers} sur ${f.voulus} demandés${f.taille ? ` · ${taille(f.taille)}` : ''}`])
    if (f.prochain) infos.push(['Prochain épisode', jour(f.prochain)])
  }

  return (
    <>
      <GrandEcran
        film={s}
        fermer={fermer}
        infos={<span>{[s.annee, nbSaisons(saisons.length), STATUTS[s.statut], s.genres?.map(genre).join(', '), s.langue && `VO ${langue(s.langue)}`].filter(Boolean).join(' · ')}</span>}
        actions={
          f ? (
            <ActionPrincipale film={f} telechargement={t} petit={false} />
          ) : ajoute ? (
            <span className="etat route film-ajoute">
              <Icone nom="coche" taille={16} /> {'Ajoutée'}
            </span>
          ) : (
            <>
            <VersionPrise v={voulue} />
            <div className="paire">
            <button type="button" className="bouton ambre" onClick={() => (voulue ? choix.choisir(voulue) : ajouter(s))} disabled={bloque || occupe || Boolean(choix.envoi)}>
              <Icone nom="plus" taille={16} />
              {choix.envoi ? 'Envoi…' : bloque ? 'Pas encore sorti' : 'Ajouter la série'}
            </button>
            <BoutonIci prendre={() => (voulue ? choix.choisir(voulue, true) : ajouter(s, true))} disabled={bloque || occupe || Boolean(choix.envoi)} />
            </div>
            </>
          )
        }
        fin={
          f?.gerable && (
            <button type="button" className="bouton discret danger seul" onClick={supprimer} aria-label="Supprimer cette série" title="Supprimer">
              <Icone nom="corbeille" />
            </button>
          )
        }
      >
        {f && (
          <section className="film-section" aria-label="Où en est cette série">
            {arrivee && (
              <div className="fiche-arrivee">
                <p className={arrivee.bloque ? 'souci' : 'texte-second'}>
                  {t?.episode && <strong>{S(t.episode)} · </strong>}
                  {arrivee.texte}
                </p>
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
                Cette série ne fait que passer par le serveur : supprimé une fois envoyé à qui l’a demandé.{' '}
                {admin && (
                  <button type="button" className="lien-bouton" onClick={() => agir(() => api('POST', `series/${f.id}/garder`), 'Gardé sur le serveur.')}>
                    Le garder sur le serveur
                  </button>
                )}
              </p>
            )}
          </section>
        )}
        <Saisons
          tvdbId={s.tvdbId}
          saisons={saisons}
          saison={saison}
          choisir={setSaison}
          etats={f ? etats : null}
          occupe={occupe || bloque || (!f && ajoute) || (Boolean(f) && !etats) || Boolean(choix.envoi)}
          lien={f && (DISTANT || etat?.docker) ? (e) => `/fichier/series/${id}/${e.id}` : null}
          prendreSaison={prendreSaison}
          prendreEpisode={prendreEpisode}
          arreterEpisode={f && !f.gerable ? null : (e) => action(() => api('PUT', `series/${id}/episodes/${e.id}`, { suivi: false }), `Épisode ${e.numero} arrêté.`)}
          suivre={f?.gerable ? (oui) => action(() => api('PUT', `series/${id}/saisons/${saison}`, { suivie: oui }), oui ? `Saison ${saison} suivie : Sonarr la cherche.` : `Saison ${saison} arrêtée.`) : null}
          versionsEpisode={f && !f.gerable ? null : versionsEpisode}
          regarderEpisode={bloque || (!f && ajoute) || s.sorti === false ? null : regarderEpisode}
          versions={f?.gerable ? () => setFenetre({ type: 'serie', serieId: id, tvdbId: f.tvdbId, titre: f.titre, annee: f.annee, saison, saisons: f.saisons.map((x) => x.numero), saisonsPleines: f.saisons.filter((x) => x.fichiers > 0).map((x) => x.numero) }) : null}
        />
        {cible && (
          <section className="film-section" aria-labelledby="film-versions">
            <h3 id="film-versions">Versions de la saison {saison}</h3>
            <PanneauVersions versions={choix} page={{ prise: voulue, prendre: (v) => setPrise(v.guid), verbe: 'Ajouter', bouton: Boolean(voulue), ici: true }} />
          </section>
        )}
      </GrandEcran>
      <Lecteur demande={lecture} fermer={() => (setLecture(null), charger())} />
      <Versions cible={fenetre} prefs={prefs} fermer={(choisie) => (setFenetre(null), charger(), choisie === true && !f && marquer(s))} />
    </>
  )
}

/**
 * La fiche d'une série, saison par saison. La même avant et après l'ajout : demander un épisode ne fait pas perdre sa place.
 * id : son numéro si elle est dans ta liste. nouvelle : ce qu'on en sait sinon.
 */
export function FicheSerie({ id, nouvelle, fermer, ...reste }) {
  const { etat } = useSeance()
  const f = (id && etat?.series?.find((x) => x.id === id)) || null
  const vue = useDernier(f || nouvelle ? { f, s: f ?? nouvelle } : null)
  return (
    <FenetreFilm film={vue?.s} ouvert={Boolean(f || nouvelle)} fermer={fermer}>
      {vue && <Contenu key={vue.s.tvdbId} {...vue} fermer={fermer} {...reste} />}
    </FenetreFilm>
  )
}
