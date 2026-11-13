import type { AlertDraft } from '../../src/domain/alertRules'
import {
  alertQueueReducer,
  initialAlertQueueState,
  selectVisible,
  type AlertQueueAction,
  type AlertQueueState,
} from '../../src/domain/alertQueue'

const draft = (over: Partial<AlertDraft> = {}): AlertDraft => ({
  key: 'k1',
  kind: 'order.ready',
  priority: 'high',
  vars: {},
  ...over,
})
const newOrder = (id: string): AlertDraft => ({ key: `order.new:${id}`, kind: 'order.new', priority: 'high', sound: 'new', orderId: id, vars: { code: id } })
const critical = (key: string): AlertDraft => ({ key, kind: 'order.cancelled', priority: 'critical', sound: 'cancelled', vars: {} })

const run = (actions: AlertQueueAction[], from: AlertQueueState = initialAlertQueueState) => actions.reduce(alertQueueReducer, from)
const push = (d: AlertDraft, now = 0): AlertQueueAction => ({ type: 'push', draft: d, now })

describe('push: sin duplicados', () => {
  it('la misma key no duplica y actualiza la hora', () => {
    const state = run([push(draft(), 0), push(draft(), 500)])
    expect(state.stack).toHaveLength(1)
    expect(state.stack[0].at).toBe(500)
  })

  it('claves distintas conviven; la misma key crítica tampoco duplica', () => {
    expect(run([push(draft({ key: 'a' })), push(draft({ key: 'b' }))]).stack).toHaveLength(2)
    expect(run([push(critical('c')), push(critical('c'), 10)]).critical).toHaveLength(1)
  })
})

describe('críticas y pila visible', () => {
  it('las críticas salen en orden de llegada con su posición "1 de 3"', () => {
    const state = run([push(critical('a')), push(critical('b')), push(critical('c'))])
    const view = selectVisible(state)
    expect(view.current?.key).toBe('a')
    expect(view.criticalPosition).toEqual({ index: 1, total: 3 })
    expect(selectVisible(alertQueueReducer(state, { type: 'ack', id: state.critical[0].id })).current?.key).toBe('b')
  })

  it('sin críticas no hay alerta actual y la posición es 0 de 0', () => {
    expect(selectVisible(initialAlertQueueState)).toMatchObject({ current: undefined, criticalPosition: { index: 0, total: 0 }, visible: [], hiddenCount: 0 })
  })

  it('la más nueva queda arriba y se ven MAX_VISIBLE_ALERTS (3) con hiddenCount del resto', () => {
    const state = run([1, 2, 3, 4, 5].map((n) => push(draft({ key: `k${n}` }), n)))
    const view = selectVisible(state)
    expect(view.visible.map((a) => a.key)).toEqual(['k5', 'k4', 'k3'])
    expect(view.hiddenCount).toBe(2)
  })

  it('con un máximo distinto respeta ese máximo', () => {
    const state = run([1, 2, 3].map((n) => push(draft({ key: `k${n}` }), n)))
    expect(selectVisible(state, 1).hiddenCount).toBe(2)
  })
})

describe('ráfaga de pedidos nuevos (RF37)', () => {
  it('3 order.new en menos de 3 s se agrupan en una order.newBurst con count', () => {
    const state = run([push(newOrder('a'), 0), push(newOrder('b'), 1000), push(newOrder('c'), 2000)])
    expect(state.stack.map((a) => a.kind)).toEqual(['order.newBurst'])
    expect(state.stack[0]).toMatchObject({ kind: 'order.newBurst', vars: { count: 3 } })
  })

  it('la ráfaga no vuelve a sonar', () => {
    const state = run([push(newOrder('a'), 0), push(newOrder('b'), 1000), push(newOrder('c'), 2000)])
    expect(state.stack[0].sound).toBeUndefined()
  })

  it('una cuarta dentro de la ventana suma al count', () => {
    const state = run([push(newOrder('a'), 0), push(newOrder('b'), 500), push(newOrder('c'), 1000), push(newOrder('d'), 2500)])
    expect(state.stack).toHaveLength(1)
    expect(state.stack[0].vars.count).toBe(4)
  })

  it('dos pedidos no se agrupan', () => {
    const state = run([push(newOrder('a'), 0), push(newOrder('b'), 1000)])
    expect(state.stack.map((a) => a.kind)).toEqual(['order.new', 'order.new'])
  })

  it('tres pedidos repartidos en 3 s o más no se agrupan', () => {
    const state = run([push(newOrder('a'), 0), push(newOrder('b'), 1500), push(newOrder('c'), 3000)])
    expect(state.stack.map((a) => a.kind)).toEqual(['order.new', 'order.new', 'order.new'])
  })

  it('un pedido fuera de la ventana de una ráfaga anterior queda solo', () => {
    const state = run([push(newOrder('a'), 0), push(newOrder('b'), 500), push(newOrder('c'), 1000), push(newOrder('d'), 20_000)])
    expect(state.stack.map((a) => a.kind)).toEqual(['order.newBurst', 'order.new'])
    expect(state.stack[0].vars.count).toBe(3)
  })

  it('otras alertas de la pila no se tocan al agrupar', () => {
    const state = run([push(draft({ key: 'x' }), 0), push(newOrder('a'), 0), push(newOrder('b'), 100), push(newOrder('c'), 200)])
    expect(state.stack.map((a) => a.kind).sort()).toEqual(['order.newBurst', 'order.ready'])
  })
})

describe('prune, stationChanged, ack, dismiss y clear', () => {
  it('prune quita las obsoletas de la pila y no toca las críticas', () => {
    const state = run([push(draft({ key: 'keep' })), push(draft({ key: 'drop' })), push(critical('c'))])
    const pruned = alertQueueReducer(state, { type: 'prune', isValid: (a) => a.key !== 'drop' })
    expect(pruned.stack.map((a) => a.key)).toEqual(['keep'])
    expect(pruned.critical).toHaveLength(1)
  })

  it('stationChanged conserva las críticas y quita de la pila las que no son de la estación', () => {
    const state = run([push(draft({ key: 'kitchenOnly' })), push(draft({ key: 'both' })), push(critical('c'))])
    const next = alertQueueReducer(state, { type: 'stationChanged', station: 'floor', keep: (a) => a.key === 'both' })
    expect(next.stack.map((a) => a.key)).toEqual(['both'])
    expect(next.critical.map((a) => a.key)).toEqual(['c'])
  })

  it('dismiss cierra una de la pila; ack confirma una crítica; ninguno borra la del otro grupo', () => {
    const state = run([push(draft({ key: 'a' })), push(critical('c'))])
    const dismissed = alertQueueReducer(state, { type: 'dismiss', id: state.stack[0].id })
    expect(dismissed.stack).toEqual([])
    expect(dismissed.critical).toHaveLength(1)
    const acked = alertQueueReducer(state, { type: 'ack', id: state.critical[0].id })
    expect(acked.critical).toEqual([])
    expect(acked.stack).toHaveLength(1)
  })

  it('dismiss o ack de un id inexistente no cambia nada', () => {
    const state = run([push(draft())])
    expect(alertQueueReducer(state, { type: 'dismiss', id: 999 })).toEqual(state)
    expect(alertQueueReducer(state, { type: 'ack', id: 999 })).toEqual(state)
  })

  it('clear vacía todo y mantiene ids únicos', () => {
    const cleared = alertQueueReducer(run([push(draft()), push(critical('c'))]), { type: 'clear' })
    expect(cleared).toMatchObject({ critical: [], stack: [], recentNew: [] })
    const again = alertQueueReducer(cleared, push(draft({ key: 'z' })))
    expect(again.stack[0].id).toBeGreaterThanOrEqual(cleared.nextId)
  })

  it('cada alerta recibe un id distinto', () => {
    const state = run([push(draft({ key: 'a' })), push(draft({ key: 'b' })), push(critical('c'))])
    const ids = [...state.stack, ...state.critical].map((a) => a.id)
    expect(new Set(ids).size).toBe(3)
  })
})
