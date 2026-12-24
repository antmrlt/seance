// Icônes à trait, toutes de la même épaisseur.
const TRACES = {
  chercher: <><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></>,
  effacer: <path d="M6 6l12 12M18 6 6 18" />,
  reglages: <><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></>,
  gauche: <path d="m14.5 6-6 6 6 6" />,
  droite: <path d="m9.5 6 6 6-6 6" />,
  bas: <path d="m6 9.5 6 6 6-6" />,
  pause: <path d="M9 6v12M15 6v12" />,
  lecture: <path d="M8 5.5v13l10.5-6.5z" />,
  coche: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  alerte: <><path d="M12 4 2.8 19.5h18.4z" /><path d="M12 10v4.5M12 17.2v.1" /></>,
  dossier: <path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />,
  relancer: <><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" /><path d="M19.5 4.5v4h-4" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  liste: <path d="M8 7h12M8 12h12M8 17h12M4 7h.01M4 12h.01M4 17h.01" />,
  telecharger: <><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5" /><path d="M5 19.5h14" /></>,
  corbeille: <><path d="M4.5 7h15M10 11v6M14 11v6" /><path d="M6.5 7l1 12.5h9l1-12.5M9.5 7V4.5h5V7" /></>
}

export function Icone({ nom, taille = 18 }) {
  return (
    <svg className="icone" width={taille} height={taille} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {TRACES[nom]}
    </svg>
  )
}
