/** Un réglage : son nom, où il en est, ce qu'il change, puis de quoi le changer. */
export function Reglage({ titre, etat, aide, children }) {
  return (
    <section className="reglage">
      <div>
        <h3>
          {titre} {etat}
        </h3>
        {aide && <p className="texte-second">{aide}</p>}
      </div>
      <div className="reglage-choix">{children}</div>
    </section>
  )
}

/** La place d'un réglage qui arrive : la page ne saute pas quand il est là. */
export function Squelette({ lignes = 3 }) {
  return (
    <div className="squelette" role="status" aria-label="Chargement">
      {Array.from({ length: lignes }, (_, i) => (
        <span key={i} className="ligne-fantome" />
      ))}
    </div>
  )
}
