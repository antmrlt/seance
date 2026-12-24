import { useState } from 'react'
import { useSeance } from '../App.jsx'
import { CarteArrivee } from '../composants/CarteArrivee.jsx'
import { ConnexionQb } from '../composants/ConnexionQb.jsx'
import { ChoixVitesse } from '../composants/Reglages.jsx'
import { arrivees } from '../modele.js'
import { debit } from '../outils.js'

export function Arrivees() {
  const { etat } = useSeance()
  const [connexion, setConnexion] = useState(false)
  if (!etat) return null
  const liste = arrivees(etat)
  const qb = etat.services.qbittorrent
  return (
    <div className="ecran">
      <div className="ecran-tete">
        <h1>Arrivées</h1>
        {etat.vitesse && liste.length > 0 && <p className="debit">{debit(etat.vitesse.actuelle)}</p>}
      </div>
      <div className="arrivees-reglage">
        {etat.vitesse ? (
          <>
            <span className="texte-second">Vitesse maximale (Mo/s)</span>
            <ChoixVitesse />
          </>
        ) : qb === 'deconnecte' ? (
          <>
            <span className="texte-second">Connecte qBittorrent pour voir la vitesse, mettre en pause et faire le ménage.</span>
            <button type="button" className="bouton discret petit" onClick={() => setConnexion(true)}>
              Connecter qBittorrent
            </button>
          </>
        ) : null}
      </div>
      {liste.length ? (
        <div className="arrivees-liste">
          {liste.map((a) => (
            <CarteArrivee key={a.cle} arrivee={a} detaillee />
          ))}
        </div>
      ) : (
        <p className="vide">Rien en route. Un film ou un épisode ajouté apparaîtra ici, étape par étape.</p>
      )}
      <ConnexionQb ouvert={connexion} fermer={() => setConnexion(false)} />
    </div>
  )
}
