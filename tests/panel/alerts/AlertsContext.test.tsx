import { act, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CRITICAL_REPEAT_MAX, CRITICAL_REPEAT_MS } from '../../../src/config'
import { alertsForChange } from '../../../src/domain/alertRules'
import type { AlertDraft } from '../../../src/domain/alertRules'
import type { Station } from '../../../src/domain/board'
import { AlertsProvider, useAlerts } from '../../../src/panel/alerts/AlertsContext'
import type { AlertsApi } from '../../../src/panel/alerts/AlertsContext'
import { SoundProvider } from '../../../src/panel/sound/SoundContext'
import { MUTED_STORAGE_KEY } from '../../../src/panel/sound/SoundContext'
import { makeBoardOrder } from '../../fixtures/boardOrders'
import { createFakeSoundPlayer } from '../../fixtures/fakeSoundPlayer'
import type { FakeSoundPlayer } from '../../fixtures/fakeSoundPlayer'
import { renderWithProviders } from '../../utils'

afterEach(() => {
  vi.useRealTimers()
  localStorage.clear()
})

const newDraft = (n: number, over: Partial<AlertDraft> = {}): AlertDraft => ({
  key: `order.new:o${n}`,
  kind: 'order.new',
  priority: 'high',
  sound: 'new',
  orderId: `o${n}`,
  vars: { code: `COD${n}`, table: '12', count: 2 },
  ...over,
})

const cancelledDraft = (id = 'k1', previous: 'preparing' | 'accepted' = 'preparing', station: Station = 'kitchen') =>
  alertsForChange({ type: 'status', order: makeBoardOrder('cancelled', { id, code: id.toUpperCase(), tableId: 12 }), previous }, { station, origin: 'live' })[0]

interface Harness {
  api: () => AlertsApi
  player: FakeSoundPlayer
  setStation: (station: Station) => void
}

function setup(station: Station = 'kitchen'): Harness {
  const player = createFakeSoundPlayer()
  let current!: AlertsApi
  let setStation!: (station: Station) => void
  function Probe() {
    current = useAlerts()
    return (
      <ul aria-label="probe">
        {current.visible.map((item) => (
          <li key={item.id}>{`${item.kind}:${item.vars.count ?? ''}`}</li>
        ))}
      </ul>
    )
  }
  function Root() {
    const [s, set] = useState<Station>(station)
    setStation = set
    return (
      <AlertsProvider station={s} soundPlayer={player}>
        <Probe />
      </AlertsProvider>
    )
  }
  renderWithProviders(<Root />, { i18n: true, liveRegion: true })
  return { api: () => current, player, setStation: (s) => act(() => setStation(s)) }
}

const kinds = () => screen.queryAllByRole('listitem').map((li) => li.textContent)

describe('AlertsProvider', () => {
  it('una alerta alta reproduce su sonido y se anuncia por la región viva con el texto completo', async () => {
    const h = setup()
    act(() => h.api().push([newDraft(1)]))
    expect(h.player.cues()).toEqual(['new'])
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Pedido nuevo COD1. Mesa 12 · 2 platos'))
    expect(kinds()).toEqual(['order.new:2'])
  })

  it('otra alta distinta: su texto se anuncia con sus propios datos (triangulación)', async () => {
    const h = setup()
    act(() => h.api().push([{ ...newDraft(2), kind: 'order.ready', key: 'order.ready:x', sound: 'ready', vars: { code: 'ZZ9', table: '4' } }]))
    expect(h.player.cues()).toEqual(['ready'])
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Pedido ZZ9 listo. Mesa 4'))
  })

  it('una informativa se anuncia pero no suena, aunque la regla traiga un cue (RF32)', async () => {
    const h = setup()
    act(() => h.api().push([newDraft(3, { priority: 'info', kind: 'order.ready', key: 'order.ready:o3', sound: 'ready' })]))
    expect(h.player.play).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Pedido COD3 listo'))
  })

  it('la misma alerta dos veces no vuelve a sonar ni a duplicarse', () => {
    const h = setup()
    act(() => h.api().push([newDraft(1)]))
    act(() => h.api().push([newDraft(1)]))
    expect(h.player.play).toHaveBeenCalledTimes(1)
    expect(kinds()).toHaveLength(1)
  })

  it('la crítica suena una vez, NO se anuncia por la región viva y se cuenta como pendiente', () => {
    vi.useFakeTimers()
    const h = setup()
    act(() => h.api().push([cancelledDraft()]))
    expect(h.player.cues()).toEqual(['cancelled'])
    act(() => void vi.advanceTimersByTime(200))
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
    expect(h.api().criticalPending).toBe(1)
    expect(h.api().current?.kind).toBe('order.cancelled')
  })

  it('la crítica repite su sonido cada 30 s hasta 5 veces (RF44)', () => {
    vi.useFakeTimers()
    const h = setup()
    act(() => h.api().push([cancelledDraft()]))
    for (let i = 0; i < CRITICAL_REPEAT_MAX + 3; i++) act(() => void vi.advanceTimersByTime(CRITICAL_REPEAT_MS))
    expect(h.player.play).toHaveBeenCalledTimes(1 + CRITICAL_REPEAT_MAX)
  })

  it('"Entendido" corta la repetición y la siguiente crítica empieza la suya', () => {
    vi.useFakeTimers()
    const h = setup()
    act(() => h.api().push([cancelledDraft('a'), cancelledDraft('b')]))
    expect(h.player.play).toHaveBeenCalledTimes(2) // cada crítica suena al llegar; la separación mínima es del reproductor
    act(() => void vi.advanceTimersByTime(CRITICAL_REPEAT_MS))
    expect(h.player.play).toHaveBeenCalledTimes(3) // repite solo la actual
    act(() => h.api().ack(h.api().current!.id))
    expect(h.api().current?.orderId).toBe('b')
    act(() => void vi.advanceTimersByTime(CRITICAL_REPEAT_MS))
    expect(h.player.play).toHaveBeenCalledTimes(4)
    act(() => h.api().ack(h.api().current!.id))
    expect(h.api().current).toBeUndefined()
    act(() => void vi.advanceTimersByTime(CRITICAL_REPEAT_MS * 3))
    expect(h.player.play).toHaveBeenCalledTimes(4)
  })

  it('una ráfaga de pedidos nuevos suena una sola vez y queda en un aviso con la cuenta (RF37)', () => {
    const h = setup()
    act(() => h.api().push([newDraft(1), newDraft(2), newDraft(3), newDraft(4)]))
    expect(h.player.cues()).toEqual(['new'])
    expect(kinds()).toEqual(['order.newBurst:4'])
  })

  it('"prune" del tablero retira la alerta obsoleta y conserva el resto (CL43)', () => {
    const h = setup()
    act(() => h.api().push([newDraft(1), newDraft(2, { kind: 'order.ready', key: 'order.ready:o2' })]))
    act(() => h.api().prune((item) => item.orderId !== 'o1'))
    expect(kinds()).toEqual(['order.ready:2'])
  })

  it('cambiar de estación descarta las no críticas y conserva las críticas (CL30)', () => {
    const h = setup('kitchen')
    act(() => h.api().push([newDraft(1), cancelledDraft('k9')]))
    h.setStation('floor')
    expect(kinds()).toEqual([])
    expect(h.api().criticalPending).toBe(1)
  })

  describe('con el SoundProvider real del panel (T8)', () => {
    const renderWithSound = () => {
      const player = createFakeSoundPlayer()
      let api!: AlertsApi
      function Probe() {
        api = useAlerts()
        return null
      }
      renderWithProviders(
        <SoundProvider player={player}>
          <AlertsProvider station="kitchen">
            <Probe />
          </AlertsProvider>
        </SoundProvider>,
        { i18n: true, liveRegion: true },
      )
      return { player, push: (drafts: AlertDraft[]) => act(() => api.push(drafts)) }
    }

    it('sin soundPlayer propio, una alerta alta suena por el reproductor del SoundProvider', () => {
      const { player, push } = renderWithSound()
      push([newDraft(1)])
      expect(player.cues()).toEqual(['new'])
    })

    it('silenciado en el SoundProvider no suena (RF45)', () => {
      localStorage.setItem(MUTED_STORAGE_KEY, 'true')
      const { player, push } = renderWithSound()
      push([newDraft(1)])
      expect(player.play).not.toHaveBeenCalled()
    })
  })

  it('fuera de un AlertsProvider useAlerts avisa del error de uso', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    function Bad() {
      useAlerts()
      return null
    }
    expect(() => renderWithProviders(<Bad />)).toThrow(/AlertsProvider/)
    spy.mockRestore()
  })
})
