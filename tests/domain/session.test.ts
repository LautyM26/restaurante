import { isExpired, needsRefresh } from '../../src/domain/session'

const EXPIRES = '2026-10-11T12:15:00.000Z'
const msBefore = (ms: number) => Date.parse(EXPIRES) - ms

describe('needsRefresh: renovar 60 s antes de vencer (RF7)', () => {
  it('es falso a 61 s del vencimiento y verdadero a 60 s', () => {
    expect(needsRefresh(EXPIRES, msBefore(61_000))).toBe(false)
    expect(needsRefresh(EXPIRES, msBefore(60_000))).toBe(true)
  })

  it('sigue siendo verdadero cuando ya venció', () => {
    expect(needsRefresh(EXPIRES, msBefore(-1_000))).toBe(true)
  })

  it('acepta otro margen', () => {
    expect(needsRefresh(EXPIRES, msBefore(10_000), 5_000)).toBe(false)
    expect(needsRefresh(EXPIRES, msBefore(5_000), 5_000)).toBe(true)
  })
})

describe('isExpired', () => {
  it('vence en el instante exacto del vencimiento, no antes', () => {
    expect(isExpired(EXPIRES, msBefore(1))).toBe(false)
    expect(isExpired(EXPIRES, msBefore(0))).toBe(true)
    expect(isExpired(EXPIRES, msBefore(-60_000))).toBe(true)
  })
})
