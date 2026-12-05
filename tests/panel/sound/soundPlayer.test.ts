import { describe, expect, it } from 'vitest'
import { CUES, createWebAudioPlayer } from '../../../src/panel/sound/soundPlayer'
import { createFakeAudioFactory } from '../../fixtures/fakeAudioContext'
import type { FakeNote } from '../../fixtures/fakeAudioContext'

const setup = (options: { blocked?: boolean } = {}) => {
  const audio = createFakeAudioFactory(options)
  const clock = { t: 10_000 }
  const player = createWebAudioPlayer({ contextFactory: audio.factory, now: () => clock.t })
  return { ...audio, clock, player }
}

const describeNotes = (notes: FakeNote[]) => notes.map((n) => [n.type, n.frequency, Math.round((n.stop - n.start) * 1000)])

describe('createWebAudioPlayer: estado', () => {
  it('sin AudioContext el estado es unsupported y unlock no hace nada', async () => {
    const player = createWebAudioPlayer({ contextFactory: null })
    expect(player.getState()).toBe('unsupported')
    await player.unlock()
    expect(player.getState()).toBe('unsupported')
    expect(() => player.play('new')).not.toThrow()
  })

  it('arranca locked, no crea el contexto hasta unlock y pasa a ready al reanudarlo', async () => {
    const { player, contexts } = setup()
    expect(player.getState()).toBe('locked')
    expect(contexts).toHaveLength(0)
    await player.unlock()
    expect(contexts).toHaveLength(1)
    expect(contexts[0].resume).toHaveBeenCalled()
    expect(player.getState()).toBe('ready')
  })

  it('si el navegador no deja reanudar sigue locked; un segundo unlock reutiliza el contexto', async () => {
    const { player, contexts } = setup({ blocked: true })
    await player.unlock()
    await player.unlock()
    expect(player.getState()).toBe('locked')
    expect(contexts).toHaveLength(1)
    contexts[0].blocked = false
    await player.unlock()
    expect(player.getState()).toBe('ready')
  })

  it('un statechange a suspended (iOS al bloquear la tablet) vuelve a locked y avisa a los suscriptores', async () => {
    const { player, contexts } = setup()
    await player.unlock()
    const seen: string[] = []
    player.subscribe(() => seen.push(player.getState()))
    contexts[0].setState('suspended')
    expect(player.getState()).toBe('locked')
    contexts[0].setState('running')
    expect(player.getState()).toBe('ready')
    expect(seen).toEqual(['locked', 'ready'])
  })
})

describe('createWebAudioPlayer: play', () => {
  it('programa las notas del cue new (659 Hz x 120 ms, pausa 60, 880 Hz x 160 ms)', async () => {
    const { player, contexts } = setup()
    await player.unlock()
    player.play('new')
    const { notes } = contexts[0]
    expect(describeNotes(notes)).toEqual([
      ['sine', 659, 120],
      ['sine', 880, 160],
    ])
    expect(notes[1].start - notes[0].start).toBeCloseTo(0.18, 5)
  })

  it('el cue cancelled usa onda triangle y baja de tono (440 -> 330 Hz)', async () => {
    const { player, contexts } = setup()
    await player.unlock()
    player.play('cancelled')
    expect(describeNotes(contexts[0].notes)).toEqual([
      ['triangle', 440, 180],
      ['triangle', 330, 260],
    ])
  })

  it('los seis cues existen y suenan distinto entre sí', () => {
    expect(Object.keys(CUES).sort()).toEqual(['call', 'cancelled', 'connection', 'delayed', 'new', 'ready'])
    expect(new Set(Object.values(CUES).map((cue) => JSON.stringify(cue))).size).toBe(6)
  })

  it('dos play en menos de 1 s suenan una sola vez; a partir de 1 s vuelve a sonar', async () => {
    const { player, contexts, clock } = setup()
    await player.unlock()
    player.play('ready')
    const afterFirst = contexts[0].notes.length
    clock.t += 999
    player.play('new')
    expect(contexts[0].notes).toHaveLength(afterFirst)
    clock.t += 1
    player.play('new')
    expect(contexts[0].notes).toHaveLength(afterFirst + 2)
  })

  it('en locked no suena ni gasta la separación mínima', async () => {
    const { player, contexts } = setup()
    player.play('new')
    expect(contexts).toHaveLength(0)
    await player.unlock()
    player.play('new')
    expect(contexts[0].notes).toHaveLength(2)
  })
})
