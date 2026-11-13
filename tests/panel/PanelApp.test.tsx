import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { PanelApp } from '../../src/panel/PanelApp'
import { STATION_STORAGE_KEY } from '../../src/panel/station/StationContext'
import { createFakeAuthService } from '../fixtures/fakeAuthService'
import { createFakeOrderService } from '../fixtures/fakeOrderService'
import { expectNoA11yViolations, renderPanel } from '../panelUtils'

const servicesFor = (authService = createFakeAuthService()) => ({ orderService: createFakeOrderService(), authService })

afterEach(() => localStorage.clear())

describe('PanelApp (con sesión)', () => {
  it('sin estación recordada pide elegirla y, al elegir, muestra la cáscara con un solo main', async () => {
    renderPanel(<PanelApp services={servicesFor()} />)
    expect(screen.getByRole('heading', { name: 'Elegí tu estación' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Cocina/ }))
    expect(screen.getAllByRole('main')).toHaveLength(1)
    expect(screen.getByRole('list', { name: 'Resumen del tablero' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cuenta' })).toBeInTheDocument()
  })

  it('con estación recordada entra directo al panel de esa estación', () => {
    localStorage.setItem(STATION_STORAGE_KEY, 'floor')
    renderPanel(<PanelApp services={servicesFor()} />)
    expect(screen.getByRole('heading', { level: 1, name: 'Fogón · Salón' })).toBeInTheDocument()
    expect(screen.getByText('0 en cocina')).toBeInTheDocument()
  })

  it('marca <html> con la clase panel mientras está montado', () => {
    const { unmount } = renderPanel(<PanelApp services={servicesFor()} />)
    expect(document.documentElement).toHaveClass('panel')
    unmount()
    expect(document.documentElement).not.toHaveClass('panel')
  })

  it('sin sesión muestra solo el ingreso: no monta estación ni panel (RF1)', () => {
    renderPanel(<PanelApp services={servicesFor(createFakeAuthService({ status: 'signedOut' }))} />)
    expect(screen.getByLabelText('Correo')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Elegí tu estación' })).not.toBeInTheDocument()
  })

  it('cerrar sesión desde la cuenta confirma, llama a logout y conserva la estación (RF8)', async () => {
    localStorage.setItem(STATION_STORAGE_KEY, 'kitchen')
    const authService = createFakeAuthService()
    renderPanel(<PanelApp services={servicesFor(authService)} />)
    await userEvent.click(screen.getByRole('button', { name: 'Cuenta' }))
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Volver' }))
    expect(authService.logout).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cerrar sesión' }))
    expect(authService.logout).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem(STATION_STORAGE_KEY)).toBe('kitchen')
  })

  it('no tiene violaciones de accesibilidad (selector de estación y cáscara)', async () => {
    const first = renderPanel(<PanelApp services={servicesFor()} />)
    await expectNoA11yViolations(first.container)
    first.unmount()
    localStorage.setItem(STATION_STORAGE_KEY, 'kitchen')
    const second = renderPanel(<PanelApp services={servicesFor()} />)
    await expectNoA11yViolations(second.container)
  })
})
