import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Station } from '../../../src/domain/board'
import { CallsProvider, useCalls } from '../../../src/panel/calls/CallsContext'
import { CallsStrip } from '../../../src/panel/calls/CallsStrip'
import { AlertStack } from '../../../src/panel/alerts/AlertStack'
import { AlertsProvider } from '../../../src/panel/alerts/AlertsContext'
import { PanelServicesProvider } from '../../../src/services/PanelServicesContext'
import type { WaiterCall } from '../../../src/services/contracts'
import { createFakeAuthService } from '../../fixtures/fakeAuthService'
import { createFakeOrderService } from '../../fixtures/fakeOrderService'
import { createFakeRealtimeStatus } from '../../fixtures/fakeRealtimeStatus'
import { createFakeSoundPlayer } from '../../fixtures/fakeSoundPlayer'
import { createFakeTableService } from '../../fixtures/fakeTableService'
import type { FakeTableService } from '../../fixtures/fakeTableService'
import { stubViewport } from '../../panelUtils'
import { expectNoA11yViolations, renderWithProviders } from '../../utils'

afterEach(() => vi.restoreAllMocks())

const minutesAgo = (min: number) => new Date(Date.now() - min * 60_000).toISOString()
const call = (callId: string, tableId: number, min = 0): WaiterCall => ({ callId, tableId, at: minutesAgo(min) })

function Count() {
  return <p data-testid="count">{useCalls().count}</p>
}

function setup({ station = 'floor', calls = [], withService = true }: { station?: Station; calls?: WaiterCall[]; withService?: boolean } = {}) {
  stubViewport(true)
  const tables: FakeTableService = createFakeTableService({ calls })
  const soundPlayer = createFakeSoundPlayer()
  const services = {
    orderService: createFakeOrderService(),
    authService: createFakeAuthService(),
    realtime: createFakeRealtimeStatus(),
    ...(withService ? { tableService: tables } : {}),
  }
  const view = renderWithProviders(
    <PanelServicesProvider services={services}>
      <AlertsProvider station={station} soundPlayer={soundPlayer}>
        <CallsProvider station={station}>
          <CallsStrip />
          <Count />
          <AlertStack onView={() => {}} />
        </CallsProvider>
      </AlertsProvider>
    </PanelServicesProvider>,
    { i18n: true, liveRegion: true },
  )
  return { ...view, tables, soundPlayer }
}

const calledEvent = (c: WaiterCall) => ({ type: 'table.waiter_called' as const, ...c })
const emit = (tables: FakeTableService, event: Parameters<FakeTableService['emit']>[0]) => act(() => tables.emit(event))

describe('CallsStrip: franja de llamadas del Salón (RF55-RF57; plan §5.9)', () => {
  it('se suscribe antes de cargar las llamadas abiertas, para no perder ninguna', async () => {
    const { tables } = setup({ calls: [call('c1', 3, 2)] })
    await screen.findByText('Mesa 3')
    expect(tables.log.slice(0, 2)).toEqual(['subscribe', 'listOpenCalls'])
    expect(tables.subscriptions[0].filter).toEqual({ kind: 'staff' })
  })

  it('muestra cada llamada abierta con la mesa y el tiempo transcurrido, sin hacer sonar las ya existentes', async () => {
    const { soundPlayer } = setup({ calls: [call('c1', 3, 2), call('c2', 8, 0)] })
    const list = await screen.findByRole('list', { name: 'Llamadas' })
    const items = within(list).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    // La más reciente primero.
    expect(items[0]).toHaveTextContent('Mesa 8')
    expect(items[1]).toHaveTextContent('Mesa 3')
    expect(items[1]).toHaveTextContent('hace 2 min')
    expect(soundPlayer.cues()).toEqual([])
    expect(screen.getByTestId('count')).toHaveTextContent('2')
  })

  it('una llamada nueva aparece en la franja y emite una alerta alta con el sonido de llamada (RF55)', async () => {
    const { tables, soundPlayer } = setup()
    await waitFor(() => expect(tables.listOpenCalls).toHaveBeenCalled())
    expect(screen.queryByRole('list', { name: 'Llamadas' })).not.toBeInTheDocument()

    await emit(tables, calledEvent(call('c1', 12)))

    expect(await screen.findByRole('list', { name: 'Llamadas' })).toHaveTextContent('Mesa 12')
    expect(soundPlayer.cues()).toEqual(['call'])
    // Lo anuncia la región viva y lo muestra la pila de avisos.
    expect(screen.getAllByText('Mesa 12 llama al mozo').length).toBeGreaterThan(0)
  })

  it('otra llamada de la misma mesa mantiene una sola ficha con la hora actualizada, y no suena dos veces seguidas (RF57)', async () => {
    const { tables, soundPlayer } = setup({ calls: [call('c1', 12, 5)] })
    await screen.findByText('hace 5 min')

    await emit(tables, calledEvent(call('c1', 12, 0)))
    await emit(tables, calledEvent(call('c1', 12, 0)))

    expect(within(screen.getByRole('list', { name: 'Llamadas' })).getAllByRole('listitem')).toHaveLength(1)
    expect(screen.getByText('hace 0 min')).toBeInTheDocument()
    expect(soundPlayer.cues()).toEqual(['call'])
  })

  it('"Atendida" resuelve la llamada y la quita', async () => {
    const { tables } = setup({ calls: [call('c1', 3), call('c2', 8)] })
    const item = (await screen.findByText('Mesa 3')).closest('li')!
    await userEvent.click(within(item).getByRole('button', { name: 'Atendida, mesa 3' }))

    expect(tables.resolveCall).toHaveBeenCalledExactlyOnceWith('c1')
    await waitFor(() => expect(screen.queryByText('Mesa 3')).not.toBeInTheDocument())
    expect(screen.getByText('Mesa 8')).toBeInTheDocument()
  })

  it('una llamada atendida desde otro dispositivo desaparece (CL37)', async () => {
    const { tables } = setup({ calls: [call('c1', 3)] })
    await screen.findByText('Mesa 3')
    await emit(tables, { type: 'table.call_resolved', callId: 'c1', tableId: 3, at: new Date().toISOString() })
    expect(screen.queryByText('Mesa 3')).not.toBeInTheDocument()
    expect(screen.getByTestId('count')).toHaveTextContent('0')
  })

  it('si "Atendida" falla, la llamada queda y se avisa para reintentar', async () => {
    const { tables } = setup({ calls: [call('c1', 3)] })
    tables.resolveCall.mockRejectedValueOnce(new Error('sin red'))
    await userEvent.click(await screen.findByRole('button', { name: 'Atendida, mesa 3' }))
    expect(await screen.findByText('No se pudo marcar la llamada. Probá de nuevo.')).toBeInTheDocument()
    expect(screen.getByText('Mesa 3')).toBeInTheDocument()
  })

  it('el tiempo avanza solo, sin recargar', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    setup({ calls: [call('c1', 3, 0)] })
    await act(async () => void (await vi.advanceTimersByTimeAsync(0)))
    expect(screen.getByText('hace 0 min')).toBeInTheDocument()
    await act(async () => void (await vi.advanceTimersByTimeAsync(61_000)))
    expect(screen.getByText('hace 1 min')).toBeInTheDocument()
    vi.useRealTimers()
  })

  it('solo en Salón: en Cocina no se suscribe ni dibuja nada', async () => {
    const { tables, container } = setup({ station: 'kitchen', calls: [call('c1', 3)] })
    await act(async () => {})
    expect(tables.subscribe).not.toHaveBeenCalled()
    expect(screen.queryByText('Mesa 3')).not.toBeInTheDocument()
    expect(screen.getByTestId('count')).toHaveTextContent('0')
    expect(container.querySelector('[data-calls-strip]')).toBeNull()
  })

  it('sin servicio de llamadas no falla ni dibuja nada', async () => {
    setup({ withService: false })
    await act(async () => {})
    expect(screen.queryByRole('list', { name: 'Llamadas' })).not.toBeInTheDocument()
    expect(screen.getByTestId('count')).toHaveTextContent('0')
  })

  it('al desmontar corta la suscripción', async () => {
    const { tables, unmount } = setup()
    await waitFor(() => expect(tables.subscriptions).toHaveLength(1))
    unmount()
    expect(tables.subscriptions[0].active).toBe(false)
  })

  it('no tiene violaciones de accesibilidad', async () => {
    const { container, tables } = setup({ calls: [call('c1', 3, 1)] })
    await screen.findByText('Mesa 3')
    await emit(tables, calledEvent(call('c2', 9)))
    await expectNoA11yViolations(container)
  })
})
