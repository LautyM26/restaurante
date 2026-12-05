import { act, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SoundProvider } from '../../../src/panel/sound/SoundContext'
import { OfflineBanner } from '../../../src/panel/shell/OfflineBanner'
import { createFakeSoundPlayer } from '../../fixtures/fakeSoundPlayer'
import { createFakeRealtimeStatus } from '../../fixtures/fakeRealtimeStatus'
import { expectNoA11yViolations, renderPanelAuth } from '../../panelUtils'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms))

describe('OfflineBanner (RF51)', () => {
  it('no aparece con la conexión en vivo', () => {
    renderPanelAuth(<OfflineBanner />, { realtime: createFakeRealtimeStatus('live') })
    advance(60_000)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('aparece a los 30 s sin conexión y no antes', () => {
    renderPanelAuth(<OfflineBanner />, { realtime: createFakeRealtimeStatus('offline') })
    advance(29_000)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    advance(1000)
    expect(screen.getByRole('status')).toHaveTextContent('Sin conexión')
  })

  it('desaparece al volver la conexión y, si se corta de nuevo, cuenta otra vez desde cero', () => {
    const realtime = createFakeRealtimeStatus('offline')
    renderPanelAuth(<OfflineBanner />, { realtime })
    advance(30_000)
    expect(screen.getByRole('status')).toBeInTheDocument()

    act(() => realtime.setStatus('live'))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    act(() => realtime.setStatus('connecting'))
    advance(29_000)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    advance(1000)
    expect(screen.getByRole('status')).toBeInTheDocument()
  })

  it('no tiene violaciones de accesibilidad', async () => {
    const { container } = renderPanelAuth(<OfflineBanner />, { realtime: createFakeRealtimeStatus('offline') })
    advance(30_000)
    vi.useRealTimers() // axe necesita temporizadores reales
    await expectNoA11yViolations(container)
  })

  describe('sonido de conexión (RF51)', () => {
    const renderWithSound = (realtime = createFakeRealtimeStatus('offline')) => {
      const sound = createFakeSoundPlayer()
      renderPanelAuth(
        <SoundProvider player={sound}>
          <OfflineBanner />
        </SoundProvider>,
        { realtime },
      )
      return { sound, realtime }
    }

    it('reproduce el cue connection una sola vez al aparecer el aviso, no antes', () => {
      const { sound } = renderWithSound()
      advance(29_000)
      expect(sound.cues()).toEqual([])
      advance(1000)
      expect(sound.cues()).toEqual(['connection'])
      advance(60_000)
      expect(sound.cues()).toEqual(['connection'])
    })

    it('suena una vez por corte: se recupera y vuelve a cortarse suena de nuevo', () => {
      const { sound, realtime } = renderWithSound()
      advance(30_000)
      act(() => realtime.setStatus('live'))
      advance(60_000)
      expect(sound.cues()).toEqual(['connection'])
      act(() => realtime.setStatus('offline'))
      advance(30_000)
      expect(sound.cues()).toEqual(['connection', 'connection'])
    })
  })
})
