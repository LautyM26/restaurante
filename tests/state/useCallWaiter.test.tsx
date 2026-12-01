import { act, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CALL_COOLDOWN_MS } from '../../src/config'
import { ServiceError } from '../../src/services/contracts'
import { useTable } from '../../src/state/TableContext'
import type { Table } from '../../src/state/TableContext'
import { callCooldownKey, useCallWaiter } from '../../src/state/useCallWaiter'
import type { CallWaiter } from '../../src/state/useCallWaiter'
import { createFakeTableService } from '../fixtures/fakeTableService'
import type { FakeTableService } from '../fixtures/fakeTableService'
import { createTestServices } from '../fixtures/services'
import { renderWithProviders } from '../utils'

let api!: CallWaiter
let table!: Table

function Probe() {
  table = useTable()
  api = useCallWaiter()
  return null
}

async function setup({
  url = '/?mesa=12',
  withService = true,
  getTable,
}: { url?: string; withService?: boolean; getTable?: () => Promise<null> } = {}) {
  const tables: FakeTableService = createFakeTableService()
  const services = createTestServices(getTable ?? (async (id) => ({ id })), undefined, withService ? tables : undefined)
  const view = renderWithProviders(<Probe />, { url, services, i18n: true, table: true })
  // Con timers falsos `waitFor` no avanza: se vacían las promesas a mano.
  if (url.includes('mesa=12')) {
    if (vi.isFakeTimers()) await act(async () => void (await vi.advanceTimersByTimeAsync(0)))
    else await waitFor(() => expect(table.status).toBe('valid'))
  }
  return { tables, ...view }
}

const call = () => act(async () => api.call())
const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))

describe('useCallWaiter: llamar al mozo (RF54, RF58; plan §5.9)', () => {
  beforeEach(() => {
    window.sessionStorage.clear()
    window.localStorage.clear()
  })
  afterEach(() => vi.useRealTimers())

  it('con mesa válida llama al servicio con esa mesa y queda en "sent"', async () => {
    const { tables } = await setup()
    expect(api.available).toBe(true)
    expect(api.status).toBe('idle')
    await call()
    expect(tables.callWaiter).toHaveBeenCalledExactlyOnceWith(12)
    expect(api.status).toBe('sent')
  })

  it('mientras dura el enfriamiento no vuelve a llamar; al pasar 60 s se puede otra vez', async () => {
    vi.useFakeTimers()
    const { tables } = await setup()
    await call()
    await call()
    expect(tables.callWaiter).toHaveBeenCalledTimes(1)

    await advance(CALL_COOLDOWN_MS - 1000)
    expect(api.status).toBe('sent')
    await advance(1000)
    expect(api.status).toBe('idle')
    await call()
    expect(tables.callWaiter).toHaveBeenCalledTimes(2)
  })

  it('el enfriamiento se guarda por mesa y sobrevive a recargar la página', async () => {
    vi.useFakeTimers()
    const first = await setup()
    await call()
    expect(window.sessionStorage.getItem(callCooldownKey(12))).not.toBeNull()
    first.unmount()

    // "Recarga": otro montaje lee el enfriamiento guardado.
    const second = await setup()
    expect(api.status).toBe('sent')
    await call()
    expect(second.tables.callWaiter).not.toHaveBeenCalled()

    await advance(CALL_COOLDOWN_MS)
    expect(api.status).toBe('idle')
  })

  it('el enfriamiento de otra mesa no afecta a esta, y uno vencido se ignora', async () => {
    window.sessionStorage.setItem(callCooldownKey(5), String(Date.now() + CALL_COOLDOWN_MS))
    window.sessionStorage.setItem(callCooldownKey(12), String(Date.now() - 1))
    await setup()
    expect(api.status).toBe('idle')
  })

  it('un error permite reintentar sin enfriamiento (RF58)', async () => {
    const { tables } = await setup()
    tables.callWaiter.mockRejectedValueOnce(new ServiceError('NETWORK', 'sin red'))
    await call()
    expect(api.status).toBe('error')
    expect(window.sessionStorage.getItem(callCooldownKey(12))).toBeNull()

    await call()
    expect(tables.callWaiter).toHaveBeenCalledTimes(2)
    expect(api.status).toBe('sent')
  })

  it('un doble toque mientras envía hace una sola llamada', async () => {
    const { tables } = await setup()
    let finish!: () => void
    tables.callWaiter.mockImplementationOnce(
      () => new Promise((resolve) => (finish = () => resolve({ callId: 'c', tableId: 12, at: new Date().toISOString() }))),
    )
    let first!: Promise<void>
    act(() => void (first = api.call()))
    expect(api.status).toBe('sending')
    await call()
    expect(tables.callWaiter).toHaveBeenCalledTimes(1)
    await act(async () => {
      finish()
      await first
    })
    expect(api.status).toBe('sent')
  })

  it('sin mesa válida no está disponible y no llama', async () => {
    const { tables } = await setup({ url: '/' })
    expect(api.available).toBe(false)
    await call()
    expect(tables.callWaiter).not.toHaveBeenCalled()
  })

  it('con mesa inexistente (QR inválido) tampoco', async () => {
    const { tables } = await setup({ url: '/?mesa=99', getTable: async () => null })
    await waitFor(() => expect(table.status).toBe('invalid'))
    expect(api.available).toBe(false)
    await call()
    expect(tables.callWaiter).not.toHaveBeenCalled()
  })

  it('sin tableService en los servicios no está disponible', async () => {
    await setup({ withService: false })
    expect(api.available).toBe(false)
  })
})
