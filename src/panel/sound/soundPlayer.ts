// Reproductor de sonido del panel (plan §11, P17): tonos sintetizados con Web Audio, sin archivos ni librerías.
// `unlock()` crea y reanuda el AudioContext dentro de un gesto del usuario (política de reproducción automática);
// `play()` no hace nada mientras no esté 'ready' ni antes de SOUND_MIN_GAP_MS desde el sonido anterior (RF43).
import { SOUND_MIN_GAP_MS } from '../../config'
import type { SoundCue } from '../../domain/alertRules'

export type SoundState = 'unsupported' | 'locked' | 'ready'

export interface SoundPlayer {
  getState: () => SoundState
  /** Avisa de cada cambio de estado (compatible con `useSyncExternalStore`). */
  subscribe: (listener: () => void) => () => void
  /** Debe llamarse dentro de un gesto del usuario. Resuelve cuando el navegador ya respondió. */
  unlock: () => Promise<void>
  play: (cue: SoundCue) => void
}

/** Lo mínimo que se usa de `AudioContext` (permite un doble en los tests). */
export interface AudioContextLike {
  readonly state: string
  readonly currentTime: number
  readonly destination: unknown
  resume: () => Promise<void>
  addEventListener: (type: 'statechange', listener: () => void) => void
  createGain: () => {
    gain: { setValueAtTime: (v: number, t: number) => void; linearRampToValueAtTime: (v: number, t: number) => void; exponentialRampToValueAtTime: (v: number, t: number) => void }
    connect: (node: unknown) => void
  }
  createOscillator: () => {
    type: string
    frequency: { value: number }
    connect: (node: unknown) => void
    start: (when: number) => void
    stop: (when: number) => void
  }
}

/** Una nota es `[Hz, ms]`; con `Hz = 0` es una pausa. */
type Note = readonly [hz: number, ms: number]

interface CueSpec {
  wave: 'sine' | 'triangle'
  notes: readonly Note[]
}

/** Seis sonidos distinguibles por melodía y timbre (plan §11). */
export const CUES: Record<SoundCue, CueSpec> = {
  new: { wave: 'sine', notes: [[659, 120], [0, 60], [880, 160]] },
  ready: { wave: 'sine', notes: [[1047, 100], [1319, 100], [1568, 180]] },
  cancelled: { wave: 'triangle', notes: [[440, 180], [0, 80], [330, 260]] },
  delayed: { wave: 'sine', notes: [[523, 250], [0, 150], [523, 250]] },
  call: { wave: 'sine', notes: [[1200, 600], [0, 100], [1200, 600]] },
  connection: { wave: 'triangle', notes: [[330, 300], [0, 100], [262, 400]] },
}

const PEAK_GAIN = 0.25
const ATTACK_S = 0.008
const SILENCE = 0.0001

interface PlayerOptions {
  /** Crea el contexto de audio; `null` simula un navegador sin Web Audio. Por defecto el del navegador. */
  contextFactory?: (() => AudioContextLike) | null
  now?: () => number
}

function browserFactory(): (() => AudioContextLike) | null {
  const Ctor = (window as unknown as { AudioContext?: new () => AudioContextLike; webkitAudioContext?: new () => AudioContextLike })
  const Audio = Ctor.AudioContext ?? Ctor.webkitAudioContext
  return Audio ? () => new Audio() : null
}

export function createWebAudioPlayer({ contextFactory, now = Date.now }: PlayerOptions = {}): SoundPlayer {
  const factory = contextFactory === undefined ? browserFactory() : contextFactory
  const listeners = new Set<() => void>()
  let ctx: AudioContextLike | null = null
  let state: SoundState = factory ? 'locked' : 'unsupported'
  let lastPlayedAt = Number.NEGATIVE_INFINITY

  const setState = (next: SoundState) => {
    if (next === state) return
    state = next
    listeners.forEach((listener) => listener())
  }
  const syncWithContext = () => {
    if (ctx) setState(ctx.state === 'running' ? 'ready' : 'locked')
  }

  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    async unlock() {
      if (!factory) return
      if (!ctx) {
        ctx = factory()
        ctx.addEventListener('statechange', syncWithContext)
      }
      try {
        await ctx.resume()
      } catch {
        // El navegador negó la reanudación: sigue bloqueado y la interfaz lo explica.
      }
      syncWithContext()
    },
    play(cue) {
      if (state !== 'ready' || !ctx) return
      const at = now()
      if (at - lastPlayedAt < SOUND_MIN_GAP_MS) return
      lastPlayedAt = at

      const { wave, notes } = CUES[cue]
      let offset = ctx.currentTime
      for (const [hz, ms] of notes) {
        const length = ms / 1000
        if (hz > 0) {
          const osc = ctx.createOscillator()
          const gain = ctx.createGain()
          osc.type = wave
          osc.frequency.value = hz
          // Envolvente: ataque corto y caída exponencial para que no haya clics.
          gain.gain.setValueAtTime(0, offset)
          gain.gain.linearRampToValueAtTime(PEAK_GAIN, offset + ATTACK_S)
          gain.gain.exponentialRampToValueAtTime(SILENCE, offset + length)
          osc.connect(gain)
          gain.connect(ctx.destination)
          osc.start(offset)
          osc.stop(offset + length)
        }
        offset += length
      }
    },
  }
}
