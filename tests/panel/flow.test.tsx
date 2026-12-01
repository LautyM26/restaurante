// Flujo completo carta <-> panel (T10 de la spec 002, spec §8.2): servicios simulados REALES que comparten
// almacenamiento y un canal falso (como pestañas del mismo navegador), sin latencia ni servicios falsos.
// (axe no se corre aquí: tres apps en un mismo documento duplican landmarks; cada pantalla ya lo cubre en sus tests.)
// Tres "dispositivos": el celular del cliente (CustomerApp), la tablet de Cocina y el celular del Salón, cada uno con
// su propia instancia de servicios, de modo que los cambios llegan por el canal (origen 'remote') y no como propios.
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../src/app/App'
import { PanelApp } from '../../src/panel/PanelApp'
import { STATION_STORAGE_KEY } from '../../src/panel/station/StationContext'
import { buildMockServices } from '../../src/services'
import type { MockServices } from '../../src/services'
import type { PanelServices } from '../../src/services/contracts'
import { createMockAuthService } from '../../src/services/mock/mockAuthService'
import { createLocalStorage, createSafeStorage } from '../../src/services/storage'
import { withStaffAuth } from '../../src/services/withStaffAuth'
import { createFakeChannelHub } from '../fixtures/fakeChannel'
import { createFakeRealtimeStatus } from '../fixtures/fakeRealtimeStatus'
import { createMemoryStorage } from '../fixtures/storage'
import { stubViewport } from '../panelUtils'

const CONFIG = { latencyMs: 0, autoAdvance: false }

/** Un panel del personal: servicios propios sobre el mismo storage y canal, con sesión de demostración ya iniciada. */
async function newPanelServices(hub: ReturnType<typeof createFakeChannelHub>): Promise<PanelServices> {
  const raw = buildMockServices(CONFIG, { storage: createLocalStorage(), channelFactory: hub.factory })
  const memory = createMemoryStorage()
  const authService = createMockAuthService({ latencyMs: 0, storage: createSafeStorage(() => memory) })
  await authService.login('demo@fogon.test', 'fogon')
  return { orderService: withStaffAuth(raw.orderService, authService), authService, realtime: createFakeRealtimeStatus('live'), tableService: raw.tableService }
}

function mountPanel(services: PanelServices, station: 'kitchen' | 'floor') {
  localStorage.setItem(STATION_STORAGE_KEY, station) // la estación se lee al montar: cada panel la fija antes
  return render(<PanelApp services={services} />)
}

async function sendABurger(scope: HTMLElement) {
  const view = within(scope)
  await view.findByText('Mesa 12') // agregar se habilita con la mesa verificada
  await userEvent.click(await view.findByRole('button', { name: /Hamburguesa Fogón/ }))
  const sheet = await screen.findByRole('dialog')
  await userEvent.click(within(sheet).getByRole('radio', { name: /Jugoso/ }))
  await userEvent.click(within(sheet).getByRole('button', { name: /^Agregar/ }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  await userEvent.click(await view.findByRole('button', { name: /Ver pedido/ }))
  await userEvent.click(await screen.findByRole('button', { name: /^Enviar pedido/ }))
  return view.findByRole('article')
}

const currentStep = (scope: HTMLElement) => within(scope).getByRole('listitem', { current: 'step' })

describe('flujo completo carta + panel (spec 002 §8.2)', () => {
  let hub: ReturnType<typeof createFakeChannelHub>
  let customerServices: MockServices

  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    stubViewport(true) // tablet: el tablero muestra todas las columnas a la vez
    hub = createFakeChannelHub()
    customerServices = buildMockServices(CONFIG, { storage: createLocalStorage(), channelFactory: hub.factory })
  })
  afterEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it('el pedido va de la carta a Cocina, a Salón y a "Entregado", y cada estado se ve en "Mis pedidos"', async () => {
    const kitchenServices = await newPanelServices(hub)
    const floorServices = await newPanelServices(hub)
    const kitchen = mountPanel(kitchenServices, 'kitchen')
    const floor = mountPanel(floorServices, 'floor')
    window.history.replaceState(null, '', '/?mesa=12')
    const phone = render(<App services={customerServices} />)

    // 1. El cliente envía un pedido desde la mesa 12.
    const card = await sendABurger(phone.container)
    expect(within(card).getByText('Pedido enviado')).toBeInTheDocument()
    const [order] = await customerServices.orderService.listOrders({})
    const code = order.code

    // 2. Cocina muestra la tarjeta y la alerta "Pedido nuevo".
    const k = within(kitchen.container)
    expect(await k.findByRole('article', { name: new RegExp(`${code}, mesa 12`) })).toBeInTheDocument()
    expect(await k.findByText(`Pedido nuevo ${code}`)).toBeInTheDocument()

    // 3. Confirmar -> Empezar -> Listo; la carta muestra cada estado.
    await userEvent.click(k.getByRole('button', { name: `Confirmar ${code}` }))
    await waitFor(() => expect(currentStep(phone.container)).toHaveTextContent('Confirmado'))
    await userEvent.click(await k.findByRole('button', { name: `Empezar ${code}` }))
    await waitFor(() => expect(currentStep(phone.container)).toHaveTextContent('En preparación'))
    await userEvent.click(await k.findByRole('button', { name: `Listo ${code}` }))
    await waitFor(() => expect(currentStep(phone.container)).toHaveTextContent('Listo para servir'))

    // 4. Salón recibe "Listo para servir" (alerta y tarjeta) y entrega.
    const f = within(floor.container)
    expect(await f.findByText(`Pedido ${code} listo`)).toBeInTheDocument()
    await userEvent.click(await f.findByRole('button', { name: `Entregar ${code}` }))

    // 5. La carta muestra "Entregado" y el pedido sale de los dos tableros.
    await waitFor(() => expect(within(phone.container).getAllByText('Entregado').length).toBeGreaterThan(0))
    await waitFor(() => expect(k.queryByRole('article', { name: new RegExp(code) })).not.toBeInTheDocument())
    await waitFor(() => expect(f.queryByRole('article', { name: new RegExp(code) })).not.toBeInTheDocument())
  })

  it('un pedido cancelado mientras se prepara muestra el modal crítico en Cocina (RF35)', async () => {
    const kitchenServices = await newPanelServices(hub)
    const kitchen = mountPanel(kitchenServices, 'kitchen')
    window.history.replaceState(null, '', '/?mesa=12')
    const phone = render(<App services={customerServices} />)
    await sendABurger(phone.container)
    const [order] = await customerServices.orderService.listOrders({})
    const k = within(kitchen.container)
    await k.findByRole('article', { name: new RegExp(order.code) })
    await userEvent.click(k.getByRole('button', { name: `Confirmar ${order.code}` }))
    await userEvent.click(await k.findByRole('button', { name: `Empezar ${order.code}` }))
    await k.findByRole('button', { name: `Listo ${order.code}` }) // ya está en preparación

    await customerServices.orderService.updateOrderStatus(order.id, 'cancelled', 'preparing') // otro dispositivo cancela

    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveAccessibleName(`Pedido ${order.code} cancelado`)
    expect(dialog).toHaveAccessibleDescription(/Mesa 12.*En preparación/)
    await userEvent.click(within(dialog).getByRole('button', { name: 'Entendido' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
  })

  it('[P12] la carta llama al mozo y el Salón lo atiende ("Atendida")', async () => {
    const floorServices = await newPanelServices(hub)
    const floor = mountPanel(floorServices, 'floor')
    window.history.replaceState(null, '', '/?mesa=12')
    const phone = render(<App services={customerServices} />)
    const f = within(floor.container)

    await userEvent.click(await within(phone.container).findByRole('button', { name: 'Llamar al mozo' }))
    expect(await within(phone.container).findByRole('button', { name: 'Avisamos al mozo' })).toBeDisabled()

    expect(await f.findByText('Mesa 12')).toBeInTheDocument()
    expect((await f.findAllByText('Mesa 12 llama al mozo')).length).toBeGreaterThan(0)
    await userEvent.click(f.getByRole('button', { name: 'Atendida, mesa 12' }))
    await waitFor(() => expect(f.queryByRole('button', { name: 'Atendida, mesa 12' })).not.toBeInTheDocument())
  })
})
