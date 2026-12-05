import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildMockServices, createPanelServices, createServices, readMockConfig } from '../../src/services'
import { createSafeStorage } from '../../src/services/storage'
import { createFakeChannelHub } from '../fixtures/fakeChannel'
import { createMemoryStorage } from '../fixtures/storage'

afterEach(() => vi.useRealTimers())

describe('readMockConfig (.env.example)', () => {
  it('usa 400 ms de latencia y avance automático apagado por defecto', () => {
    expect(readMockConfig({})).toEqual({ latencyMs: 400, autoAdvance: false })
  })

  it('lee la latencia, incluido 0 (que no debe confundirse con "sin valor")', () => {
    expect(readMockConfig({ VITE_MOCK_LATENCY_MS: '0' }).latencyMs).toBe(0)
    expect(readMockConfig({ VITE_MOCK_LATENCY_MS: '150' }).latencyMs).toBe(150)
  })

  it('ignora una latencia inválida', () => {
    for (const bad of ['', 'abc', '-5', '1.5', '12px']) {
      expect(readMockConfig({ VITE_MOCK_LATENCY_MS: bad }).latencyMs, bad).toBe(400)
    }
  })

  it('el avance automático se activa solo con "true"', () => {
    expect(readMockConfig({ VITE_MOCK_AUTO_ADVANCE: 'true' }).autoAdvance).toBe(true)
    for (const other of ['false', '1', 'TRUE', '', undefined]) {
      expect(readMockConfig({ VITE_MOCK_AUTO_ADVANCE: other }).autoAdvance, String(other)).toBe(false)
    }
  })
})

describe('buildMockServices', () => {
  const build = (latencyMs = 0) => {
    const backing = createMemoryStorage()
    return buildMockServices(
      { latencyMs, autoAdvance: false },
      { storage: createSafeStorage(() => backing), channelFactory: createFakeChannelHub().factory },
    )
  }

  it('arma la carta y los pedidos de demostración, de punta a punta', async () => {
    const { menuService, orderService } = build()
    const { dishes } = await menuService.getMenu()
    const flan = dishes.find((d) => d.id === 'flan')!

    const order = await orderService.createOrder({
      clientRequestId: 'r1',
      tableId: 12,
      items: [{ lineId: 'l1', dishId: 'flan', quantity: 2, selection: {} }],
      expectedTotalCents: flan.priceCents * 2,
    })

    expect(order.totalCents).toBe(flan.priceCents * 2)
    expect(await orderService.getOrders([order.id])).toEqual([order])
  })

  it('la latencia de un pedido es una sola (no se suma la de la carta que consulta por dentro)', async () => {
    vi.useFakeTimers()
    const { orderService } = build(400)

    let done = false
    const promise = orderService
      .createOrder({
        clientRequestId: 'r1',
        tableId: 12,
        items: [{ lineId: 'l1', dishId: 'flan', quantity: 1, selection: {} }],
        expectedTotalCents: 590000,
      })
      .then((o) => ((done = true), o))

    await vi.advanceTimersByTimeAsync(400)
    expect(done).toBe(true)
    await promise
  })
})

describe('createServices', () => {
  it('es el único punto de armado y devuelve siempre la misma instancia', () => {
    const services = createServices()
    expect(createServices()).toBe(services)
    expect(typeof services.menuService.getMenu).toBe('function')
    expect(typeof services.orderService.subscribe).toBe('function')
  })
})

describe('createPanelServices', () => {
  it('devuelve una sola instancia por página', () => {
    expect(createPanelServices()).toBe(createPanelServices())
  })

  it('incluye el estado de conexión del mock (realtime), con force para la demo', () => {
    const { realtime } = createPanelServices()
    expect(realtime.getStatus()).toBe('live')
    realtime.force('offline')
    expect(realtime.getStatus()).toBe('offline')
    realtime.force(null)
    expect(realtime.getStatus()).toBe('live')
  })

  it('comparte storage y canal con createServices: un pedido de la carta aparece en el panel', async () => {
    const panel = createPanelServices()
    const cart = createServices()
    expect(panel.authService.getState().status).toBe('restoring')
    await panel.authService.login('demo@fogon.test', 'fogon')

    const received: string[] = []
    panel.orderService.subscribe((e) => received.push(e.order.id), { kind: 'staff' })

    const order = await cart.orderService.createOrder({
      clientRequestId: 'panel-share-1',
      tableId: 3,
      items: [{ lineId: 'l1', dishId: 'flan', quantity: 1, selection: {} }],
      expectedTotalCents: 590000,
    })

    expect((await panel.orderService.listOrders({})).map((o) => o.id)).toContain(order.id)
    expect(received).toContain(order.id)
  })

  it('el orderService del panel exige sesión para las operaciones del personal (RF1)', async () => {
    const { orderService, authService } = createPanelServices()
    await authService.logout()
    await expect(orderService.listOrders({})).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
  })
})

describe('llamadas de mesa [P12]', () => {
  it('buildMockServices incluye tableService y la carta lo ve con otra instancia sobre el mismo almacenamiento', async () => {
    const backing = createMemoryStorage()
    const hub = createFakeChannelHub()
    const build = () =>
      buildMockServices({ latencyMs: 0, autoAdvance: false }, { storage: createSafeStorage(() => backing), channelFactory: hub.factory })
    const customer = build().tableService!
    const staff = build().tableService!
    const call = await customer.callWaiter(7)
    expect(await staff.listOpenCalls()).toEqual([call])
  })

  it('createPanelServices comparte el tableService con createServices', async () => {
    const panel = createPanelServices()
    expect(panel.tableService).toBe(createServices().tableService)
    const call = await createServices().tableService!.callWaiter(9)
    expect(await panel.tableService!.listOpenCalls()).toContainEqual(call)
  })
})
