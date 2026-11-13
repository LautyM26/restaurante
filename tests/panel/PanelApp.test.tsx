import { screen } from '@testing-library/react'
import { PanelApp } from '../../src/panel/PanelApp'
import { createFakeAuthService } from '../fixtures/fakeAuthService'
import { createFakeOrderService } from '../fixtures/fakeOrderService'
import { expectNoA11yViolations, renderPanel } from '../panelUtils'

const servicesFor = (authService = createFakeAuthService()) => ({ orderService: createFakeOrderService(), authService })

describe('PanelApp (con sesión: contenido provisorio)', () => {
  it('renderiza un main con el título del panel', () => {
    renderPanel(<PanelApp services={servicesFor()} />)
    const main = screen.getByRole('main')
    expect(main.querySelector('h1')?.textContent).toBe('Panel · Fogón')
    expect(screen.getAllByRole('main')).toHaveLength(1)
  })

  it('sin sesión muestra solo el ingreso: no monta el contenido del panel (RF1)', () => {
    renderPanel(<PanelApp services={servicesFor(createFakeAuthService({ status: 'signedOut' }))} />)
    expect(screen.getByLabelText('Correo')).toBeInTheDocument()
    expect(screen.queryByText('Panel · Fogón')).not.toBeInTheDocument()
  })

  it('no tiene violaciones de accesibilidad', async () => {
    const { container } = renderPanel(<PanelApp services={servicesFor()} />)
    await expectNoA11yViolations(container)
  })
})
