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

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
