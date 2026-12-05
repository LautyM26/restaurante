// Estado de la conexión en tiempo real para las pantallas del panel (RNF8): un espejo del servicio, sin sockets.
import { useSyncExternalStore } from 'react'
import type { RealtimeStatus } from '../../services/contracts'
import { usePanelServices } from '../../services/PanelServicesContext'

export function useConnection(): RealtimeStatus {
  const { realtime } = usePanelServices()
  return useSyncExternalStore(realtime.subscribe, realtime.getStatus)
}
