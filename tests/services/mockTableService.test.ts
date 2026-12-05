import { describe, expect, it } from 'vitest'
import { ServiceError } from '../../src/services/contracts'
import type { TableEvent } from '../../src/services/contracts'
import { CALLS_KEY, createMockTableService } from '../../src/services/mock/mockTableService'
import type { MockTableServiceDeps } from '../../src/services/mock/mockTableService'
import { createSafeStorage } from '../../src/services/storage'
import { createFakeChannelHub } from '../fixtures/fakeChannel'
import { createMemoryStorage, createThrowingStorage } from '../fixtures/storage'

const T0 = Date.parse('2026-10-11T12:00:00.000Z')
const iso = (ms: number) => new Date(ms).toISOString()

function setup(over: Partial<MockTableServiceDeps> = {}, backing: Storage = createMemoryStorage()) {
  const hub = createFakeChannelHub()
  const clock = { ms: T0 }
  let n = 0
  const deps = (extra: Partial<MockTableServiceDeps> = {}): MockTableServiceDeps => ({
    storage: createSafeStorage(() => backing),
    channelFactory: hub.factory,
    now: () => clock.ms,
    newId: () => `call-${++n}`,
    latencyMs: 0,
    ...extra,
  })
  const service = createMockTableService(deps(over))
  return { service, backing, clock, another: (extra?: Partial<MockTableServiceDeps>) => createMockTableService(deps(extra)) }
}

describe('mockTableService.callWaiter', () => {
  it('crea una llamada abierta con id, mesa y hora', async () => {
    const { service } = setup()
    const call = await service.callWaiter(12)
    expect(call).toEqual({ callId: 'call-1', tableId: 12, at: iso(T0) })
    expect(await service.listOpenCalls()).toEqual([call])
  })

  it('una segunda llamada de la misma mesa devuelve la misma con la hora actualizada (RF57)', async () => {
    const { service, clock } = setup()
    const first = await service.callWaiter(12)
    clock.ms = T0 + 90_000
    const second = await service.callWaiter(12)
    expect(second.callId).toBe(first.callId)
    expect(second.at).toBe(iso(T0 + 90_000))
    expect(await service.listOpenCalls()).toEqual([second])
  })

  it('mesas distintas son llamadas distintas', async () => {
    const { service } = setup()
    const a = await service.callWaiter(3)
    const b = await service.callWaiter(4)
    expect(a.callId).not.toBe(b.callId)
    expect(await service.listOpenCalls()).toHaveLength(2)
  })

  it.each([0, 21, 1.5, Number.NaN])('la mesa %s no existe: INVALID_TABLE', async (tableId) => {
    const { service } = setup()
    await expect(service.callWaiter(tableId)).rejects.toMatchObject({ name: 'ServiceError', code: 'INVALID_TABLE' })
    await expect(service.callWaiter(tableId)).rejects.toBeInstanceOf(ServiceError)
    expect(await service.listOpenCalls()).toEqual([])
  })
})

describe('mockTableService.listOpenCalls y resolveCall', () => {
  it('lista las abiertas, la más reciente primero', async () => {
    const { service, clock } = setup()
    await service.callWaiter(3)
    clock.ms = T0 + 1000
    await service.callWaiter(4)
    expect((await service.listOpenCalls()).map((c) => c.tableId)).toEqual([4, 3])
  })

  it('resolveCall la quita y emite table.call_resolved', async () => {
    const { service } = setup()
    const events: TableEvent[] = []
    service.subscribe((e) => events.push(e), { kind: 'staff' })
    const call = await service.callWaiter(12)
    const resolved = await service.resolveCall(call.callId)
    expect(resolved.callId).toBe(call.callId)
    expect(await service.listOpenCalls()).toEqual([])
    expect(events.map((e) => e.type)).toEqual(['table.waiter_called', 'table.call_resolved'])
    expect(events[1]).toMatchObject({ callId: call.callId, tableId: 12 })
  })

  it('resolver una llamada que no existe es NOT_FOUND', async () => {
    const { service } = setup()
    await expect(service.resolveCall('nada')).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('después de atendida, una nueva llamada de la mesa abre otra', async () => {
    const { service } = setup()
    const first = await service.callWaiter(12)
    await service.resolveCall(first.callId)
    const second = await service.callWaiter(12)
    expect(second.callId).not.toBe(first.callId)
  })
})

describe('mockTableService.subscribe', () => {
  it('el filtro por mesas solo recibe las suyas', async () => {
    const { service } = setup()
    const events: TableEvent[] = []
    service.subscribe((e) => events.push(e), { kind: 'tables', tableIds: [5] })
    await service.callWaiter(4)
    await service.callWaiter(5)
    expect(events.map((e) => e.tableId)).toEqual([5])
  })

  it('dejar de suscribirse corta la entrega', async () => {
    const { service } = setup()
    const events: TableEvent[] = []
    const stop = service.subscribe((e) => events.push(e), { kind: 'staff' })
    stop()
    await service.callWaiter(4)
    expect(events).toEqual([])
  })

  it('dos instancias con el mismo canal se ven entre sí (llamar y atender)', async () => {
    const { service, another } = setup()
    const other = another()
    const seen: TableEvent[] = []
    other.subscribe((e) => seen.push(e), { kind: 'staff' })
    const call = await service.callWaiter(12)
    await service.resolveCall(call.callId)
    expect(seen.map((e) => e.type)).toEqual(['table.waiter_called', 'table.call_resolved'])
    expect(await other.listOpenCalls()).toEqual([])
  })

  it('ignora mensajes desconocidos del canal', async () => {
    const hub = createFakeChannelHub()
    const service = createMockTableService({
      storage: createSafeStorage(() => createMemoryStorage()),
      channelFactory: hub.factory,
      latencyMs: 0,
    })
    const events: TableEvent[] = []
    service.subscribe((e) => events.push(e), { kind: 'staff' })
    hub.factory('restaurante.tables').postMessage({ type: 'algo.nuevo', tableId: 1 })
    expect(events).toEqual([])
  })
})

describe('mockTableService: almacenamiento', () => {
  it('persiste en CALLS_KEY y otra instancia lo relee', async () => {
    const { service, backing, another } = setup()
    await service.callWaiter(12)
    expect(JSON.parse(backing.getItem(CALLS_KEY) ?? '[]')).toHaveLength(1)
    expect(await another().listOpenCalls()).toHaveLength(1)
  })

  it('con el almacenamiento bloqueado funciona en memoria (RNF8)', async () => {
    const { service } = setup({}, createThrowingStorage())
    await service.callWaiter(12)
    expect(await service.listOpenCalls()).toHaveLength(1)
  })
})
