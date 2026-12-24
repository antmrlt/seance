/** Le symbole de Séance : quatre faces ambrées et un sommet décalé vers la lumière. */
export function Symbole({ taille = 20, fond = false }) {
  return (
    <svg viewBox={fond ? '-8 -8 80 80' : '5 5 54 54'} width={taille} height={taille} aria-hidden="true" className="symbole">
      {fond && <rect x="-8" y="-8" width="80" height="80" rx="14" fill="#131315" />}
      <polygon points="6,32 32,6 37,29" fill="#ffd08a" />
      <polygon points="32,6 58,32 37,29" fill="#f0a640" />
      <polygon points="58,32 32,58 37,29" fill="#9a5c17" />
      <polygon points="32,58 6,32 37,29" fill="#c47a1f" />
    </svg>
  )
}

/** Le logo : le symbole et « séance » en bas de casse. */
export function Logo() {
  return (
    <span className="marque" aria-label="Séance">
      <Symbole taille={20} />
      <span aria-hidden="true">séance</span>
    </span>
  )
}
