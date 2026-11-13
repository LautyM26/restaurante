// Ayudas de test del panel: mismo MotionConfig que la carta y los providers que el panel vaya sumando.
import type { ReactElement } from 'react'
import { AuthProvider } from '../src/panel/auth/AuthContext'
import { PanelServicesProvider } from '../src/services/PanelServicesContext'
import { createFakeAuthService } from './fixtures/fakeAuthService'
import type { FakeAuthService } from './fixtures/fakeAuthService'
import { createFakeOrderService } from './fixtures/fakeOrderService'
import { createFakeRealtimeStatus } from './fixtures/fakeRealtimeStatus'
import type { FakeRealtimeStatus } from './fixtures/fakeRealtimeStatus'
import { renderWithProviders } from './utils'

export { expectNoA11yViolations } from './utils'

/** Renderiza una pantalla del panel sin servicios (solo el MotionConfig sin animaciones). */
export function renderPanel(ui: ReactElement) {
  return renderWithProviders(ui)
}

/**
 * Renderiza dentro de los providers de autenticación del panel (servicios del panel con el `authService` falso,
 * idioma y `AuthProvider`). Devuelve también el `authService` para controlarlo desde el test.
 */
export function renderPanelAuth(
  ui: ReactElement,
  {
    authService = createFakeAuthService(),
    realtime = createFakeRealtimeStatus(),
  }: { authService?: FakeAuthService; realtime?: FakeRealtimeStatus } = {},
) {
  const services = { orderService: createFakeOrderService(), authService, realtime }
  const result = renderWithProviders(
    <PanelServicesProvider services={services}>
      <AuthProvider>{ui}</AuthProvider>
    </PanelServicesProvider>,
    { i18n: true },
  )
  return { ...result, authService, realtime }
}
