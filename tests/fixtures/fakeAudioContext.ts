// AudioContext falso para tests (jsdom no trae Web Audio): registra los osciladores que se programan (frecuencia,
// onda, inicio y fin) y deja controlar el estado ('suspended' | 'running') como lo haría el navegador.
import { vi } from 'vitest'

export interface FakeNote {
  type: string
  frequency: number
  start: number
  stop: number
}

export class FakeAudioContext extends EventTarget {
  state: 'suspended' | 'running' | 'closed' = 'suspended'
  currentTime = 0
  destination = {}
  notes: FakeNote[] = []
  /** Si es `true`, `resume()` no logra reanudar (el navegador lo bloquea). */
  blocked = false
  resume = vi.fn(async () => {
    if (!this.blocked) this.setState('running')
  })

  setState(next: 'suspended' | 'running' | 'closed') {
    this.state = next
    this.dispatchEvent(new Event('statechange'))
  }

  createGain() {
    const param = { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn(), value: 0 }
    return { gain: param, connect: vi.fn() }
  }

  createOscillator() {
    const note: FakeNote = { type: 'sine', frequency: 0, start: -1, stop: -1 }
    this.notes.push(note)
    return {
      set type(value: string) {
        note.type = value
      },
      frequency: {
        set value(hz: number) {
          note.frequency = hz
        },
      },
      connect: vi.fn(),
      start: (when: number) => {
        note.start = when
      },
      stop: (when: number) => {
        note.stop = when
      },
    }
  }
}

/** Crea una fábrica que devuelve siempre un contexto nuevo y los guarda en `contexts`. */
export function createFakeAudioFactory({ blocked = false }: { blocked?: boolean } = {}) {
  const contexts: FakeAudioContext[] = []
  const factory = () => {
    const ctx = new FakeAudioContext()
    ctx.blocked = blocked
    contexts.push(ctx)
    return ctx
  }
  return { factory, contexts }
}
