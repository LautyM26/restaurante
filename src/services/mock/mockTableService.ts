// TableService simulado (Spec 002 [P12], plan §7.3): las llamadas de mesa viven en el almacenamiento compartido y
// se avisan por BroadcastChannel entre pestañas (la carta llama, el Salón lo ve). Una sola llamada abierta por mesa.
import { createId } from '../../lib/id'
import { ServiceError } from '../contracts'
import type { SubscriptionFilter, TableEvent, TableService, WaiterCall } from '../contracts'
import type { SafeStorage } from '../storage'
import { wait } from './latency'
import { MOCK_TABLE_COUNT } from './mockMenuService'
import type { ChannelFactory, ChannelLike } from './mockOrderService'

/** Llamadas abiertas (lista de `WaiterCall`). */
export const CALLS_KEY = 'restaurante.mock.calls'
/** Canal por el que las pestañas se avisan las llamadas de mesa. */
export const TABLES_CHANNEL_NAME = 'restaurante.tables'

const browserChannelFactory: ChannelFactory | undefined =
  typeof BroadcastChannel === 'undefined' ? undefined : (name) => new BroadcastChannel(name) as unknown as ChannelLike

export interface MockTableService extends TableService {
  /** Ayuda de demo: borra todas las llamadas. */
  reset(): void
}

export interface MockTableServiceDeps {
  storage: SafeStorage
  /** Por defecto, BroadcastChannel del navegador; `undefined` explícito = sin canal. */
  channelFactory?: ChannelFactory
  now?: () => number
  newId?: () => string
  latencyMs: number
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

/** Mensaje del canal que es un evento de mesa; cualquier otra cosa se ignora (compatibilidad hacia adelante). */
function isTableEvent(data: unknown): data is TableEvent {
  return (
    isRecord(data) &&
    (data.type === 'table.waiter_called' || data.type === 'table.call_resolved') &&
    typeof data.callId === 'string' &&
    typeof data.tableId === 'number'
  )
}

export function createMockTableService(deps: MockTableServiceDeps): MockTableService {
  const { storage, latencyMs } = deps
  const now = deps.now ?? Date.now
  const newId = deps.newId ?? createId
  const channelFactory = 'channelFactory' in deps ? deps.channelFactory : browserChannelFactory

  // Cada operación relee el almacenamiento: otra pestaña pudo escribir (la última gana).
  const read = (): WaiterCall[] => {
    try {
      const parsed: unknown = JSON.parse(storage.get(CALLS_KEY) ?? '[]')
      return Array.isArray(parsed) ? (parsed as WaiterCall[]) : []
    } catch {
      return []
    }
  }
  const write = (calls: WaiterCall[]) => storage.set(CALLS_KEY, JSON.stringify(calls))

  const subscribers = new Set<{ listener: (event: TableEvent) => void; filter: SubscriptionFilter }>()
  const deliver = (event: TableEvent) => {
    for (const { listener, filter } of [...subscribers]) {
      if (filter.kind === 'tables' && !filter.tableIds.includes(event.tableId)) continue
      try {
        listener(event)
      } catch (error) {
        console.error('Error en un suscriptor de llamadas', error)
      }
    }
  }

  // Un BroadcastChannel no entrega a sí mismo: el evento va primero a los suscriptores locales y se publica después.
  let channel: ChannelLike | undefined
  const getChannel = (): ChannelLike | undefined => {
    if (!channel && channelFactory) {
      channel = channelFactory(TABLES_CHANNEL_NAME)
      channel.onmessage = (message) => {
        if (isTableEvent(message.data)) deliver(message.data)
      }
    }
    return channel
  }
  const emit = (event: TableEvent) => {
    deliver(event)
    getChannel()?.postMessage(event)
  }

  return {
    async callWaiter(tableId) {
      await wait(latencyMs)
      if (!Number.isInteger(tableId) || tableId < 1 || tableId > MOCK_TABLE_COUNT) {
        throw new ServiceError('INVALID_TABLE', `La mesa ${tableId} no existe`)
      }
      const calls = read()
      const at = new Date(now()).toISOString()
      const existing = calls.find((c) => c.tableId === tableId)
      const call: WaiterCall = { callId: existing?.callId ?? newId(), tableId, at }
      write(existing ? calls.map((c) => (c === existing ? call : c)) : [...calls, call])
      emit({ type: 'table.waiter_called', ...call })
      return call
    },

    async listOpenCalls() {
      await wait(latencyMs)
      return read().sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    },

    async resolveCall(callId) {
      await wait(latencyMs)
      const calls = read()
      const call = calls.find((c) => c.callId === callId)
      if (!call) throw new ServiceError('NOT_FOUND', `No existe la llamada ${callId}`)
      write(calls.filter((c) => c !== call))
      emit({ type: 'table.call_resolved', callId, tableId: call.tableId, at: new Date(now()).toISOString() })
      return call
    },

    subscribe(listener, filter) {
      const subscriber = { listener, filter }
      subscribers.add(subscriber)
      getChannel()
      return () => {
        subscribers.delete(subscriber)
      }
    },

    reset() {
      storage.remove(CALLS_KEY)
    },
  }
}
