import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'
import { restoreAfterReload } from './lib/restore'
import { installExternalLinkHandler } from './lib/transport/links'
import { startCrossContextSync } from './lib/sync'

startCrossContextSync()
restoreAfterReload()
installExternalLinkHandler()   // desktop app: links to other sites open in the default browser

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
