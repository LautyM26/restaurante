// Reproductor de sonido falso: registra los cues pedidos sin tocar Web Audio. Lo usan los tests de alertas (T7);
// el reproductor real llega en T8.
import { vi } from 'vitest'
import type { SoundCue } from '../../src/domain/alertRules'

export interface FakeSoundPlayer {
  play: ReturnType<typeof vi.fn<(cue: SoundCue) => void>>
  /** Cues pedidos, en orden. */
  cues: () => SoundCue[]
}

export function createFakeSoundPlayer(): FakeSoundPlayer {
  const play = vi.fn<(cue: SoundCue) => void>()
  return { play, cues: () => play.mock.calls.map(([cue]) => cue) }
}
