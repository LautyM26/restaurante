// RealtimeStatusService falso, SIN navegador ni temporizadores: el estado y el desfase del reloj se
// controlan desde la prueba con `setStatus` y `offsetMs`.
import type { RealtimeStatus, RealtimeStatusService } from '../../src/services/contracts'

export interface FakeRealtimeStatus extends RealtimeStatusService {
  /** Cambia el estado y avisa a los suscriptores (si no cambió, no avisa). */
  setStatus(status: RealtimeStatus): void
  /** Desfase "hora del servidor − hora local" que devuelve `serverOffsetMs`. */
  offsetMs: number
  /** Suscripciones vivas, para comprobar que al desmontar no queda ninguna (RNF5). */
  activeListeners(): number
}

export function createFakeRealtimeStatus(initial: RealtimeStatus = 'live'): FakeRealtimeStatus {
  let status = initial
  const listeners = new Set<(status: RealtimeStatus) => void>()
  const fake: FakeRealtimeStatus = {
    offsetMs: 0,
    getStatus: () => status,
    serverOffsetMs: () => fake.offsetMs,
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    setStatus(next) {
      if (next === status) return
      status = next
      for (const listener of [...listeners]) listener(status)
    },
    activeListeners: () => listeners.size,
  }
  return fake
}
