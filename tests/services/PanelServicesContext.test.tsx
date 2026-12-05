import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { PanelServicesProvider, usePanelServices } from '../../src/services/PanelServicesContext'
import { createFakeAuthService } from '../fixtures/fakeAuthService'
import { createFakeOrderService } from '../fixtures/fakeOrderService'
import { createFakeRealtimeStatus } from '../fixtures/fakeRealtimeStatus'

/** Pantalla mínima que depende solo de usePanelServices(). */
function Probe() {
  const { authService } = usePanelServices()
  return <p>{authService.getState().status}</p>
}

describe('PanelServicesProvider', () => {
  it('entrega los servicios del panel a quien los pide', () => {
    const services = {
      orderService: createFakeOrderService(),
      authService: createFakeAuthService({ status: 'signedOut' }),
      realtime: createFakeRealtimeStatus(),
    }
    render(
      <PanelServicesProvider services={services}>
        <Probe />
      </PanelServicesProvider>,
    )
    expect(screen.getByText('signedOut')).toBeInTheDocument()
  })

  it('fuera del provider falla con un mensaje claro', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    expect(() => render(<Probe />)).toThrow('usePanelServices debe usarse dentro de <PanelServicesProvider>')
    error.mockRestore()
  })
})
