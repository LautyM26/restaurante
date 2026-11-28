// Reproductor de sonido falso: registra los cues pedidos sin tocar Web Audio. Sirve para las alertas (solo `play`)
// y, al ser siempre 'ready', también como `player` de `SoundProvider`.
import { vi } from 'vitest'
import type { SoundCue } from '../../src/domain/alertRules'

export interface FakeSoundPlayer {
  play: ReturnType<typeof vi.fn<(cue: SoundCue) => void>>
  getState: () => 'ready'
  subscribe: () => () => void
  unlock: () => Promise<void>
  /** Cues pedidos, en orden. */
  cues: () => SoundCue[]
}

export function createFakeSoundPlayer(): FakeSoundPlayer {
  const play = vi.fn<(cue: SoundCue) => void>()
  return { play, getState: () => 'ready', subscribe: () => () => {}, unlock: async () => {}, cues: () => play.mock.calls.map(([cue]) => cue) }
}
