import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../../../src/panel/auth/AuthContext'
import { useWakeLock } from '../../../src/panel/shell/useWakeLock'
import { PanelServicesProvider } from '../../../src/services/PanelServicesContext'
import { createFakeAuthService } from '../../fixtures/fakeAuthService'
import { createFakeOrderService } from '../../fixtures/fakeOrderService'
import { createFakeRealtimeStatus } from '../../fixtures/fakeRealtimeStatus'

afterEach(() => {
  vi.restoreAllMocks()
  delete (navigator as { wakeLock?: unknown }).wakeLock
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
})

function installWakeLock() {
  const sentinels: { release: ReturnType<typeof vi.fn>; addEventListener: ReturnType<typeof vi.fn> }[] = []
  const request = vi.fn(async (type: string) => {
    void type
    const sentinel = { release: vi.fn(async () => {}), addEventListener: vi.fn() }
    sentinels.push(sentinel)
    return sentinel
  })
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } })
  return { request, sentinels }
}

const setVisibility = (state: 'visible' | 'hidden') => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: state })
  document.dispatchEvent(new Event('visibilitychange'))
}

function setup(authService = createFakeAuthService()) {
  const services = { orderService: createFakeOrderService(), authService, realtime: createFakeRealtimeStatus() }
  const wrapper = ({ children }: { children: ReactNode }) => (
    <PanelServicesProvider services={services}>
      <AuthProvider>{children}</AuthProvider>
    </PanelServicesProvider>
  )
  return { authService, ...renderHook(() => useWakeLock(), { wrapper }) }
}

describe('useWakeLock (RF61)', () => {
  it('pide el bloqueo de pantalla con sesión válida y panel visible', async () => {
    const { request } = installWakeLock()
    setup()
    await act(async () => {})
    expect(request).toHaveBeenCalledWith('screen')
  })

  it('no lo pide con la pestaña oculta', async () => {
    const { request } = installWakeLock()
    setVisibility('hidden')
    setup()
    await act(async () => {})
    expect(request).not.toHaveBeenCalled()
  })

  it('no lo pide sin sesión válida', async () => {
    const { request } = installWakeLock()
    setup(createFakeAuthService({ status: 'signedOut' }))
    await act(async () => {})
    expect(request).not.toHaveBeenCalled()
  })

  it('lo vuelve a pedir al volver a primer plano si el sistema lo soltó', async () => {
    const { request, sentinels } = installWakeLock()
    setup()
    await act(async () => {})
    // El navegador suelta el bloqueo al ocultar la pestaña y avisa con "release".
    const onRelease = sentinels[0].addEventListener.mock.calls.find(([name]) => name === 'release')![1] as () => void
    onRelease()
    setVisibility('hidden')
    await act(async () => setVisibility('visible'))
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('no pide un segundo bloqueo mientras el primero sigue vigente', async () => {
    const { request } = installWakeLock()
    setup()
    await act(async () => {})
    await act(async () => setVisibility('visible'))
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('lo suelta al cerrar sesión', async () => {
    const { sentinels } = installWakeLock()
    const { authService } = setup()
    await act(async () => {})
    await act(async () => authService.setState({ status: 'signedOut' }))
    expect(sentinels[0].release).toHaveBeenCalled()
  })

  it('lo suelta al desmontar', async () => {
    const { sentinels } = installWakeLock()
    const { unmount } = setup()
    await act(async () => {})
    unmount()
    expect(sentinels[0].release).toHaveBeenCalled()
  })

  it('sin la API o si el pedido falla no lanza error', async () => {
    expect(() => setup()).not.toThrow()
    const { request } = installWakeLock()
    request.mockRejectedValueOnce(new Error('NotAllowedError'))
    setup()
    await act(async () => {})
    expect(request).toHaveBeenCalled()
  })
})
