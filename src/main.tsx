import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'
import { restoreAfterReload } from './lib/restore'
import { startCrossContextSync } from './lib/sync'

startCrossContextSync()
restoreAfterReload()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
