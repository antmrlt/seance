import { useCallback, useEffect, useRef, useState } from 'react'
import { useSeance } from '../App.jsx'
import { Bouton, Roue } from '../composants/Bouton.jsx'
import { Dialogue } from '../composants/Dialogue.jsx'
import { Icone } from '../composants/Icone.jsx'
import { Telephone } from '../composants/Telephone.jsx'
import { Vpn } from '../composants/Vpn.jsx'
import { api, DISTANT } from '../outils.js'

/** La liste des programmes, relue toutes les 2 secondes (chaque seconde pendant une opération). */
function useSysteme() {
  const [l, setL] = useState(null)
  const [erreur, setErreur] = useState('')
  const relire = useCallback(
    () =>
      api('GET', 'systeme').then(
        (x) => {
          setL(x)
          setErreur('')
        },
        (e) => setErreur(e.message)
      ),
    []
  )
  const rapide = Boolean(l?.tache && !l.tache.fin)
  useEffect(() => {
    void relire()
    const m = setInterval(() => !document.hidden && void relire(), rapide ? 1000 : 2000)
    return () => clearInterval(m)
  }, [relire, rapide])
  return { l, erreur, relire, setL }
}

function texteEtat(s) {
  if (s.activite) return s.activite
  if (!s.installe) return 'Pas installé'
  const v = s.version ? ` · ${s.version}` : ''
  if (s.enMarche === null) return `Installé${v}`
  return `${s.enMarche ? 'En marche' : 'Arrêté'}${v}`
}

function Ligne({ s, occupe, relire, docker }) {
  const { agir, dire } = useSeance()
  const [auto, setAuto] = useState(s.auto)
  useEffect(() => setAuto(s.auto), [s.auto])
  const faire = (action, reussite) =>
    agir(async () => {
      await api('POST', `systeme/${s.nom}/${action}`)
      await relire()
    }, reussite)
  const basculer = async () => {
    setAuto(!auto)
    try {
      await api('PUT', `systeme/${s.nom}`, { auto: !auto })
      await relire()
    } catch (e) {
      setAuto(auto)
      dire(e.message, true)
    }
  }
  // Un changement en cours, lancé d'ici ou d'ailleurs : aucun autre en même temps.
  const bloque = occupe || Boolean(s.activite)
  const classe = s.activite ? 'change' : !s.installe ? 'absent' : s.enMarche === false ? 'arrete' : 'marche'
  return (
    <li className="source service">
      <div className="service-texte">
        <h3>
          {s.titre}{' '}
          <span className={`service-etat ${classe}`} role="status">
            {s.activite && <Roue />}
            {texteEtat(s)}
          </span>
        </h3>
        <p className="texte-second">{s.role}</p>
        {s.disponible && <p className="service-maj">Version {s.disponible} disponible</p>}
      </div>
      <div className="source-actions">
        {s.installe && s.auto !== null && (
          <label className="bascule" title="Démarré avec Séance et relancé s’il s’arrête">
            <input type="checkbox" role="switch" checked={auto} onChange={basculer} />
            <span>Toujours lancé</span>
          </label>
        )}
        {!s.installe ? (
          <Bouton className="bouton ambre petit" disabled={bloque} onClick={() => faire('installer')}>
            Installer
          </Bouton>
        ) : (
          <>
            {s.disponible && (
              <Bouton className="bouton ambre petit" disabled={bloque} onClick={() => faire('installer')}>
                Mettre à jour
              </Bouton>
            )}
            {s.enMarche === false && !docker && (
              <Bouton className="bouton discret petit" disabled={bloque} onClick={() => faire('demarrer', `${s.titre} est lancé.`)}>
                Démarrer
              </Bouton>
            )}
            {s.enMarche && (
              <>
                {!docker && (
                  <>
                    <Bouton className="bouton discret petit" disabled={bloque} onClick={() => faire('redemarrer', `${s.titre} a redémarré.`)}>
                      Redémarrer
                    </Bouton>
                    <Bouton className="bouton discret petit" disabled={bloque} onClick={() => faire('arreter', `${s.titre} est arrêté.`)}>
                      Arrêter
                    </Bouton>
                  </>
                )}
                {s.adresse && !DISTANT && (
                  <a className="bouton discret petit" href={s.adresse} target="_blank" rel="noreferrer">
                    Ouvrir
                  </a>
                )}
              </>
            )}
          </>
        )}
      </div>
    </li>
  )
}

const ICONES = { fait: 'coche', erreur: 'alerte' }

/** L'opération en cours ou la dernière : ses étapes une par une. */
function Operation({ t, masquer }) {
  const encours = !t.fin
  const liste = useRef(null)
  // La dernière étape reste visible, pendant l'opération comme une fois finie (c'est là qu'est le résultat).
  useEffect(() => {
    if (liste.current) liste.current.scrollTop = liste.current.scrollHeight
  }, [encours, t.etapes.length])
  return (
    <section className={`operation${t.erreur ? ' en-erreur' : ''}`} aria-live="polite">
      <div className="operation-tete">
        <h2>{t.titre}</h2>
        {encours ? (
          <span className="verification">
            <span className="point-vivant" aria-hidden="true" />
            En cours
          </span>
        ) : (
          <>
            <span className={t.erreur ? 'souci' : 'texte-second'}>{t.erreur ? 'Terminé avec des erreurs' : 'Terminé'}</span>
            <button type="button" className="bouton-icone" aria-label="Masquer le suivi" onClick={masquer}>
              <Icone nom="effacer" />
            </button>
          </>
        )}
      </div>
      <ol className="operation-etapes" ref={liste}>
        {t.etapes.map((e, i) => (
          <li key={i} className={`operation-etape ${e.etat}`}>
            {e.etat === 'encours' ? <span className="point-vivant" aria-hidden="true" /> : <Icone nom={ICONES[e.etat] ?? 'droite'} taille={16} />}
            <span>{e.texte}</span>
            {e.detail && <small>{e.detail}</small>}
          </li>
        ))}
      </ol>
      {t.fin && t.erreur && <p className="souci operation-erreur">{t.erreur}</p>}
    </section>
  )
}

function Identifiants({ ouvert, fermer, docker }) {
  const { dire } = useSeance()
  const [liste, setListe] = useState(null)
  const [vus, setVus] = useState(new Set())
  useEffect(() => {
    if (!ouvert) return
    setVus(new Set())
    api('GET', 'systeme/identifiants').then(setListe, (e) => {
      dire(e.message, true)
      fermer()
    })
  }, [ouvert, dire, fermer])
  const copier = (texte) => navigator.clipboard.writeText(texte).then(() => dire('Copié.'), () => dire('Copie impossible.', true))
  return (
    <Dialogue ouvert={ouvert} fermer={fermer} titre="Identifiants" classe="dialogue-etroit">
      <p className="texte-second">Gardés {docker ? '' : 'chiffrés '}par Séance. Tu n’en as besoin que pour ouvrir la page d’un de ces programmes à la main.</p>
      {!liste ? (
        <p className="texte-second">Chargement…</p>
      ) : !liste.length ? (
        <p className="texte-second">Aucun identifiant pour l’instant.</p>
      ) : (
        <dl className="identifiants">
          {liste.map((i) => (
            <div key={i.titre}>
              <dt>{i.titre}</dt>
              <dd>
                <span>{i.utilisateur}</span>
                <code>{vus.has(i.titre) ? i.motDePasse : '••••••••••••'}</code>
                <button type="button" className="bouton discret petit" onClick={() => setVus(new Set(vus).add(i.titre))} disabled={vus.has(i.titre)}>
                  Afficher
                </button>
                <button type="button" className="bouton discret petit" onClick={() => copier(i.motDePasse)}>
                  Copier
                </button>
              </dd>
            </div>
          ))}
        </dl>
      )}
    </Dialogue>
  )
}

function BlocSeance({ x, occupe, relire }) {
  const { agir, dire, redemarrer } = useSeance()
  const [avec, setAvec] = useState(x.avecWindows)
  useEffect(() => setAvec(x.avecWindows), [x.avecWindows])
  const basculer = async () => {
    setAvec(!avec)
    try {
      await api('PUT', 'systeme/seance', { avecWindows: !avec })
    } catch (e) {
      setAvec(avec)
      dire(e.message, true)
    }
  }
  return (
    <ul className="sources">
      <li className="source service">
        <div className="service-texte">
          <h3>
            Séance <span className="service-etat marche">{x.version}</span>
          </h3>
          <p className="texte-second">
            Moteur Node.js {x.node}
            {x.docker ? ' · dans Docker' : !x.installee && ' · lancée depuis le projet'}
          </p>
          {x.nodeDisponible && <p className="service-maj">Moteur {x.nodeDisponible} disponible</p>}
          <p className="texte-tertiaire">{x.docker ? 'Films et séries dans le dossier MEDIA de ton fichier .env' : `Films et séries dans ${x.media}`}</p>
          {x.docker && <p className="texte-tertiaire">Mettre à jour : docker compose pull, puis docker compose up -d --build</p>}
        </div>
        {!x.docker && <div className="source-actions">
          <label className="bascule" title="Séance démarre à l’ouverture de session, puis lance les programmes « toujours lancés »">
            <input type="checkbox" role="switch" checked={avec} onChange={basculer} />
            <span>Avec Windows</span>
          </label>
          {x.nodeDisponible && (
            <Bouton className="bouton ambre petit" disabled={occupe} onClick={() => agir(async () => (await api('POST', 'systeme/seance/installer'), relire()))}>
              Mettre à jour le moteur
            </Bouton>
          )}
          <Bouton className="bouton discret petit" disabled={occupe} onClick={() => agir(() => redemarrer(() => api('POST', 'systeme/seance/redemarrer')))}>
            Redémarrer
          </Bouton>
        </div>}
      </li>
    </ul>
  )
}

export function Services() {
  const { agir, actualiser, redemarre } = useSeance()
  const { l, erreur, relire, setL } = useSysteme()
  const [ids, setIds] = useState(false)
  const fermerIds = useCallback(() => setIds(false), [])
  const occupe = Boolean(l?.tache && !l.tache.fin)
  const enTout = occupe && l.tache.titre === 'Installation et mises à jour'
  const docker = Boolean(l?.seance.docker)
  const tout = () =>
    agir(async () => {
      await api('POST', 'systeme/installer')
      await relire()
      void actualiser()
    })
  const manquants = l?.services.filter((s) => !s.installe) ?? []
  const misesAJour = l?.services.filter((s) => s.disponible) ?? []
  const principal = manquants.length ? 'Terminer l’installation' : misesAJour.length ? 'Tout mettre à jour' : null

  return (
    <div className="ecran">
      <div className="ecran-tete">
        <h1>Services</h1>
        {principal && (
          <Bouton className="bouton ambre" encours={enTout} disabled={occupe} onClick={tout}>
            {principal}
          </Bouton>
        )}
      </div>
      <p className="texte-second ecran-intro">
        Les programmes qui travaillent pour Séance.{' '}
        {docker ? 'Docker les lance et les relance ; Séance les relie entre eux.' : 'Elle les installe, les met à jour, les lance avec Windows et les relance s’ils s’arrêtent.'}
      </p>
      {l?.tache && <Operation t={l.tache} masquer={() => setL({ ...l, tache: null })} />}
      {erreur && !redemarre ? (
        <p className="souci">{erreur}</p>
      ) : !l ? (
        <p className="texte-second">Chargement…</p>
      ) : (
        <>
          <ul className="sources">
            {l.services.map((s) => (
              <Ligne key={s.nom} s={s} occupe={occupe} relire={relire} docker={docker} />
            ))}
          </ul>
          <div className="services-outils">
            {!docker && (
              <Bouton className="bouton discret petit" icone={<Icone nom="relancer" taille={16} />} disabled={occupe} onClick={() => agir(async () => setL(await api('POST', 'systeme/verifier')), 'Versions vérifiées.')}>
                Rechercher les mises à jour
              </Bouton>
            )}
            <Bouton className="bouton discret petit" encours={occupe && l.tache.titre === 'Liaison des programmes'} disabled={occupe} onClick={() => agir(async () => (await api('POST', 'systeme/relier'), relire()))}>
              Relier et réparer
            </Bouton>
            {!docker && (
              <Bouton className="bouton discret petit" encours={enTout} disabled={occupe} onClick={tout}>
                Tout vérifier et mettre à jour
              </Bouton>
            )}
            {!DISTANT && (
              <button type="button" className="bouton discret petit" onClick={() => setIds(true)}>
                Identifiants
              </button>
            )}
          </div>
          {!DISTANT && (
            <>
              <h2 className="sur-titre services-seance">Réseau</h2>
              <Vpn occupe={l.services.some((s) => s.nom === 'qbittorrent' && s.activite)} />
              <Telephone />
            </>
          )}
          <h2 className="sur-titre services-seance">Séance</h2>
          <BlocSeance x={l.seance} occupe={occupe} relire={relire} />
        </>
      )}
      <Identifiants ouvert={ids} fermer={fermerIds} docker={docker} />
    </div>
  )
}
