// Raíz del panel de cocina y salón (plan §3): servicios, idioma, movimiento, puerta de autenticación y, con sesión,
// estación (StationGate) + estado del tablero (BoardProvider) + cáscara (PanelShell). Las alertas se suman en T7.
import { useEffect } from 'react'
import { MotionConfig } from 'motion/react'
import { I18nProvider } from '../i18n/I18nContext'
import type { PanelServices } from '../services/contracts'
import { PanelServicesProvider } from '../services/PanelServicesContext'
import { AuthProvider } from './auth/AuthContext'
import { AuthGate } from './auth/AuthGate'
import { BoardProvider, useBoard } from './board/BoardContext'
import { PanelShell } from './shell/PanelShell'
import { StationProvider, useStation } from './station/StationContext'
import { StationGate } from './station/StationGate'

/** El tablero necesita la estación: `StationGate` garantiza que ya se eligió. */
function BoardArea() {
  const { station } = useStation()
  if (!station) return null
  return (
    <BoardProvider key={station} station={station}>
      <ConnectedShell />
    </BoardProvider>
  )
}

function ConnectedShell() {
  const { counts, lastUpdatedAt } = useBoard()
  return <PanelShell counts={counts} updatedAt={lastUpdatedAt} />
}

export function PanelApp({ services }: { services: PanelServices }) {
  // Activa la escala tipográfica mayor del panel en monitores grandes (`html.panel`, plan §9.6).
  useEffect(() => {
    document.documentElement.classList.add('panel')
    return () => document.documentElement.classList.remove('panel')
  }, [])

  return (
    <PanelServicesProvider services={services}>
      <I18nProvider>
        <MotionConfig reducedMotion="user">
          <AuthProvider>
            <AuthGate>
              <StationProvider>
                <StationGate>
                  <BoardArea />
                </StationGate>
              </StationProvider>
            </AuthGate>
          </AuthProvider>
        </MotionConfig>
      </I18nProvider>
    </PanelServicesProvider>
  )
}
