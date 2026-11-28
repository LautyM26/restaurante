import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SoundProvider } from '../../../src/panel/sound/SoundContext'
import { SoundPill } from '../../../src/panel/sound/SoundPill'
import type { SoundPlayer, SoundState } from '../../../src/panel/sound/soundPlayer'
import { expectNoA11yViolations, renderPanelAuth } from '../../panelUtils'

function makePlayer(initial: SoundState, unlocksTo: SoundState = 'ready') {
  let state = initial
  const listeners = new Set<() => void>()
  return {
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    unlock: vi.fn(async () => {
      state = unlocksTo
      listeners.forEach((l) => l())
    }),
    play: vi.fn(),
  } satisfies SoundPlayer
}

const renderPill = (player: SoundPlayer) =>
  renderPanelAuth(
    <SoundProvider player={player}>
      <SoundPill />
    </SoundProvider>,
  )

describe('SoundPill', () => {
  it('locked: píldora "Activar sonido" que al tocarla desbloquea y pasa a silenciar', async () => {
    const player = makePlayer('locked')
    renderPill(player)
    fireEvent.click(screen.getByRole('button', { name: 'Activar sonido' }))
    expect(player.unlock).toHaveBeenCalled()
    expect(await screen.findByRole('button', { name: 'Silenciar sonido' })).toBeInTheDocument()
  })

  it('ready: botón con aria-pressed que alterna el silencio y muestra su estado', () => {
    renderPill(makePlayer('ready'))
    const button = screen.getByRole('button', { name: 'Silenciar sonido' })
    expect(button).toHaveAttribute('aria-pressed', 'false')
    expect(button).toHaveAttribute('title', 'Sonido activado')
    fireEvent.click(button)
    expect(button).toHaveAttribute('aria-pressed', 'true')
    expect(button).toHaveAttribute('title', 'Silenciado')
  })

  it('bloqueado tras tocar: muestra "El navegador bloqueó el sonido"', async () => {
    renderPill(makePlayer('locked', 'locked'))
    expect(screen.queryByText(/bloqueó el sonido/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Activar sonido/ }))
    expect(await screen.findByText(/El navegador bloqueó el sonido/)).toBeInTheDocument()
  })

  it('unsupported: texto explicativo y sin botón', () => {
    renderPill(makePlayer('unsupported'))
    expect(screen.getByText('Sonido no disponible en este dispositivo')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('no tiene violaciones de accesibilidad en ningún estado', async () => {
    for (const state of ['locked', 'ready', 'unsupported'] as const) {
      const { container, unmount } = renderPill(makePlayer(state))
      await expectNoA11yViolations(container)
      unmount()
    }
  })
})
