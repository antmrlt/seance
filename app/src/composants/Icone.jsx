// Icônes à trait, toutes de la même épaisseur.
const TRACES = {
  chercher: <><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></>,
  effacer: <path d="M6 6l12 12M18 6 6 18" />,
  reglages: <><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></>,
  soustitres: <><rect x="3.5" y="5.5" width="17" height="13" rx="2" /><path d="M7 11.5h4M13.5 11.5H17M7 15h6.5M16 15h1" /></>,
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
  bouclier: <><path d="M12 3.5 5 6v5.5c0 4.3 2.9 7.4 7 9 4.1-1.6 7-4.7 7-9V6z" /><path d="m9 12 2.2 2.2L15.2 10" /></>,
  'bouclier-coupe': <><path d="M12 3.5 5 6v5.5c0 4.3 2.9 7.4 7 9 4.1-1.6 7-4.7 7-9V6z" /><path d="m9.8 9.8 4.4 4.4M14.2 9.8l-4.4 4.4" /></>,
  maison: <><path d="M4 11.2 12 4.5l8 6.7" /><path d="M6 9.8v9.7h12V9.8" /><path d="M10 19.5v-5h4v5" /></>,
  monde: <><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.4 2.3 3.6 5.2 3.6 8.5s-1.2 6.2-3.6 8.5c-2.4-2.3-3.6-5.2-3.6-8.5S9.6 5.8 12 3.5" /></>,
  ordinateur: <><rect x="3.5" y="5" width="17" height="11.5" rx="1.5" /><path d="M9 20h6M12 16.5V20" /></>,
  wifi: <path d="M3.5 9.5a12.5 12.5 0 0 1 17 0M6.5 13a8 8 0 0 1 11 0M9.5 16.3a3.7 3.7 0 0 1 5 0M12 19.3v.1" />,
  telephone: <><rect x="7" y="3" width="10" height="18" rx="2" /><path d="M11 18h2" /></>,
  corbeille: <><path d="M4.5 7h15M10 11v6M14 11v6" /><path d="M6.5 7l1 12.5h9l1-12.5M9.5 7V4.5h5V7" /></>
}

export function Icone({ nom, taille = 18 }) {
  return (
    <svg className="icone" width={taille} height={taille} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {TRACES[nom]}
    </svg>
  )
}
