import { act, render, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AlertDraft } from '../../../src/domain/alertRules'
import type { Station } from '../../../src/domain/board'
import type { Order, OrderEvent, OrderStatus } from '../../../src/domain/types'
import { I18nProvider } from '../../../src/i18n/I18nContext'
import { LiveRegionProvider } from '../../../src/ui/LiveRegion'
import { AlertsProvider, useAlerts } from '../../../src/panel/alerts/AlertsContext'
import type { AlertsApi } from '../../../src/panel/alerts/AlertsContext'
import { BoardProvider, useBoard } from '../../../src/panel/board/BoardContext'
import type { BoardApi } from '../../../src/panel/board/BoardContext'
import { ServiceError } from '../../../src/services/contracts'
import { PanelServicesProvider } from '../../../src/services/PanelServicesContext'
import { createFakeAuthService, testSession, testUser } from '../../fixtures/fakeAuthService'
import type { FakeAuthService } from '../../fixtures/fakeAuthService'
import { makeBoardOrder } from '../../fixtures/boardOrders'
import { createFakeOrderService } from '../../fixtures/fakeOrderService'
import type { FakeOrderService } from '../../fixtures/fakeOrderService'
import { createFakeSoundPlayer } from '../../fixtures/fakeSoundPlayer'
import { createFakeRealtimeStatus } from '../../fixtures/fakeRealtimeStatus'
import type { FakeRealtimeStatus } from '../../fixtures/fakeRealtimeStatus'

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const iso = (ms: number) => new Date(ms).toISOString()
/** Pedido creado "ahora": no queda demorado durante la prueba. */
const fresh = (status: OrderStatus, over: Partial<Order> = {}) => makeBoardOrder(status, { createdAt: iso(Date.now()), ...over })
/** El mismo pedido en otro estado, `seconds` después de su última actualización. */
const advanced = (order: Order, status: OrderStatus, seconds = 10): Order => {
  const at = iso(Date.parse(order.updatedAt) + seconds * 1000)
  return { ...order, status, updatedAt: at, statusHistory: [...order.statusHistory, { status, at }] }
}
const changed = (order: Order, previousStatus: OrderStatus): OrderEvent => ({ type: 'order.status_changed', order, previousStatus })
const created = (order: Order): OrderEvent => ({ type: 'order.created', order })

interface Setup {
  orderService: FakeOrderService
  authService: FakeAuthService
  realtime: FakeRealtimeStatus
  pushAlerts: ReturnType<typeof vi.fn<(drafts: AlertDraft[]) => void>>
  board: () => BoardApi
  drafts: () => AlertDraft[]
  ids: () => string[]
  statusOf: (id: string) => OrderStatus | undefined
  unmount: () => void
}

function setup(
  orders: Order[] = [],
  { station = 'kitchen', authService = createFakeAuthService(), filterList = true }: { station?: Station; authService?: FakeAuthService; filterList?: boolean } = {},
): Setup {
  const orderService = createFakeOrderService({ orders })
  // El fake devuelve todo; el tablero y la resincronización filtran por estado y por `since`.
  orderService.listOrders.mockImplementation(async ({ statuses, since }) =>
    orderService.orders.filter(
      (o) => !filterList || ((!statuses || statuses.includes(o.status)) && (since === undefined || Date.parse(o.updatedAt) > Date.parse(since))),
    ),
  )
  const realtime = createFakeRealtimeStatus()
  const pushAlerts = vi.fn<(drafts: AlertDraft[]) => void>()
  let current!: BoardApi
  function Probe() {
    current = useBoard()
    return null
  }
  const view = render(
    <PanelServicesProvider services={{ orderService, authService, realtime }}>
      <BoardProvider station={station} pushAlerts={pushAlerts}>
        <Probe />
      </BoardProvider>
    </PanelServicesProvider>,
  )
  return {
    orderService,
    authService,
    realtime,
    pushAlerts,
    board: () => current,
    drafts: () => pushAlerts.mock.calls.flatMap(([list]) => list),
    ids: () => current.items.map((item) => item.order.id),
    statusOf: (id) => current.items.find((item) => item.order.id === id)?.status,
    unmount: view.unmount,
  }
}

async function ready(s: Setup) {
  await waitFor(() => expect(s.board().status).toBe('ready'))
}
const flush = () => act(async () => {})
const emit = (s: Setup, event: OrderEvent) => act(() => s.orderService.emit(event))
const kinds = (s: Setup) => s.drafts().map((d) => d.kind)

/** Una promesa que el test resuelve o rechaza cuando quiere (respuestas lentas del servicio). */
function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)))
  return { promise, resolve, reject }
}

describe('BoardProvider: carga y tiempo real (plan §5.3)', () => {
  it('suscribe ANTES de pedir las comandas y aplica el buffer sin alertas individuales (CL42)', async () => {
    const a = fresh('pending', { id: 'a', code: 'AAAA' })
    const b = fresh('pending', { id: 'b', code: 'BBBB' })
    const s0 = createFakeOrderService({ orders: [a] })
    const list = deferred<Order[]>()
    s0.listOrders.mockReturnValueOnce(list.promise)
    const pushAlerts = vi.fn<(drafts: AlertDraft[]) => void>()
    let board!: BoardApi
    function Probe() {
      board = useBoard()
      return null
    }
    render(
      <PanelServicesProvider services={{ orderService: s0, authService: createFakeAuthService(), realtime: createFakeRealtimeStatus() }}>
        <BoardProvider station="kitchen" pushAlerts={pushAlerts}>
          <Probe />
        </BoardProvider>
      </PanelServicesProvider>,
    )

    expect(s0.subscribe).toHaveBeenCalledWith(expect.any(Function), { kind: 'staff' })
    expect(s0.subscribe.mock.invocationCallOrder[0]).toBeLessThan(s0.listOrders.mock.invocationCallOrder[0])
    expect(board.status).toBe('loading')

    act(() => s0.emit(created(b))) // llega mientras carga
    expect(board.items).toHaveLength(0)
    await act(async () => list.resolve([a]))

    expect(board.status).toBe('ready')
    expect(board.items.map((i) => i.order.id).sort()).toEqual(['a', 'b'])
    const drafts = pushAlerts.mock.calls.flatMap(([d]) => d)
    expect(drafts.map((d) => d.kind)).not.toContain('order.new')
  })

  it('carga solo los estados activos y no muestra un pedido final aunque el servidor lo devuelva', async () => {
    // Un servidor que ignora el filtro no hace aparecer lo entregado.
    const s = setup([fresh('pending', { id: 'a' }), fresh('delivered', { id: 'd' })], { filterList: false })
    await ready(s)
    expect(s.orderService.listOrders).toHaveBeenCalledWith({ statuses: ['pending', 'accepted', 'preparing', 'ready'] })
    expect(s.ids()).toEqual(['a'])
    expect(s.drafts()).toEqual([]) // la carga inicial no alerta (RF53)
  })

  it('un error de carga queda en "error" y reload() reintenta', async () => {
    const s0 = createFakeOrderService({ orders: [fresh('pending', { id: 'a' })] })
    s0.listOrders.mockRejectedValueOnce(new ServiceError('NETWORK', 'sin red'))
    let board!: BoardApi
    function Probe() {
      board = useBoard()
      return null
    }
    render(
      <PanelServicesProvider services={{ orderService: s0, authService: createFakeAuthService(), realtime: createFakeRealtimeStatus() }}>
        <BoardProvider station="kitchen">
          <Probe />
        </BoardProvider>
      </PanelServicesProvider>,
    )
    await waitFor(() => expect(board.status).toBe('error'))
    act(() => board.reload())
    await waitFor(() => expect(board.status).toBe('ready'))
    expect(board.items.map((i) => i.order.id)).toEqual(['a'])
    expect(s0.subscriptions.filter((x) => x.active)).toHaveLength(1) // sin suscripciones duplicadas
  })

  it('un evento más viejo no pisa el estado actual (CL26)', async () => {
    const ready_ = fresh('ready', { id: 'a' })
    const s = setup([ready_])
    await ready(s)
    const older: Order = { ...ready_, status: 'preparing', updatedAt: iso(Date.parse(ready_.updatedAt) - 60_000), statusHistory: ready_.statusHistory.slice(0, 3) }
    await emit(s, changed(older, 'accepted'))
    expect(s.statusOf('a')).toBe('ready')
    expect(s.drafts()).toEqual([])
  })

  it('un pedido nuevo en vivo aparece y alerta (Cocina); entregado sale del tablero', async () => {
    const s = setup([])
    await ready(s)
    const a = fresh('pending', { id: 'a', code: 'AAAA' })
    await emit(s, created(a))
    expect(s.ids()).toEqual(['a'])
    expect(kinds(s)).toEqual(['order.new'])

    const delivered = advanced(advanced(advanced(advanced(a, 'accepted'), 'preparing'), 'ready'), 'delivered')
    await emit(s, changed(delivered, 'ready'))
    expect(s.ids()).toEqual([])
  })

  it('un evento duplicado (el mismo pedido otra vez) no alerta dos veces', async () => {
    const s = setup([])
    await ready(s)
    const a = fresh('pending', { id: 'a' })
    await emit(s, created(a))
    await emit(s, created(a))
    expect(kinds(s)).toEqual(['order.new'])
    expect(s.ids()).toEqual(['a'])
  })

  it('una cancelación en curso queda con sello y crítica; sale con acknowledgeCancel', async () => {
    const preparing = fresh('preparing', { id: 'a', code: 'AAAA' })
    const s = setup([preparing])
    await ready(s)
    const cancelled = advanced(preparing, 'cancelled')
    await emit(s, changed(cancelled, 'preparing'))

    const item = s.board().items.find((i) => i.order.id === 'a')!
    expect(item.status).toBe('cancelled')
    expect(item.cancelAck).toBe('pending')
    expect(item.cancelledFrom).toBe('preparing')
    expect(s.drafts()).toEqual([expect.objectContaining({ kind: 'order.cancelled', priority: 'critical' })])

    act(() => s.board().acknowledgeCancel('a'))
    expect(s.ids()).toEqual([])
  })

  it('una cancelación en pending sale sin sello (no exige confirmación)', async () => {
    const pending = fresh('pending', { id: 'a' })
    const s = setup([pending])
    await ready(s)
    await emit(s, changed(advanced(pending, 'cancelled'), 'pending'))
    expect(s.ids()).toEqual([])
  })

  it('una cancelación del cliente en pending (by: customer) se aplica como cualquier cancelación y alerta alta a Cocina (CL16)', async () => {
    const pending = fresh('pending', { id: 'a', code: 'AAAA' })
    const s = setup([pending])
    await ready(s)
    const byCustomer = advanced(pending, 'cancelled')
    byCustomer.statusHistory[byCustomer.statusHistory.length - 1] = { ...byCustomer.statusHistory.at(-1)!, by: 'customer' }
    await emit(s, changed(byCustomer, 'pending'))

    expect(s.ids()).toEqual([])
    expect(s.drafts()).toEqual([expect.objectContaining({ kind: 'order.cancelled', priority: 'high', sound: 'cancelled' })])
  })
})

describe('BoardProvider: movimientos (plan §5.4)', () => {
  it('es optimista: muestra el estado nuevo al instante, confirma con la respuesta y el eco propio no alerta (RF40)', async () => {
    // preparing → ready sí alertaría ("lista") si llegara como evento ajeno: el eco propio no debe hacerlo.
    const a = fresh('preparing', { id: 'a', code: 'AAAA' })
    const s = setup([a])
    await ready(s)
    const response = deferred<Order>()
    s.orderService.updateOrderStatus.mockReturnValueOnce(response.promise)

    act(() => void s.board().move('a', 'ready'))
    expect(s.statusOf('a')).toBe('ready')
    expect(s.board().items[0].moving).toBe(true)
    expect(s.board().items[0].order.status).toBe('preparing') // el dato del servidor sigue intacto
    expect(s.orderService.updateOrderStatus).toHaveBeenCalledWith('a', 'ready', 'preparing')

    const done = advanced(a, 'ready')
    await act(async () => {
      s.orderService.emit(changed(done, 'preparing')) // el eco llega antes que la respuesta
      response.resolve(done)
    })
    expect(s.statusOf('a')).toBe('ready')
    expect(s.board().items[0].moving).toBe(false)
    expect(s.board().items[0].order.status).toBe('ready')
    expect(kinds(s)).toEqual(['move.undo']) // ni 'order.ready' ni nada más
  })

  it('un cambio igual hecho por OTRO dispositivo sí alerta (el eco propio no lo silencia)', async () => {
    const a = fresh('preparing', { id: 'a' })
    const s = setup([a])
    await ready(s)
    await emit(s, changed(advanced(a, 'ready'), 'preparing'))
    expect(kinds(s)).toEqual(['order.ready'])
  })

  it('con un fallo de red revierte y ofrece reintentar con el mismo expectedStatus (RF29)', async () => {
    const a = fresh('pending', { id: 'a', code: 'AAAA' })
    const s = setup([a])
    await ready(s)
    s.orderService.updateOrderStatus.mockRejectedValueOnce(new ServiceError('NETWORK', 'sin red'))

    await act(async () => void s.board().move('a', 'accepted'))
    expect(s.statusOf('a')).toBe('pending')
    const failed = s.drafts().find((d) => d.kind === 'move.failed')!
    expect(failed).toMatchObject({ priority: 'high', vars: { code: 'AAAA' } })
    expect(failed.action).toBeTypeOf('function')

    const accepted = advanced(a, 'accepted')
    s.orderService.updateOrderStatus.mockResolvedValueOnce(accepted)
    await act(async () => failed.action!())
    expect(s.orderService.updateOrderStatus).toHaveBeenLastCalledWith('a', 'accepted', 'pending')
    expect(s.statusOf('a')).toBe('accepted')
  })

  it('el reintento no hace nada si la comanda ya cambió de estado por otro lado', async () => {
    const a = fresh('pending', { id: 'a' })
    const s = setup([a])
    await ready(s)
    s.orderService.updateOrderStatus.mockRejectedValueOnce(new ServiceError('SERVER', 'caído'))
    await act(async () => void s.board().move('a', 'accepted'))
    const failed = s.drafts().find((d) => d.kind === 'move.failed')!

    await emit(s, changed(advanced(a, 'accepted'), 'pending'))
    s.orderService.updateOrderStatus.mockClear()
    await act(async () => failed.action!())
    expect(s.orderService.updateOrderStatus).not.toHaveBeenCalled()
  })

  it('un doble toque hace una sola llamada (RF30)', async () => {
    const s = setup([fresh('pending', { id: 'a' })])
    await ready(s)
    const response = deferred<Order>()
    s.orderService.updateOrderStatus.mockReturnValueOnce(response.promise)

    act(() => {
      void s.board().move('a', 'accepted')
      void s.board().move('a', 'accepted')
    })
    expect(s.orderService.updateOrderStatus).toHaveBeenCalledTimes(1)
    await act(async () => response.resolve(advanced(fresh('pending', { id: 'a' }), 'accepted')))
  })

  it('STATUS_CONFLICT muestra el estado real y avisa el conflicto (RF26)', async () => {
    const a = fresh('pending', { id: 'a', code: 'AAAA' })
    const s = setup([a])
    await ready(s)
    const actual = advanced(advanced(a, 'accepted'), 'preparing')
    s.orderService.updateOrderStatus.mockRejectedValueOnce(new ServiceError('STATUS_CONFLICT', 'cambió', { order: actual }))

    await act(async () => void s.board().move('a', 'accepted'))

    expect(s.statusOf('a')).toBe('preparing')
    expect(kinds(s)).toContain('move.conflict')
  })

  it('un conflicto cuyo estado real ya es el pedido no avisa (RF27)', async () => {
    const a = fresh('pending', { id: 'a' })
    const s = setup([a])
    await ready(s)
    const already = advanced(a, 'accepted')
    s.orderService.updateOrderStatus.mockRejectedValueOnce(new ServiceError('STATUS_CONFLICT', 'cambió', { order: already }))

    await act(async () => void s.board().move('a', 'accepted'))

    expect(s.statusOf('a')).toBe('accepted')
    expect(kinds(s)).not.toContain('move.conflict')
  })

  it('INVALID_TRANSITION refresca esa comanda y avisa (RF28)', async () => {
    const a = fresh('pending', { id: 'a', code: 'AAAA' })
    const s = setup([a])
    await ready(s)
    const actual = advanced(a, 'cancelled')
    s.orderService.updateOrderStatus.mockRejectedValueOnce(new ServiceError('INVALID_TRANSITION', 'no'))
    s.orderService.getOrders.mockResolvedValueOnce([actual])

    await act(async () => void s.board().move('a', 'accepted'))

    expect(s.orderService.getOrders).toHaveBeenCalledWith(['a'])
    expect(s.ids()).toEqual([]) // cancelada en pending: ya no está en el tablero
    expect(kinds(s)).toContain('move.invalid')
  })

  it('UNAUTHORIZED revierte, avisa de la sesión y no reintenta (RF9)', async () => {
    const a = fresh('pending', { id: 'a' })
    const s = setup([a])
    await ready(s)
    s.orderService.updateOrderStatus.mockRejectedValueOnce(new ServiceError('UNAUTHORIZED', 'vencida'))

    await act(async () => void s.board().move('a', 'accepted'))

    expect(s.statusOf('a')).toBe('pending')
    const failed = s.drafts().find((d) => d.kind === 'move.failed')!
    expect(failed.vars.reason).toBe('session')
    expect(failed.action).toBeUndefined()
    expect(s.orderService.updateOrderStatus).toHaveBeenCalledTimes(1)
  })

  it('[P9] avanzar ofrece "Deshacer", que retrocede con el expectedStatus correcto', async () => {
    const a = fresh('pending', { id: 'a' })
    const s = setup([a])
    await ready(s)
    const accepted = advanced(a, 'accepted')
    s.orderService.updateOrderStatus.mockResolvedValueOnce(accepted)
    await act(async () => void s.board().move('a', 'accepted'))

    const undo = s.drafts().find((d) => d.kind === 'move.undo')!
    expect(undo.ttlMs).toBe(5000)
    expect(undo.action).toBeTypeOf('function')

    s.orderService.updateOrderStatus.mockResolvedValueOnce(advanced(accepted, 'pending'))
    await act(async () => undo.action!())
    expect(s.orderService.updateOrderStatus).toHaveBeenLastCalledWith('a', 'pending', 'accepted')
    expect(s.statusOf('a')).toBe('pending')
  })

  it('retroceder o cancelar no ofrece "Deshacer"', async () => {
    const a = fresh('preparing', { id: 'a' })
    const s = setup([a])
    await ready(s)
    s.orderService.updateOrderStatus.mockResolvedValueOnce(advanced(a, 'cancelled'))
    await act(async () => void s.board().move('a', 'cancelled'))
    expect(kinds(s)).not.toContain('move.undo')
  })
})

describe('BoardProvider: resincronización y conexión (plan §5.8)', () => {
  const lastSeenSince = (order: Order) => iso(Date.parse(order.updatedAt) - 5000)

  it('al volver a "en vivo" resincroniza con since = lastSeen − 5 s y resume lo que llegó (RF52)', async () => {
    const a = fresh('pending', { id: 'a' })
    const s = setup([a])
    await ready(s)
    s.orderService.listOrders.mockClear()

    act(() => s.realtime.setStatus('offline'))
    expect(s.board().connection).toBe('offline')
    expect(s.orderService.listOrders).not.toHaveBeenCalled()

    const b = fresh('pending', { id: 'b' })
    s.orderService.orders.push(b)
    act(() => s.realtime.setStatus('live'))
    await flush()

    expect(s.orderService.listOrders).toHaveBeenCalledWith({ since: lastSeenSince(a) })
    expect(s.ids().sort()).toEqual(['a', 'b'])
    expect(kinds(s)).toContain('sync.summary')
    expect(kinds(s)).not.toContain('order.new')
  })

  it('al volver a primer plano resincroniza', async () => {
    const a = fresh('pending', { id: 'a' })
    const s = setup([a])
    await ready(s)
    s.orderService.listOrders.mockClear()

    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    await flush()

    expect(s.orderService.listOrders).toHaveBeenCalledWith({ since: lastSeenSince(a) })
  })

  it('en segundo plano no resincroniza', async () => {
    const s = setup([fresh('pending', { id: 'a' })])
    await ready(s)
    s.orderService.listOrders.mockClear()
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    await flush()
    expect(s.orderService.listOrders).not.toHaveBeenCalled()
  })

  it('al volver a signedIn resincroniza; con la sesión vencida no aplica eventos y las acciones quedan deshabilitadas (RF7)', async () => {
    const a = fresh('pending', { id: 'a' })
    const s = setup([a])
    await ready(s)
    s.orderService.listOrders.mockClear()

    act(() => s.authService.setState({ status: 'expired', user: testUser }))
    expect(s.board().frozen).toBe(true)
    await emit(s, created(fresh('pending', { id: 'zzz' })))
    expect(s.ids()).toEqual(['a'])
    await act(async () => void s.board().move('a', 'accepted'))
    expect(s.orderService.updateOrderStatus).not.toHaveBeenCalled()
    expect(s.statusOf('a')).toBe('pending')
    expect(s.orderService.listOrders).not.toHaveBeenCalled()

    s.orderService.orders.push(fresh('pending', { id: 'zzz' }))
    act(() => s.authService.setState({ status: 'signedIn', session: testSession }))
    await flush()
    expect(s.board().frozen).toBe(false)
    expect(s.orderService.listOrders).toHaveBeenCalledWith({ since: lastSeenSince(a) })
    expect(s.ids().sort()).toEqual(['a', 'zzz'])
  })

  it('lastUpdatedAt marca la última vez que los datos se confirmaron', async () => {
    const s = setup([fresh('pending', { id: 'a' })])
    expect(s.board().lastUpdatedAt).toBeNull()
    await ready(s)
    expect(s.board().lastUpdatedAt).toBeTypeOf('number')
  })

  it('al desmontar no quedan suscripciones al servicio ni a la conexión (RNF5)', async () => {
    const s = setup([fresh('pending', { id: 'a' })])
    await ready(s)
    expect(s.realtime.activeListeners()).toBeGreaterThan(0)
    s.unmount()
    expect(s.orderService.subscriptions.every((x) => !x.active)).toBe(true)
    expect(s.realtime.activeListeners()).toBe(0)
  })
})

describe('BoardProvider: demora (plan §5.7)', () => {
  it('a los 10 min en pending emite una sola alerta sin recargar, y no para las ya demoradas al cargar (RF47, RF48)', async () => {
    vi.useFakeTimers()
    const now = Date.now()
    const nearly = makeBoardOrder('pending', { id: 'near', code: 'NEAR', createdAt: iso(now - 9 * 60_000) })
    const already = makeBoardOrder('pending', { id: 'late', code: 'LATE', createdAt: iso(now - 12 * 60_000) })
    const s = setup([nearly, already])
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(s.board().status).toBe('ready')
    s.orderService.listOrders.mockClear()

    for (let i = 0; i < 4 * 8; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000)
      })
    }
    // 32 s después: la que tenía 9 min ya pasó los 10.
    const delayed = s.drafts().filter((d) => d.kind === 'order.delayed')
    expect(delayed).toHaveLength(0) // aún no: faltan 60 s en total

    for (let i = 0; i < 60; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000)
      })
    }
    const after = s.drafts().filter((d) => d.kind === 'order.delayed')
    expect(after).toHaveLength(1)
    expect(after[0]).toMatchObject({ orderId: 'near', priority: 'high' })

    for (let i = 0; i < 60; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000)
      })
    }
    expect(s.drafts().filter((d) => d.kind === 'order.delayed')).toHaveLength(1) // una sola vez
    expect(s.orderService.listOrders).not.toHaveBeenCalled() // sin recargar
    expect(s.board().counts.delayed).toBe(2)
  })

  it('al desmontar no queda ningún intervalo vivo (RNF5)', async () => {
    vi.useFakeTimers()
    const s = setup([fresh('pending', { id: 'a' })])
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    s.unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('BoardProvider: pedido de foco para "Ver" (RF39)', () => {
  it('arranca sin pedido y cada focusOrder deja el id y un número que cambia, aunque sea el mismo id', async () => {
    const s = setup([fresh('pending', { id: 'a' })])
    await ready(s)
    expect(s.board().focusRequest).toBeNull()
    act(() => s.board().focusOrder('a'))
    const first = s.board().focusRequest
    expect(first).toMatchObject({ id: 'a' })
    act(() => s.board().focusOrder('a'))
    expect(s.board().focusRequest).toMatchObject({ id: 'a' })
    expect(s.board().focusRequest?.nonce).not.toBe(first?.nonce)
    act(() => s.board().focusOrder('b'))
    expect(s.board().focusRequest).toMatchObject({ id: 'b' })
  })
})

describe('BoardProvider con AlertsProvider: del evento a la alerta visible (spec §3.4)', () => {
  function setupWithAlerts(orders: Order[], station: Station) {
    const orderService = createFakeOrderService({ orders })
    orderService.listOrders.mockImplementation(async ({ statuses }) => orderService.orders.filter((o) => !statuses || statuses.includes(o.status)))
    const player = createFakeSoundPlayer()
    let board!: BoardApi
    let alerts!: AlertsApi
    function Probe() {
      board = useBoard()
      alerts = useAlerts()
      return null
    }
    render(
      <PanelServicesProvider services={{ orderService, authService: createFakeAuthService(), realtime: createFakeRealtimeStatus() }}>
        <I18nProvider>
          <LiveRegionProvider>
            <AlertsProvider station={station} soundPlayer={player}>
              <BoardProvider station={station}>
                <Probe />
              </BoardProvider>
            </AlertsProvider>
          </LiveRegionProvider>
        </I18nProvider>
      </PanelServicesProvider>,
    )
    return { orderService, player, board: () => board, alerts: () => alerts }
  }

  it('un pedido nuevo en vivo en Cocina es una alerta alta con sonido; el confirmado la retira (CL43)', async () => {
    const s = setupWithAlerts([], 'kitchen')
    await waitFor(() => expect(s.board().status).toBe('ready'))
    const order = fresh('pending', { id: 'n1', code: 'NUEVO' })
    act(() => s.orderService.emit(created(order)))
    expect(s.alerts().visible.map((a) => a.kind)).toEqual(['order.new'])
    expect(s.player.cues()).toEqual(['new'])
    act(() => s.orderService.emit(changed(advanced(order, 'accepted'), 'pending')))
    expect(s.alerts().visible).toEqual([])
  })

  it('una cancelación en preparación llega como alerta crítica y la carga inicial no alerta', async () => {
    const prep = fresh('preparing', { id: 'p1', code: 'PREP' })
    const s = setupWithAlerts([prep], 'kitchen')
    await waitFor(() => expect(s.board().status).toBe('ready'))
    expect(s.alerts().visible).toEqual([])
    act(() => s.orderService.emit(changed(advanced(prep, 'cancelled'), 'preparing')))
    expect(s.alerts().criticalPending).toBe(1)
    expect(s.alerts().current).toMatchObject({ kind: 'order.cancelled', orderId: 'p1' })
  })

  it('en Salón, un pedido que pasa a listo es una alerta alta con el cue "ready"', async () => {
    const prep = fresh('preparing', { id: 'p1', code: 'PREP' })
    const s = setupWithAlerts([prep], 'floor')
    await waitFor(() => expect(s.board().status).toBe('ready'))
    act(() => s.orderService.emit(changed(advanced(prep, 'ready'), 'preparing')))
    expect(s.alerts().visible.map((a) => a.kind)).toEqual(['order.ready'])
    expect(s.player.cues()).toEqual(['ready'])
  })
})
