import {
  alertForDelay,
  alertsForChange,
  alertsForResync,
  isStepBack,
  needsCancelAck,
  staticAlert,
  type BoardChange,
} from '../../src/domain/alertRules'
import type { OrderStatus } from '../../src/domain/types'
import { makeBoardOrder } from '../fixtures/boardOrders'

const order = (status: OrderStatus, id = 'o1') =>
  makeBoardOrder(status, {
    id,
    code: 'K7F2',
    tableId: 12,
    items: [
      { lineId: 'l1', dishId: 'd1', name: { es: 'Milanesa', en: 'Schnitzel' }, quantity: 2, unitPriceCents: 100, options: [] },
      { lineId: 'l2', dishId: 'd2', name: { es: 'Flan', en: 'Flan' }, quantity: 1, unitPriceCents: 100, options: [] },
    ],
  })
const created = (id = 'o1'): BoardChange => ({ type: 'created', order: order('pending', id) })
const moved = (previous: OrderStatus, next: OrderStatus): BoardChange => ({ type: 'status', order: order(next), previous })
const live = { origin: 'live' } as const

// Resumen de lo que produce una alerta: lo que la tabla de la spec §3.4 define por fila.
const shape = (changes: ReturnType<typeof alertsForChange>) => changes.map((a) => [a.kind, a.priority, a.sound])

describe('alertsForChange: tabla spec §3.4, fila por fila', () => {
  it('pedido nuevo: Cocina alta con sonido "new"; Salón sin alerta', () => {
    expect(shape(alertsForChange(created(), { station: 'kitchen', ...live }))).toEqual([['order.new', 'high', 'new']])
    expect(alertsForChange(created(), { station: 'floor', ...live })).toEqual([])
  })

  it('pedido nuevo: lleva mesa, código y cantidad de platos (RF33), clave por pedido y vigencia mientras siga pending', () => {
    const [draft] = alertsForChange(created('o9'), { station: 'kitchen', ...live })
    expect(draft.vars).toMatchObject({ code: 'K7F2', table: 12, count: 3 })
    expect(draft.key).toBe('order.new:o9')
    expect(draft.orderId).toBe('o9')
    expect(draft.validWhile).toEqual({ orderId: 'o9', status: 'pending' })
  })

  it('pasa a ready: Cocina informativa sin sonido; Salón alta con sonido "ready"', () => {
    expect(shape(alertsForChange(moved('preparing', 'ready'), { station: 'kitchen', ...live }))).toEqual([['order.ready', 'info', undefined]])
    expect(shape(alertsForChange(moved('preparing', 'ready'), { station: 'floor', ...live }))).toEqual([['order.ready', 'high', 'ready']])
  })

  it('cancelado estando pending: Cocina alta con "cancelled"; Salón informativa', () => {
    expect(shape(alertsForChange(moved('pending', 'cancelled'), { station: 'kitchen', ...live }))).toEqual([['order.cancelled', 'high', 'cancelled']])
    expect(shape(alertsForChange(moved('pending', 'cancelled'), { station: 'floor', ...live }))).toEqual([['order.cancelled', 'info', undefined]])
  })

  it.each(['accepted', 'preparing'] as const)('cancelado estando %s: Cocina crítica con "cancelled"; Salón informativa', (previous) => {
    expect(shape(alertsForChange(moved(previous, 'cancelled'), { station: 'kitchen', ...live }))).toEqual([['order.cancelled', 'critical', 'cancelled']])
    expect(shape(alertsForChange(moved(previous, 'cancelled'), { station: 'floor', ...live }))).toEqual([['order.cancelled', 'info', undefined]])
  })

  it('cancelado estando ready: Cocina alta; Salón crítica con "cancelled"', () => {
    expect(shape(alertsForChange(moved('ready', 'cancelled'), { station: 'kitchen', ...live }))).toEqual([['order.cancelled', 'high', 'cancelled']])
    expect(shape(alertsForChange(moved('ready', 'cancelled'), { station: 'floor', ...live }))).toEqual([['order.cancelled', 'critical', 'cancelled']])
  })

  it('la cancelación informa en qué estado estaba', () => {
    const [draft] = alertsForChange(moved('preparing', 'cancelled'), { station: 'kitchen', ...live })
    expect(draft.vars).toMatchObject({ code: 'K7F2', table: 12, previous: 'preparing' })
    expect(draft.key).toBe('order.cancelled:o1')
  })

  it('retroceso de estado desde otro dispositivo: informativa sin sonido en las dos estaciones', () => {
    for (const station of ['kitchen', 'floor'] as const) {
      expect(shape(alertsForChange(moved('preparing', 'accepted'), { station, ...live }))).toEqual([['order.steppedBack', 'info', undefined]])
    }
  })

  it('un avance normal que no está en la tabla no genera alerta', () => {
    for (const station of ['kitchen', 'floor'] as const) {
      expect(alertsForChange(moved('pending', 'accepted'), { station, ...live })).toEqual([])
      expect(alertsForChange(moved('ready', 'delivered'), { station, ...live })).toEqual([])
    }
  })

  it('las acciones propias (origin "self") no generan alertas', () => {
    for (const station of ['kitchen', 'floor'] as const) {
      for (const change of [created(), moved('preparing', 'ready'), moved('accepted', 'cancelled'), moved('ready', 'preparing')]) {
        expect(alertsForChange(change, { station, origin: 'self' })).toEqual([])
      }
    }
  })

  it('la carga y la resincronización no alertan pedido por pedido (RF53)', () => {
    expect(alertsForChange(created(), { station: 'kitchen', origin: 'resync' })).toEqual([])
  })
})

describe('staticAlert: filas de la tabla que no salen de un cambio de pedido', () => {
  it('llamada de mesa: Salón alta con sonido "call"; Cocina nada', () => {
    expect(staticAlert('table.call', 'floor', { table: 5 })).toMatchObject({ priority: 'high', sound: 'call' })
    expect(staticAlert('table.call', 'kitchen', { table: 5 })).toBeNull()
  })

  it('conflicto al guardar: informativa en las dos estaciones, sin sonido', () => {
    for (const station of ['kitchen', 'floor'] as const) {
      const draft = staticAlert('move.conflict', station, { code: 'K7F2' })!
      expect(draft.priority).toBe('info')
      expect(draft.sound).toBeUndefined()
    }
  })

  it('error al guardar: alta en las dos estaciones, sin sonido', () => {
    for (const station of ['kitchen', 'floor'] as const) {
      const draft = staticAlert('move.failed', station, { code: 'K7F2' })!
      expect(draft.priority).toBe('high')
      expect(draft.sound).toBeUndefined()
    }
  })

  it('reconexión con novedades: informativa (resumen) en las dos estaciones', () => {
    for (const station of ['kitchen', 'floor'] as const) expect(staticAlert('sync.summary', station, { count: 3 })).toMatchObject({ priority: 'info' })
  })
})

describe('alertsForResync (RF52)', () => {
  it('Cocina: un resumen con la cantidad de pedidos nuevos y las cancelaciones críticas una por una', () => {
    const changes = [created('a'), created('b'), created('c'), moved('accepted', 'cancelled'), moved('pending', 'cancelled')]
    const drafts = alertsForResync(changes, 'kitchen')
    expect(drafts.map((d) => d.kind)).toEqual(['sync.summary', 'order.cancelled'])
    expect(drafts[0]).toMatchObject({ priority: 'info', vars: { count: 3 } })
    expect(drafts[1].priority).toBe('critical')
  })

  it('Salón: la crítica es la cancelación de una comanda que estaba lista', () => {
    const drafts = alertsForResync([created('a'), moved('ready', 'cancelled'), moved('accepted', 'cancelled')], 'floor')
    expect(drafts.map((d) => [d.kind, d.priority])).toEqual([
      ['sync.summary', 'info'],
      ['order.cancelled', 'critical'],
    ])
  })

  it('sin cambios no hay nada que avisar', () => {
    expect(alertsForResync([], 'kitchen')).toEqual([])
  })
})

describe('alertForDelay (RF48)', () => {
  it('Cocina: alta con sonido "delayed", una sola vez por pedido', () => {
    const draft = alertForDelay(order('pending'), 'kitchen')
    expect(draft).toMatchObject({ kind: 'order.delayed', priority: 'high', sound: 'delayed', key: 'order.delayed:o1' })
    expect(draft.validWhile).toEqual({ orderId: 'o1', status: 'pending' })
  })

  it('Salón: informativa', () => {
    const draft = alertForDelay(order('pending', 'o2'), 'floor')
    expect(draft).toMatchObject({ priority: 'info', key: 'order.delayed:o2' })
    expect(draft.sound).toBeUndefined()
  })
})

describe('needsCancelAck (RF35)', () => {
  it('Cocina exige confirmación si estaba confirmada o en preparación', () => {
    expect(needsCancelAck('accepted', 'kitchen')).toBe(true)
    expect(needsCancelAck('preparing', 'kitchen')).toBe(true)
    expect(needsCancelAck('pending', 'kitchen')).toBe(false)
    expect(needsCancelAck('ready', 'kitchen')).toBe(false)
  })

  it('Salón exige confirmación solo si estaba lista', () => {
    expect(needsCancelAck('ready', 'floor')).toBe(true)
    expect(needsCancelAck('pending', 'floor')).toBe(false)
    expect(needsCancelAck('preparing', 'floor')).toBe(false)
  })
})

describe('isStepBack', () => {
  it('es verdadero solo al pasar a un estado anterior del flujo', () => {
    expect(isStepBack('preparing', 'accepted')).toBe(true)
    expect(isStepBack('ready', 'pending')).toBe(true)
    expect(isStepBack('pending', 'accepted')).toBe(false)
    expect(isStepBack('accepted', 'accepted')).toBe(false)
  })

  it('cancelar no es retroceder', () => {
    expect(isStepBack('ready', 'cancelled')).toBe(false)
    expect(isStepBack('cancelled', 'pending')).toBe(false)
  })
})
