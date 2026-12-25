// L'interface se compile depuis app/ vers interface/, que le serveur sert tel quel.
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { traductions } from './app/langues/greffon.js'

export default defineConfig({
  root: 'app',
  base: './',
  plugins: [traductions(), react()],
  build: {
    outDir: '../interface',
    emptyOutDir: true,
    // La politique de sécurité du serveur refuse les data: URI : tout reste en fichiers.
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false }
  },
  server: {
    // `npm run demo` sert l'API sur de fausses données ; `npm run dev` la relaie.
    proxy: { '/api': { target: 'http://127.0.0.1:7901', changeOrigin: true } }
  }
})
