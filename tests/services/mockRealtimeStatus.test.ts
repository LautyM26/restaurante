import { describe, expect, it, vi } from 'vitest'
import { createMockRealtimeStatus } from '../../src/services/mock/mockRealtimeStatus'

/** Navegador simulado: un EventTarget con el flag `onLine` que el test mueve a mano. */
function browser(onLine = true) {
  const target = new EventTarget()
  const state = { onLine }
  const go = (online: boolean) => {
    state.onLine = online
    target.dispatchEvent(new Event(online ? 'online' : 'offline'))
  }
  return { target, go, isOnline: () => state.onLine }
}

describe('createMockRealtimeStatus (plan §7.3)', () => {
  it('arranca en vivo si el navegador tiene red y sin conexión si no', () => {
    const on = browser(true)
    expect(createMockRealtimeStatus({ target: on.target, isOnline: on.isOnline }).getStatus()).toBe('live')
    const off = browser(false)
    expect(createMockRealtimeStatus({ target: off.target, isOnline: off.isOnline }).getStatus()).toBe('offline')
  })

  it('sigue a los eventos online y offline del navegador y avisa a los suscriptores', () => {
    const b = browser()
    const status = createMockRealtimeStatus({ target: b.target, isOnline: b.isOnline })
    const listener = vi.fn()
    status.subscribe(listener)

    b.go(false)
    expect(status.getStatus()).toBe('offline')
    expect(listener).toHaveBeenLastCalledWith('offline')

    b.go(true)
    expect(status.getStatus()).toBe('live')
    expect(listener).toHaveBeenLastCalledWith('live')
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('force fija el estado aunque el navegador tenga red y force(null) vuelve a seguir al navegador', () => {
    const b = browser(true)
    const status = createMockRealtimeStatus({ target: b.target, isOnline: b.isOnline })
    const listener = vi.fn()
    status.subscribe(listener)

    status.force('connecting')
    expect(status.getStatus()).toBe('connecting')
    b.go(true) // un evento del navegador no pisa lo forzado
    expect(status.getStatus()).toBe('connecting')

    status.force(null)
    expect(status.getStatus()).toBe('live')
    expect(listener.mock.calls.map(([s]) => s)).toEqual(['connecting', 'live'])
  })

  it('no avisa si el estado no cambia', () => {
    const b = browser()
    const status = createMockRealtimeStatus({ target: b.target, isOnline: b.isOnline })
    const listener = vi.fn()
    status.subscribe(listener)
    status.force('live')
    b.go(true)
    expect(listener).not.toHaveBeenCalled()
  })

  it('cancelar la suscripción deja de avisar y serverOffsetMs es 0 en el mock', () => {
    const b = browser()
    const status = createMockRealtimeStatus({ target: b.target, isOnline: b.isOnline })
    const listener = vi.fn()
    const unsubscribe = status.subscribe(listener)
    unsubscribe()
    b.go(false)
    expect(listener).not.toHaveBeenCalled()
    expect(status.serverOffsetMs()).toBe(0)
  })
})
