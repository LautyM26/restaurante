import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LoginForm } from '../../../src/panel/auth/LoginForm'
import { MUTED_STORAGE_KEY, SoundProvider, useSound } from '../../../src/panel/sound/SoundContext'
import type { SoundPlayer, SoundState } from '../../../src/panel/sound/soundPlayer'
import { renderPanelAuth } from '../../panelUtils'

afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

/** Reproductor controlable: registra unlock/play y deja fijar el estado al que llega al desbloquear. */
function makePlayer(initial: SoundState = 'locked', unlocksTo: SoundState = 'ready') {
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

function Probe() {
  const sound = useSound()
  return (
    <div>
      <p data-testid="state">{`${sound.state}|${sound.muted}|${sound.blocked}`}</p>
      <button onClick={() => sound.play('new')}>play</button>
      <button onClick={sound.toggleMuted}>toggle</button>
      <button onClick={() => void sound.activate()}>activate</button>
    </div>
  )
}

const renderProbe = (player = makePlayer()) => {
  render(
    <SoundProvider player={player}>
      <Probe />
    </SoundProvider>,
  )
  return player
}

describe('SoundProvider', () => {
  it('el primer pointerdown del documento desbloquea el audio', () => {
    const player = renderProbe()
    expect(player.unlock).not.toHaveBeenCalled()
    fireEvent.pointerDown(document.body)
    expect(player.unlock).toHaveBeenCalledTimes(1)
  })

  it('el primer keydown también desbloquea, y una vez listo deja de escuchar', async () => {
    const player = renderProbe()
    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'a' })
    })
    expect(player.unlock).toHaveBeenCalledTimes(1)
    fireEvent.pointerDown(document.body)
    expect(player.unlock).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('state')).toHaveTextContent('ready|false|false')
  })

  it('silenciar se recuerda en localStorage y reactivar lo actualiza', () => {
    renderProbe(makePlayer('ready'))
    fireEvent.click(screen.getByText('toggle'))
    expect(localStorage.getItem(MUTED_STORAGE_KEY)).toBe('true')
    expect(screen.getByTestId('state')).toHaveTextContent('ready|true')
    fireEvent.click(screen.getByText('toggle'))
    expect(localStorage.getItem(MUTED_STORAGE_KEY)).toBe('false')
    expect(screen.getByTestId('state')).toHaveTextContent('ready|false')
  })

  it('arranca silenciado si así quedó guardado, y silenciado no reproduce', () => {
    localStorage.setItem(MUTED_STORAGE_KEY, 'true')
    const player = renderProbe(makePlayer('ready'))
    expect(screen.getByTestId('state')).toHaveTextContent('ready|true')
    fireEvent.click(screen.getByText('play'))
    expect(player.play).not.toHaveBeenCalled()
  })

  it('sin silencio, play delega en el reproductor con el cue', () => {
    const player = renderProbe(makePlayer('ready'))
    fireEvent.click(screen.getByText('play'))
    expect(player.play).toHaveBeenCalledWith('new')
  })

  it('con localStorage bloqueado funciona en memoria (RNF12)', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    renderProbe(makePlayer('ready'))
    fireEvent.click(screen.getByText('toggle'))
    expect(screen.getByTestId('state')).toHaveTextContent('ready|true')
  })

  it('activate: si tras tocar sigue locked marca blocked', async () => {
    renderProbe(makePlayer('locked', 'locked'))
    await act(async () => fireEvent.click(screen.getByText('activate')))
    expect(screen.getByTestId('state')).toHaveTextContent('locked|false|true')
  })

  it('activate con éxito no marca blocked', async () => {
    renderProbe(makePlayer())
    await act(async () => fireEvent.click(screen.getByText('activate')))
    expect(screen.getByTestId('state')).toHaveTextContent('ready|false|false')
  })

  it('LoginForm dispara el desbloqueo al enviar (integración con T3)', async () => {
    const player = makePlayer('locked', 'locked')
    renderPanelAuth(
      <SoundProvider player={player}>
        <LoginForm />
      </SoundProvider>,
    )
    fireEvent.change(screen.getByLabelText(/correo/i), { target: { value: 'demo@fogon.test' } })
    fireEvent.change(screen.getByLabelText(/^contraseña/i), { target: { value: 'fogon' } })
    expect(player.unlock).not.toHaveBeenCalled()
    await act(async () => {
      fireEvent.submit(screen.getByLabelText(/correo/i).closest('form')!)
    })
    expect(player.unlock).toHaveBeenCalledTimes(1)
  })
})
