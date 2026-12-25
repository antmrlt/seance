import '@fontsource-variable/inter'
import '@fontsource-variable/inter-tight'
import './style.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { CODE, definirTextes } from './langue.js'

const TEXTES = { en: () => import('virtual:textes-en'), es: () => import('virtual:textes-es'), de: () => import('virtual:textes-de') }

async function demarrer() {
  document.documentElement.lang = CODE
  // Les textes d'abord : le reste de l'interface les lit dès son chargement.
  if (TEXTES[CODE]) definirTextes((await TEXTES[CODE]()).default)
  const { App } = await import('./App.jsx')
  createRoot(document.getElementById('racine')).render(
    <StrictMode>
      <App />
    </StrictMode>
  )
}
void demarrer()
