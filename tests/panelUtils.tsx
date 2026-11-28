// Ayudas de test del panel: mismo MotionConfig que la carta y los providers que el panel vaya sumando.
import type { ReactElement } from 'react'
import { vi } from 'vitest'
import type { Station } from '../src/domain/board'
import { AlertsProvider } from '../src/panel/alerts/AlertsContext'
import { BoardProvider } from '../src/panel/board/BoardContext'
import { AuthProvider } from '../src/panel/auth/AuthContext'
import { PanelServicesProvider } from '../src/services/PanelServicesContext'
import { createFakeAuthService } from './fixtures/fakeAuthService'
import type { FakeAuthService } from './fixtures/fakeAuthService'
import { createFakeOrderService } from './fixtures/fakeOrderService'
import type { FakeOrderService } from './fixtures/fakeOrderService'
import { createFakeSoundPlayer } from './fixtures/fakeSoundPlayer'
import type { FakeSoundPlayer } from './fixtures/fakeSoundPlayer'
import { createFakeRealtimeStatus } from './fixtures/fakeRealtimeStatus'
import type { FakeRealtimeStatus } from './fixtures/fakeRealtimeStatus'
import type { Order } from '../src/domain/types'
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

/** Simula el ancho de la ventana: `true` = tableta o más (≥ 768 px), `false` = celular. Restaurar con `vi.restoreAllMocks()`. */
export function stubViewport(wide: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) =>
      ({
        matches: wide && query.includes('min-width: 768px'),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  )
}

/**
 * Renderiza dentro del tablero real (`BoardProvider`) con un `orderService` falso que, por defecto, acepta cada
 * cambio de estado y devuelve la comanda avanzada. Devuelve los servicios para controlarlos desde el test.
 */
export function renderPanelBoard(
  ui: ReactElement,
  {
    orders = [],
    station = 'kitchen',
    authService = createFakeAuthService(),
    realtime = createFakeRealtimeStatus(),
    orderService = createFakeOrderService({ orders }),
    soundPlayer = createFakeSoundPlayer(),
  }: { orders?: Order[]; station?: Station; authService?: FakeAuthService; realtime?: FakeRealtimeStatus; orderService?: FakeOrderService; soundPlayer?: FakeSoundPlayer } = {},
) {
  orderService.updateOrderStatus.mockImplementation(async (id, to) => {
    const index = orderService.orders.findIndex((o) => o.id === id)
    const at = new Date().toISOString()
    const current = orderService.orders[index]
    const updated: Order = { ...current, status: to, updatedAt: at, statusHistory: [...current.statusHistory, { status: to, at }] }
    orderService.orders[index] = updated
    return updated
  })
  const result = renderWithProviders(
    <PanelServicesProvider services={{ orderService, authService, realtime }}>
      <AuthProvider>
        <AlertsProvider station={station} soundPlayer={soundPlayer}>
          <BoardProvider station={station}>{ui}</BoardProvider>
        </AlertsProvider>
      </AuthProvider>
    </PanelServicesProvider>,
    { i18n: true, liveRegion: true },
  )
  return { ...result, orderService, authService, realtime, soundPlayer }
}
