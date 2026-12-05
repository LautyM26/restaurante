// Estado de conexión simulado (plan §7.3): sigue a `online`/`offline` del navegador y se puede forzar desde la
// consola (`__demo.setConnection`) para probar el indicador, el aviso de 30 s y la resincronización.
import type { RealtimeStatus, RealtimeStatusService } from '../contracts'

export interface MockRealtimeStatus extends RealtimeStatusService {
  /** Ayuda de demo: fija el estado; `null` vuelve a seguir al navegador. */
  force(status: RealtimeStatus | null): void
}

export interface MockRealtimeStatusDeps {
  /** Donde se escuchan `online` y `offline`; por defecto, `window`. */
  target?: EventTarget
  isOnline?: () => boolean
}

export function createMockRealtimeStatus({
  target = window,
  isOnline = () => navigator.onLine,
}: MockRealtimeStatusDeps = {}): MockRealtimeStatus {
  let forced: RealtimeStatus | null = null
  const listeners = new Set<(status: RealtimeStatus) => void>()
  const compute = (): RealtimeStatus => forced ?? (isOnline() ? 'live' : 'offline')
  let last = compute()

  // Un solo punto que recalcula y avisa SOLO si cambió.
  const refresh = () => {
    const next = compute()
    if (next === last) return
    last = next
    for (const listener of [...listeners]) listener(next)
  }
  target.addEventListener('online', refresh)
  target.addEventListener('offline', refresh)

  return {
    getStatus: () => compute(),
    serverOffsetMs: () => 0,
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    force(status) {
      forced = status
      refresh()
    },
  }
}
