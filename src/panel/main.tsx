import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/barlow-condensed/latin-600.css'
import '@fontsource/barlow-condensed/latin-800.css'
import '@fontsource/barlow/latin-400.css'
import '@fontsource/barlow/latin-500.css'
import '@fontsource/barlow/latin-600.css'
import '../styles/index.css'
import { createPanelServices } from '../services'
import { installDemoHelpers } from '../services/mock/demoHelpers'
import { PanelApp } from './PanelApp'

// Ayudas de consola (solo en desarrollo): las de la 001 más `expireToken`, `revokeSession`, `setConnection` y `cancelAsCustomer`.
const { raw, authService, orderService, realtime, tableService } = createPanelServices()
installDemoHelpers({ ...raw, authService, realtime })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PanelApp services={{ orderService, authService, realtime, tableService }} />
  </StrictMode>,
)
