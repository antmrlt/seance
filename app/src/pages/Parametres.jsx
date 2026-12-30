import { useEffect, useRef } from 'react'
import { useSeance } from '../App.jsx'
import { useChemin } from '../adresse.js'
import { Dossiers } from '../composants/Dossiers.jsx'
import { Langues } from '../composants/Langues.jsx'
import { Reglage } from '../composants/Reglage.jsx'
import { ChoixVitesse, EspaceDisque, Noms, QBittorrent, SurCetAppareil } from '../composants/Reglages.jsx'
import { Schema } from '../composants/Schema.jsx'
import { TaListe } from '../composants/TaListe.jsx'
import { Telephone } from '../composants/Telephone.jsx'
import { Vpn } from '../composants/Vpn.jsx'
import { changerInterface, CODE, INTERFACES } from '../langue.js'
import { SUR_INTERNET } from '../outils.js'
import { Preferences } from '../preferences.jsx'
import { Compte } from './Compte.jsx'
import { Comptes } from './Comptes.jsx'
import { Services } from './Services.jsx'

function Telechargements() {
  const { admin, etat, prefs } = useSeance()
  if (!etat) return <p className="texte-second">Chargement…</p>
  return (
    <>
      <Reglage titre="Ce que Séance choisit" aide="La version prise quand tu ajoutes un film ou une série. Propre à cet appareil.">
        <Preferences {...prefs} />
      </Reglage>
      {admin && <ReglagesServeur />}
      {etat.docker && (
        <Reglage titre="Sur cet appareil">
          <SurCetAppareil />
        </Reglage>
      )}
    </>
  )
}

/** Ce qui vaut pour tout le monde : l'administrateur seulement. */
function ReglagesServeur() {
  const { etat } = useSeance()
  return (
    <>
      <Reglage titre="Vitesse maximale" aide={etat.vitesse ? 'En Mo/s, pour tous les téléchargements.' : ''}>
        {etat.vitesse ? <ChoixVitesse /> : <p className="texte-second">Connecte qBittorrent pour régler la vitesse.</p>}
      </Reglage>
      <Reglage titre="Dossiers" aide="Où Séance range tes films et tes séries.">
        <Dossiers />
      </Reglage>
      <Reglage titre="Espace disque" aide="Les téléchargements terminés déjà rangés dans tes films ne servent plus qu’au partage.">
        <EspaceDisque />
      </Reglage>
      {etat.services.qbittorrent !== 'ok' && (
        <Reglage titre="qBittorrent" aide="Il ne répond pas : rien ne peut se télécharger.">
          <QBittorrent />
        </Reglage>
      )}
    </>
  )
}

const NOTES = [
  ['allocine', 'AlloCiné'],
  ['tmdb', 'TMDB']
]

function Affichage() {
  const { admin, prefs } = useSeance()
  return (
    <>
      <Reglage titre="Langue de Séance" aide="Les menus, les boutons et les messages. Propre à cet appareil.">
        <div className="segment" role="group" aria-label="Langue de Séance">
          {INTERFACES.map(([k, nom]) => (
            <button key={k} type="button" lang={k} aria-pressed={CODE === k} onClick={() => k !== CODE && changerInterface(k)}>
              {nom}
            </button>
          ))}
        </div>
      </Reglage>
      <Reglage titre="Note affichée en premier" aide="Sur les cartes, sur les fiches et dans « Les mieux notés ». Si elle manque, l’autre la remplace, avec son nom. Propre à cet appareil.">
        <div className="segment" role="group" aria-label="Note affichée en premier">
          {NOTES.map(([k, nom]) => (
            <button key={k} type="button" aria-pressed={prefs.notes === k} onClick={() => prefs.choisirNotes(k)}>
              {nom}
            </button>
          ))}
        </div>
        <p className="texte-tertiaire">{prefs.notes === 'tmdb' ? 'Pour les séries, la note vient de TheTVDB.' : 'La note des spectateurs.'}</p>
      </Reglage>
      <Reglage titre="Ta liste Letterboxd" aide="Les films que tu veux voir. Découvrir les montre en premier, avec ce que tes sources en ont. Chaque compte a la sienne.">
        <TaListe />
      </Reglage>
      {admin && (
        <Reglage titre="Titres et noms des fichiers" aide="Radarr renomme aussi les films déjà là.">
          <Noms />
        </Reglage>
      )}
    </>
  )
}

function Reseau() {
  const { etat } = useSeance()
  if (SUR_INTERNET) return <p className="texte-second">Le VPN et l’accès des autres appareils se règlent depuis le PC où tourne Séance.</p>
  return (
    <>
      <Vpn occupe={Boolean(etat?.systeme?.activites?.some((a) => a.nom === 'qbittorrent'))} />
      <Telephone />
    </>
  )
}

const PARTIES = [
  ['telechargements', 'Téléchargements', Telechargements],
  ['affichage', 'Affichage', Affichage],
  ['langues', 'Langues et sous-titres', Langues],
  ['reseau', 'Réseau et appareils', Reseau],
  ['schema', 'Schéma', Schema],
  ['services', 'Services', Services],
  ['comptes', 'Comptes', Comptes],
  ['compte', 'Mon compte', Compte]
]
/** Les parties qu'un compte ordinaire voit aussi. */
const POUR_TOUS = ['telechargements', 'affichage', 'compte']
/** #/services et #/compte : les adresses d'avant, que l'installeur et des favoris utilisent encore. */
const partieDe = (chemin, parties) => parties.find(([cle]) => chemin === `#/parametres/${cle}` || chemin === `#/${cle}`) ?? parties[0]

/** Tout ce qui se règle, une partie à la fois. */
export function Parametres() {
  const { admin, avecCompte } = useSeance()
  const parties = PARTIES.filter(([cle]) => (admin || POUR_TOUS.includes(cle)) && (avecCompte || !['compte', 'comptes'].includes(cle)))
  const [ouverte, titre, Contenu] = partieDe(useChemin(), parties)
  const menu = useRef(null)
  // Une autre partie commence en haut ; « Précédent », lui, retrouve sa position.
  useEffect(() => {
    if (history.state?.y === undefined) scrollTo(0, 0)
    // Sur un téléphone, le menu défile : la partie ouverte y reste visible, une fois la police chargée.
    void document.fonts.ready.then(() => menu.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' }))
  }, [ouverte, avecCompte])
  return (
    <div className="ecran ecran-large parametres">
      <div className="ecran-tete">
        <h1>Paramètres</h1>
      </div>
      <nav ref={menu} className="parametres-menu" aria-label="Paramètres">
        {parties.map(([cle, nom]) => (
          <a key={cle} href={`#/parametres/${cle}`} aria-current={cle === ouverte ? 'page' : undefined}>
            {nom}
          </a>
        ))}
      </nav>
      <div className="parametres-contenu">
        {/* Services et Compte ont leur titre à côté de leur bouton principal. */}
        {!['services', 'compte', 'comptes'].includes(ouverte) && (
          <div className="ecran-tete">
            <h2>{titre}</h2>
          </div>
        )}
        <Contenu />
      </div>
    </div>
  )
}
