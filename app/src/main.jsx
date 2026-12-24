import '@fontsource-variable/inter'
import '@fontsource-variable/inter-tight'
import './style.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.jsx'

createRoot(document.getElementById('racine')).render(
  <StrictMode>
    <App />
  </StrictMode>
)
