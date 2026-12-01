// TableService falso escrito a mano, SIN transporte (RNF10): cada método es un `vi.fn` reconfigurable y `emit`
// simula un aviso en tiempo real. Guarda en `log` el orden de las operaciones (para probar "suscribe antes de cargar").
import { vi } from 'vitest'
import type { SubscriptionFilter, TableEvent, TableService, WaiterCall } from '../../src/services/contracts'

type Mocked<T extends (...args: never[]) => unknown> = ReturnType<typeof vi.fn<T>>

export interface FakeTableService extends TableService {
  callWaiter: Mocked<TableService['callWaiter']>
  listOpenCalls: Mocked<TableService['listOpenCalls']>
  resolveCall: Mocked<TableService['resolveCall']>
  subscribe: Mocked<TableService['subscribe']>
  /** Llamadas abiertas que devuelve `listOpenCalls`. */
  calls: WaiterCall[]
  /** Una entrada por llamada a subscribe, en orden. */
  subscriptions: { filter: SubscriptionFilter; active: boolean }[]
  /** Operaciones en orden: 'subscribe', 'listOpenCalls'. */
  log: string[]
  /** Entrega el evento a las suscripciones activas. */
  emit(event: TableEvent): void
}

export function createFakeTableService({ calls = [] }: { calls?: WaiterCall[] } = {}): FakeTableService {
  const listeners: { listener: (event: TableEvent) => void; subscription: { filter: SubscriptionFilter; active: boolean } }[] = []
  let n = 0

  const fake: FakeTableService = {
    calls,
    subscriptions: [],
    log: [],
    callWaiter: vi.fn<TableService['callWaiter']>(async (tableId) => ({ callId: `call-${++n}`, tableId, at: new Date().toISOString() })),
    listOpenCalls: vi.fn<TableService['listOpenCalls']>(async () => {
      fake.log.push('listOpenCalls')
      return [...fake.calls]
    }),
    resolveCall: vi.fn<TableService['resolveCall']>(async (callId) => {
      const call = fake.calls.find((c) => c.callId === callId)
      fake.calls = fake.calls.filter((c) => c.callId !== callId)
      return call ?? { callId, tableId: 0, at: new Date().toISOString() }
    }),
    subscribe: vi.fn<TableService['subscribe']>((listener, filter) => {
      fake.log.push('subscribe')
      const subscription = { filter, active: true }
      fake.subscriptions.push(subscription)
      listeners.push({ listener, subscription })
      return () => {
        subscription.active = false
      }
    }),
    emit(event) {
      for (const { listener, subscription } of listeners) {
        if (!subscription.active) continue
        if (subscription.filter.kind === 'tables' && !subscription.filter.tableIds.includes(event.tableId)) continue
        listener(event)
      }
    },
  }
  return fake
}
