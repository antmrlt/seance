import { useEffect, useRef, useState } from 'react'
import { useSeance } from '../App.jsx'
import { S } from '../langue.js'
import { api, debit, duree, pct } from '../outils.js'
import { Icone } from './Icone.jsx'
import { nomLangue } from './Pistes.jsx'

/** Un téléphone ou une tablette : la vidéo convertie y est en 720p, plus légère à envoyer. */
const petitEcran = () => matchMedia('(max-width: 900px), (pointer: coarse)').matches
/** Safari (Mac, iPhone, iPad) lit le HLS lui-même ; ailleurs, hls.js le donne au lecteur. */
function surApple() {
  const ua = navigator.userAgent
  return /iP(hone|ad|od)/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) || (/Safari\//.test(ua) && !/Chrome|Chromium|Edg|OPR|Android/.test(ua))
}
const HLS = 'application/vnd.apple.mpegurl'

const ETAPES = {
  recherche: 'Recherche de la version la mieux partagée…',
  envoi: 'Radarr envoie le téléchargement à qBittorrent…',
  envoiSonarr: 'Sonarr envoie le téléchargement à qBittorrent…',
  attente: 'qBittorrent se connecte aux sources…',
  autre: 'Personne ne partage cette version : essai de la suivante…',
  debut: 'Arrivée des premiers morceaux…',
  analyse: 'Lecture du fichier…',
  preparation: 'Mise en mémoire…'
}

function texteEtat(infos, branche, attend) {
  if (!infos) return 'Préparation…'
  // La partie à lire manque alors que le reste du torrent arrive : on dit où en est ce morceau-là, plutôt que d'attendre en silence.
  const a = infos.torrent?.attendu
  if (a && infos.etat !== 'erreur' && (!branche || attend))
    return a.debut ? `Le début du fichier arrive… ${a.presents} morceaux sur ${a.total}` : `La suite du fichier arrive… ${a.presents} morceaux sur ${a.total}`
  if (branche) return attend ? 'Mise en mémoire…' : ''
  if (infos.etat !== 'preparation') return ETAPES[infos.etat] ?? 'Préparation…'
  if (infos.pret) return 'Prêt.'
  return infos.attente ? `Lecture possible dans environ ${duree(infos.attente)}` : 'Mise en mémoire…'
}

const deuxChiffres = (n) => String(n).padStart(2, '0')
/** S01E03 */
const codeEpisode = (s) => `S${deuxChiffres(s.saison)}E${deuxChiffres(s.numero)}`
/** Les dernières secondes d'un épisode (le générique) : l'épisode suivant se propose déjà. */
const GENERIQUE = 45
/** À la fin d'un épisode, le suivant se lance tout seul après ce compte à rebours. */
const ATTENTE_SUIVANT = 10

/**
 * Une lecture. enchainer(suivant) : lancer l'épisode d'après (une série seulement). Il se prépare dès la moitié de celui-ci
 * (sa version est prise s'il n'est ni là ni en route), se propose pendant le générique, et se lance seul à la fin.
 */
function Lecture({ demande, fermer, enchainer }) {
  const { prefs, dire } = useSeance()
  const video = useRef(null)
  const session = useRef(null)
  const lecteur = useRef(null)
  /** Où en est le lecteur, en secondes depuis le début de cette lecture. */
  const position = useRef(0)
  /** La seconde du film où cette lecture commence. */
  const depart = useRef(0)
  const pris = useRef(false)
  const [id, setId] = useState('')
  const [infos, setInfos] = useState(null)
  const [erreur, setErreur] = useState('')
  const [branche, setBranche] = useState(false)
  const [forcer, setForcer] = useState(false)
  const [bloque, setBloque] = useState(false)
  const [attend, setAttend] = useState(false)
  const [fin, setFin] = useState(false)
  const [masque, setMasque] = useState(false)
  const [compte, setCompte] = useState(ATTENTE_SUIVANT)
  const precharge = useRef(false)
  const enchaine = useRef(false)

  const detacher = () => {
    lecteur.current?.()
    lecteur.current = null
  }

  /** Une lecture neuve. debut : reprendre là (la précédente a expiré pendant que le téléphone dormait). */
  async function ouvrir(debut = 0) {
    try {
      const r = await api('POST', demande.chemin, { ...demande.corps, hauteur: petitEcran() ? 720 : 1080, audio: prefs?.langue === 'vf' ? 'fr' : '', debut })
      session.current = r.lecture
      position.current = 0
      depart.current = debut
      setId(r.lecture)
    } catch (e) {
      setErreur(e.message)
    }
  }

  useEffect(() => {
    void ouvrir()
    return () => {
      detacher()
      if (session.current) void api('DELETE', `lecture/${session.current}`).catch(() => {})
    }
  }, [])

  // Toutes les 2 secondes : où en est le téléchargement, et le serveur sait que l'on regarde encore.
  useEffect(() => {
    if (!id) return
    let fini = false
    const lire = async () => {
      try {
        const i = await api('GET', `lecture/${id}?position=${Math.floor(position.current)}`)
        if (fini) return
        setInfos(i)
        // À la moitié de l'épisode : le suivant se prépare, pour qu'il soit en route quand celui-ci finit.
        const s = i.suivant
        if (s && !s.pret && !precharge.current && i.duree > 0 && position.current > i.duree / 2) {
          precharge.current = true
          void api('POST', `series/${s.serie}/episodes/${s.id}/precharger`).catch(() => {})
        }
        // Une version est prise et elle reste (déjà voulue, ou gardée) : le titre est désormais dans la liste.
        if (!pris.current && i.etat !== 'recherche' && i.etat !== 'erreur' && !i.ephemere) {
          pris.current = true
          demande.prise?.()
        }
      } catch (e) {
        if (fini || e.statut !== 404) return
        // Lecture arrêtée par le serveur (longue absence) : on repart d'où l'on était.
        fini = true
        const reprise = depart.current + position.current
        detacher()
        setBranche(false)
        setInfos(null)
        void ouvrir(reprise)
      }
    }
    void lire()
    const m = setInterval(lire, 2000)
    return () => {
      fini = true
      clearInterval(m)
    }
  }, [id])

  // Assez d'avance (ou « Lancer quand même ») : la vidéo est donnée au lecteur.
  useEffect(() => {
    if (!id || branche || infos?.etat !== 'preparation' || !infos.segments || !(infos.pret || forcer)) return
    setBranche(true)
    const v = video.current
    const url = `/flux/${id}/index.m3u8`
    let hls = null
    let fini = false
    lecteur.current = () => {
      fini = true
      hls?.destroy()
      v.removeAttribute('src')
      v.load()
    }
    const lancer = () => v.play().catch(() => setBloque(true))
    if (surApple() && v.canPlayType(HLS)) {
      // Une liste qui grandit : Safari pourrait partir de la fin.
      v.addEventListener('loadedmetadata', () => v.currentTime > 1 && (v.currentTime = 0), { once: true })
      v.src = url
      void lancer()
      return
    }
    void import('hls.js/light').then(({ default: Hls }) => {
      if (fini) return
      if (!Hls.isSupported()) {
        if (v.canPlayType(HLS)) {
          v.src = url
          return void lancer()
        }
        return setErreur('Ce navigateur ne sait pas lire cette vidéo.')
      }
      hls = new Hls({ startPosition: 0, enableWorker: false, lowLatencyMode: false, maxBufferLength: 60, backBufferLength: 120, manifestLoadingMaxRetry: 6, levelLoadingMaxRetry: 6, fragLoadingMaxRetry: 6 })
      hls.on(Hls.Events.ERROR, (_, d) => {
        if (!d.fatal) return
        if (d.type === Hls.ErrorTypes.MEDIA_ERROR) hls.recoverMediaError()
        else setErreur('La vidéo ne se charge plus. Ferme le lecteur puis réessaie.')
      })
      hls.loadSource(url)
      hls.attachMedia(v)
      void lancer()
    })
  }, [id, infos, forcer, branche])

  /** « Garder » : ce que cette lecture a fait venir reste dans la bibliothèque au lieu de partir à la fermeture. */
  const [gardeIci, setGardeIci] = useState(false)
  async function garder() {
    try {
      await api('POST', `lecture/${id}/garder`)
      setGardeIci(true)
      setInfos((i) => i && { ...i, ephemere: false, garde: true })
    } catch (e) {
      dire(e.message, true)
    }
  }
  const garde = gardeIci || Boolean(infos?.garde)
  const gardable = Boolean(infos?.ephemere) && !garde

  const suivant = infos?.suivant ?? null
  const lancerSuivant = () => {
    if (enchaine.current || !suivant) return
    enchaine.current = true
    enchainer(suivant)
  }
  // L'épisode est fini : compte à rebours, puis le suivant.
  useEffect(() => {
    if (!fin || masque || !suivant) return
    setCompte(ATTENTE_SUIVANT)
    const m = setInterval(() => setCompte((c) => Math.max(0, c - 1)), 1000)
    return () => clearInterval(m)
  }, [fin, masque, Boolean(suivant)])
  useEffect(() => {
    if (fin && !masque && compte === 0) lancerSuivant()
  }, [compte])
  /** La vidéo s'arrête : le plein écran du navigateur (celui de l'iPhone surtout) cacherait l'épisode suivant. */
  function terminer() {
    const v = video.current
    if (v?.webkitDisplayingFullscreen) v.webkitExitFullscreen?.()
    if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => {})
    setFin(true)
  }
  const reste = infos?.duree > 0 ? infos.duree - position.current : Infinity
  const proposer = Boolean(suivant) && branche && !masque && (fin || reste <= GENERIQUE)

  const t = infos?.torrent
  const enAttente = !branche || attend || bloque
  const texte = texteEtat(infos, branche, attend)
  const chiffres = t
    ? [
        ['D’avance', infos.avance > 0 ? duree(infos.avance) : '0 min'],
        ['Vitesse', debit(t.vitesse)],
        ['Sources', String(t.pairs)],
        ['Téléchargé', pct(t.progression)]
      ]
    : []
  const enErreur = erreur || (infos?.etat === 'erreur' && S(infos.erreur))

  return (
    <div className="lecteur">
      <video
        ref={video}
        className="lecteur-video"
        controls={branche}
        playsInline
        preload="auto"
        onTimeUpdate={(e) => (position.current = e.currentTarget.currentTime)}
        onWaiting={() => setAttend(true)}
        onPlaying={() => (setAttend(false), setBloque(false))}
        onPlay={() => setFin(false)}
        onEnded={terminer}
      >
        {id && infos?.sousTitres?.map((s) => <track key={s.n} kind="subtitles" src={`/flux/${id}/st${s.n}.vtt`} label={s.titre || nomLangue(s.langue)} />)}
      </video>
      <div className="lecteur-haut">
        <button type="button" className="lecteur-fermer" onClick={fermer} aria-label="Fermer le lecteur">
          <Icone nom="effacer" />
        </button>
        {(gardable || garde) && (
          <button type="button" className="lecteur-garder" onClick={garder} disabled={garde} title="Garder dans la bibliothèque après la lecture">
            <Icone nom={garde ? 'coche' : 'plus'} taille={16} />
            {garde ? 'Gardé' : 'Garder'}
          </button>
        )}
      </div>
      {(enAttente || enErreur) && (
        <div className={`lecteur-etat ${branche ? 'par-dessus' : ''} ${branche && (gardable || garde) ? 'sous-garder' : ''}`} role="status" aria-live="polite">
          {!branche && <h2>{demande.titre}</h2>}
          {enErreur ? (
            <p className="souci">{enErreur}</p>
          ) : (
            <>
              {texte && <p>{texte}</p>}
              {!bloque && <div className="fil-attente" aria-hidden="true" />}
              {chiffres.length > 0 && (
                <dl className="lecteur-chiffres">
                  {chiffres.map(([k, v]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {!branche && infos?.version && <p className="lecteur-version">{infos.version}</p>}
              {!branche && infos?.conversion && <p className="texte-second">Converti pour ce navigateur pendant la lecture.</p>}
              {!branche && gardable && <p className="texte-second">Rien ne reste sur le serveur après la lecture, sauf si tu appuies sur Garder.</p>}
              {!branche && garde && <p className="texte-second">Restera dans ta bibliothèque après la lecture.</p>}
              {t?.bloque && t.pairs === 0 && <p className="souci">{demande.serie ? 'Aucune source ne partage cet épisode pour l’instant.' : 'Aucune source ne partage ce film pour l’instant.'}</p>}
              <div className="boutons">
                {bloque && (
                  <button type="button" className="bouton ambre" onClick={() => (setBloque(false), void video.current.play().catch(() => setBloque(true)))}>
                    <Icone nom="lecture" taille={16} />
                    Lancer la lecture
                  </button>
                )}
                {!branche && infos?.segments > 0 && !infos.pret && (
                  <button type="button" className="bouton discret" onClick={() => setForcer(true)} title="La lecture risque de s’arrêter le temps que la suite arrive.">
                    Lancer quand même
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}
      {proposer && (
        <div className="lecteur-suivant" role="status" aria-live="polite">
          <p className="lecteur-suivant-quoi">Épisode suivant</p>
          <p className="lecteur-suivant-titre">
            <span>{codeEpisode(suivant)}</span>
            {suivant.titre && ` · ${suivant.titre}`}
          </p>
          <div className="boutons">
            <button type="button" className="bouton ambre" onClick={lancerSuivant}>
              <Icone nom="lecture" taille={16} />
              {fin ? `Lecture dans ${compte} s` : 'Regarder'}
            </button>
            <button type="button" className="bouton discret" onClick={() => setMasque(true)}>
              Annuler
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * Le lecteur de « Regarder maintenant », par-dessus tout, en plein écran.
 * demande : { n, titre, chemin ('films/12/regarder', 'versions/regarder', 'series/3/episodes/40/regarder' ou
 * 'versions/regarder-serie'), corps, serie, prise() } ou null. prise : une version est en route.
 */
export function Lecteur({ demande, fermer }) {
  const ref = useRef(null)
  /** L'épisode suivant, lancé depuis le lecteur : il remplace la demande tant que celle-ci ne change pas. */
  const [suite, setSuite] = useState(null)
  useEffect(() => {
    setSuite(null)
    const d = ref.current
    if (demande && !d.open) d.showModal()
    if (!demande && d.open) d.close()
  }, [demande])
  const courante = (demande && suite) || demande
  const enchainer = (s) =>
    setSuite({ n: Date.now(), titre: `${s.serieTitre} S${deuxChiffres(s.saison)}E${deuxChiffres(s.numero)}`, chemin: `series/${s.serie}/episodes/${s.id}/regarder`, corps: {}, serie: true, prise: demande?.prise })
  // React fait remonter « close » aux fenêtres du dessous : seule celle-ci compte.
  return (
    <dialog ref={ref} className="lecteur-fenetre" aria-label={courante?.titre ?? ''} onClose={(e) => e.target === ref.current && fermer()}>
      {courante && <Lecture key={courante.n} demande={courante} fermer={fermer} enchainer={enchainer} />}
    </dialog>
  )
}

/** Le bouton des fiches. Sans ffmpeg sur le serveur, il dit pourquoi au lieu de lancer la lecture (un téléphone n'affiche pas les bulles). */
export function BoutonRegarder({ regarder, libelle = 'Regarder maintenant', classe = 'discret', disabled = false, etiquette }) {
  const { etat, dire } = useSeance()
  if (!etat) return null
  const possible = etat.regarder === true
  return (
    <button
      type="button"
      className={`bouton ${classe} ${possible ? '' : 'indisponible'}`}
      onClick={() => (possible ? regarder() : dire('Pour regarder ici, le serveur a besoin de ffmpeg : installe les sous-titres depuis la page Services.', true))}
      disabled={disabled}
      aria-label={etiquette}
      title="La lecture commence pendant le téléchargement, dès qu’il y a assez d’avance."
    >
      <Icone nom="lecture" taille={16} />
      {libelle}
    </button>
  )
}
