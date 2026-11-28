import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { act } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { Order } from '../../src/domain/types'
import { PanelApp } from '../../src/panel/PanelApp'
import { STATION_STORAGE_KEY } from '../../src/panel/station/StationContext'
import { createFakeAuthService } from '../fixtures/fakeAuthService'
import { makeBoardOrder } from '../fixtures/boardOrders'
import { createFakeOrderService } from '../fixtures/fakeOrderService'
import { createFakeRealtimeStatus } from '../fixtures/fakeRealtimeStatus'
import { expectNoA11yViolations, renderPanel, stubViewport } from '../panelUtils'

const servicesFor = (authService = createFakeAuthService(), orders: Order[] = [], realtime = createFakeRealtimeStatus()) => ({
  orderService: createFakeOrderService({ orders }),
  authService,
  realtime,
})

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

  it('carga las comandas y el resumen muestra las cifras reales; la píldora refleja la conexión (RF13, RF50)', async () => {
    localStorage.setItem(STATION_STORAGE_KEY, 'kitchen')
    const realtime = createFakeRealtimeStatus('connecting')
    const orders = [makeBoardOrder('pending', { id: 'a', createdAt: new Date().toISOString() }), makeBoardOrder('ready', { id: 'b', createdAt: new Date().toISOString() })]
    renderPanel(<PanelApp services={servicesFor(createFakeAuthService(), orders, realtime)} />)
    expect(await screen.findByText('1 nueva')).toBeInTheDocument()
    expect(screen.getByText('1 lista')).toBeInTheDocument()
    expect(screen.getByText('Reconectando…')).toBeInTheDocument()
  })

  it('el panel muestra el tablero real: la comanda demorada cuenta en el resumen y aparece en su columna (RF47)', async () => {
    localStorage.setItem(STATION_STORAGE_KEY, 'kitchen')
    const old = makeBoardOrder('pending', { id: 'old', code: 'OLD1', createdAt: new Date(Date.now() - 12 * 60_000).toISOString() })
    renderPanel(<PanelApp services={servicesFor(createFakeAuthService(), [old])} />)
    expect(await screen.findByRole('article', { name: /OLD1/ })).toBeInTheDocument()
    expect(screen.getByText('1 demorada')).toBeInTheDocument()
    expect(screen.getByText('Demorada · 12 min')).toBeInTheDocument()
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

  it('el título de la pestaña lleva la cantidad de nuevas y una cancelación crítica abre el modal hasta "Entendido" (RF35, RF41)', async () => {
    stubViewport(true)
    localStorage.setItem(STATION_STORAGE_KEY, 'kitchen')
    const prep = makeBoardOrder('preparing', { id: 'p1', code: 'PREP', tableId: 12, createdAt: new Date().toISOString() })
    const newer = makeBoardOrder('pending', { id: 'n1', code: 'NEW1', createdAt: new Date().toISOString() })
    const services = servicesFor(createFakeAuthService(), [prep, newer])
    renderPanel(<PanelApp services={services} />)
    await screen.findByRole('article', { name: /PREP/ })
    await waitFor(() => expect(document.title).toBe('(1) Cocina · Fogón'))
    const at = new Date(Date.now() + 10 * 60_000).toISOString()
    act(() =>
      services.orderService.emit({
        type: 'order.status_changed',
        previousStatus: 'preparing',
        order: { ...prep, status: 'cancelled', updatedAt: at, statusHistory: [...prep.statusHistory, { status: 'cancelled', at }] },
      }),
    )
    const alert = await screen.findByRole('alertdialog', { name: /Pedido PREP cancelado/i })
    expect(alert).toHaveAccessibleDescription(/Mesa 12/)
    await userEvent.click(within(alert).getByRole('button', { name: 'Entendido' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
  })
})
