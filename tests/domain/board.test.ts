import {
  ACTIVE_STATUSES,
  STATION_COLUMNS,
  boardCounts,
  columnFor,
  elapsedMinutes,
  enteredStatusAt,
  groupBoard,
  primaryAction,
  titleCount,
} from '../../src/domain/board'
import type { OrderStatus } from '../../src/domain/types'
import { makeBoardOrder } from '../fixtures/boardOrders'

const T0 = Date.parse('2026-10-11T12:00:00.000Z')
const iso = (minutes: number) => new Date(T0 + minutes * 60_000).toISOString()

describe('columnFor: columna de cada estado según la estación (spec §3.2)', () => {
  it('Cocina tiene una columna por estado activo y los finales no tienen', () => {
    expect(columnFor('pending', 'kitchen')).toBe('new')
    expect(columnFor('accepted', 'kitchen')).toBe('accepted')
    expect(columnFor('preparing', 'kitchen')).toBe('preparing')
    expect(columnFor('ready', 'kitchen')).toBe('ready')
    expect(columnFor('delivered', 'kitchen')).toBeNull()
    expect(columnFor('cancelled', 'kitchen')).toBeNull()
  })

  it('Salón agrupa pending, accepted y preparing en "En cocina"', () => {
    for (const status of ['pending', 'accepted', 'preparing'] as const) expect(columnFor(status, 'floor')).toBe('inKitchen')
    expect(columnFor('ready', 'floor')).toBe('ready')
    expect(columnFor('delivered', 'floor')).toBeNull()
    expect(columnFor('cancelled', 'floor')).toBeNull()
  })

  it('las definiciones de columna cubren exactamente los estados activos', () => {
    expect(ACTIVE_STATUSES).toEqual(['pending', 'accepted', 'preparing', 'ready'])
    expect(STATION_COLUMNS.kitchen.map((c) => c.id)).toEqual(['new', 'accepted', 'preparing', 'ready'])
    expect(STATION_COLUMNS.floor.map((c) => [c.id, c.compact])).toEqual([
      ['ready', false],
      ['inKitchen', true],
    ])
  })
})

describe('enteredStatusAt', () => {
  it('usa la última entrada del historial con el estado actual', () => {
    const order = makeBoardOrder('ready', {
      statusHistory: [
        { status: 'pending', at: iso(0) },
        { status: 'ready', at: iso(3) },
        { status: 'preparing', at: iso(4) },
        { status: 'ready', at: iso(9) },
      ],
    })
    expect(enteredStatusAt(order)).toBe(iso(9))
  })

  it('recurre a updatedAt si el historial no tiene el estado actual', () => {
    const order = makeBoardOrder('preparing', { statusHistory: [{ status: 'pending', at: iso(0) }], updatedAt: iso(7) })
    expect(enteredStatusAt(order)).toBe(iso(7))
  })
})

describe('groupBoard', () => {
  it('ordena por createdAt ascendente y devuelve todas las columnas aunque estén vacías', () => {
    const late = { order: makeBoardOrder('pending', { id: 'late', createdAt: iso(5) }) }
    const early = { order: makeBoardOrder('pending', { id: 'early', createdAt: iso(1) }) }
    const board = groupBoard([late, early], 'kitchen')
    expect(board.new.map((e) => e.order.id)).toEqual(['early', 'late'])
    expect(board.preparing).toEqual([])
    expect(Object.keys(board).sort()).toEqual(['accepted', 'inKitchen', 'new', 'preparing', 'ready'])
  })

  it('en "Listas" ordena por la hora en que entraron a ese estado, no por la de creación', () => {
    const a = { order: makeBoardOrder('ready', { id: 'a', createdAt: iso(0), enteredAt: iso(20) }) }
    const b = { order: makeBoardOrder('ready', { id: 'b', createdAt: iso(5), enteredAt: iso(10) }) }
    expect(groupBoard([a, b], 'kitchen').ready.map((e) => e.order.id)).toEqual(['b', 'a'])
  })

  it('en Salón mezcla pending, accepted y preparing por createdAt y descarta los finales', () => {
    const entries = [
      { order: makeBoardOrder('preparing', { id: 'p', createdAt: iso(3) }) },
      { order: makeBoardOrder('pending', { id: 'n', createdAt: iso(1) }) },
      { order: makeBoardOrder('delivered', { id: 'd' }) },
    ]
    const board = groupBoard(entries, 'floor')
    expect(board.inKitchen.map((e) => e.order.id)).toEqual(['n', 'p'])
    expect(Object.values(board).flat().some((e) => e.order.id === 'd')).toBe(false)
  })

  it('statusOf permite agrupar por un estado distinto del guardado en el pedido', () => {
    // Una cancelación crítica sin confirmar sigue en la columna donde estaba (RF35).
    const entry = { order: makeBoardOrder('cancelled', { id: 'x' }), shownAs: 'ready' as OrderStatus }
    const board = groupBoard([entry], 'kitchen', (e) => e.shownAs)
    expect(board.ready).toHaveLength(1)
    expect(groupBoard([entry], 'kitchen').ready).toHaveLength(0)
  })
})

describe('primaryAction (P7)', () => {
  it('Cocina: confirmar, empezar, listo y entregar como secundaria', () => {
    expect(primaryAction('pending', 'kitchen')).toEqual({ to: 'accepted', label: 'confirm', emphasis: 'primary' })
    expect(primaryAction('accepted', 'kitchen')).toEqual({ to: 'preparing', label: 'start', emphasis: 'primary' })
    expect(primaryAction('preparing', 'kitchen')).toEqual({ to: 'ready', label: 'ready', emphasis: 'primary' })
    expect(primaryAction('ready', 'kitchen')).toEqual({ to: 'delivered', label: 'deliver', emphasis: 'secondary' })
  })

  it('Salón: solo entregar cuando está lista', () => {
    expect(primaryAction('ready', 'floor')).toEqual({ to: 'delivered', label: 'deliver', emphasis: 'primary' })
    for (const status of ['pending', 'accepted', 'preparing'] as const) expect(primaryAction(status, 'floor')).toBeNull()
  })

  it('los estados finales no tienen acción', () => {
    for (const station of ['kitchen', 'floor'] as const) {
      expect(primaryAction('delivered', station)).toBeNull()
      expect(primaryAction('cancelled', station)).toBeNull()
    }
  })
})

describe('elapsedMinutes', () => {
  it('redondea hacia abajo los minutos transcurridos', () => {
    expect(elapsedMinutes(iso(0), T0 + 4 * 60_000 + 59_000)).toBe(4)
    expect(elapsedMinutes(iso(0), T0 + 125 * 60_000)).toBe(125)
  })

  it('nunca es negativo si el reloj del servidor va adelantado (CL29)', () => {
    expect(elapsedMinutes(iso(3), T0)).toBe(0)
  })
})

describe('boardCounts y titleCount', () => {
  const orders = [
    makeBoardOrder('pending', { id: '1', createdAt: iso(-15) }), // demorado
    makeBoardOrder('pending', { id: '2', createdAt: iso(-2) }),
    makeBoardOrder('accepted', { id: '3', createdAt: iso(-20) }), // solo pending se demora
    makeBoardOrder('preparing', { id: '4' }),
    makeBoardOrder('ready', { id: '5' }),
    makeBoardOrder('ready', { id: '6' }),
    makeBoardOrder('delivered', { id: '7' }),
    makeBoardOrder('cancelled', { id: '8' }),
  ]

  it('Cocina cuenta nuevas, en curso, listas y demoradas', () => {
    expect(boardCounts(orders, 'kitchen', T0)).toEqual({ new: 2, inProgress: 2, ready: 2, inKitchen: 0, delayed: 1 })
  })

  it('Salón cuenta en cocina y listas', () => {
    expect(boardCounts(orders, 'floor', T0)).toEqual({ new: 0, inProgress: 0, ready: 2, inKitchen: 4, delayed: 1 })
  })

  it('sin pedidos, todo en cero', () => {
    expect(boardCounts([], 'kitchen', T0)).toEqual({ new: 0, inProgress: 0, ready: 0, inKitchen: 0, delayed: 0 })
  })

  it('titleCount: Cocina cuenta pending y Salón cuenta ready (RF41)', () => {
    expect(titleCount(orders, 'kitchen')).toBe(2)
    expect(titleCount(orders, 'floor')).toBe(2)
    expect(titleCount(orders.slice(0, 4), 'floor')).toBe(0)
  })
})
