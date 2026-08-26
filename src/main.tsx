import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@doranjs/ui/styles.css'
import '@doranjs/react/styles.css'
import './index.css'
import App from './App'
import { ensureSettings, migrateSubscriptions } from './lib/db'

ensureSettings()
  .then(migrateSubscriptions)
  .catch(console.error)

// PWA: register the service worker; skipWaiting/claim inside makes each
// page load pick up the newest build on the next refresh
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(console.error)
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
