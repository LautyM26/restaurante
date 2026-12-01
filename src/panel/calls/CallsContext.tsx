// Llamadas de mesa abiertas del Salón (Spec 002 [P12], RF55-RF57; plan §5.9). Solo en la estación Salón y con
// `tableService`: se suscribe PRIMERO y después carga las abiertas (así no se pierde una llamada entre ambas), emite
// una alerta alta con el sonido de llamada por cada llamada nueva y quita la que se atiende, desde aquí o desde otro
// dispositivo (CL37).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { staticAlert } from '../../domain/alertRules'
import type { Station } from '../../domain/board'
import { usePanelServices } from '../../services/PanelServicesContext'
import type { TableEvent, WaiterCall } from '../../services/contracts'
import { useOptionalAlerts } from '../alerts/AlertsContext'

export interface CallsApi {
  /** Abiertas, la más reciente primero. */
  calls: WaiterCall[]
  count: number
  /** Hay servicio de llamadas y la estación es Salón: solo entonces el resumen muestra la cifra. */
  enabled: boolean
  /** "Atendida": la quita en todos los dispositivos. Si falla, la llamada sigue abierta (`resolveFailed`). */
  resolve: (callId: string) => Promise<void>
  /** El último intento de "Atendida" falló. */
  resolveFailed: boolean
}

const EMPTY: CallsApi = { calls: [], count: 0, enabled: false, resolve: async () => {}, resolveFailed: false }
const CallsContext = createContext<CallsApi>(EMPTY)

const newestFirst = (calls: WaiterCall[]) => [...calls].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
const upsert = (calls: WaiterCall[], call: WaiterCall) => newestFirst([...calls.filter((c) => c.callId !== call.callId), call])

export function CallsProvider({ station, children }: { station: Station; children: ReactNode }) {
  const { tableService } = usePanelServices()
  const alerts = useOptionalAlerts()
  const [calls, setCalls] = useState<WaiterCall[]>([])
  const [resolveFailed, setResolveFailed] = useState(false)
  const active = station === 'floor' && tableService !== undefined

  const push = useRef(alerts?.push)
  useEffect(() => {
    push.current = alerts?.push
  })

  useEffect(() => {
    if (!active || !tableService) {
      setCalls([])
      return
    }
    let stopped = false
    // Atendidas mientras todavía se cargaba la lista: no deben reaparecer.
    const resolvedMeanwhile = new Set<string>()
    let loaded = false

    const onEvent = (event: TableEvent) => {
      if (event.type === 'table.call_resolved') {
        if (!loaded) resolvedMeanwhile.add(event.callId)
        setCalls((current) => current.filter((c) => c.callId !== event.callId))
        return
      }
      const { callId, tableId, at } = event
      setCalls((current) => upsert(current, { callId, tableId, at }))
      const alert = staticAlert('table.call', 'floor', { table: tableId }, `table.call:${callId}`)
      if (alert) push.current?.([alert])
    }

    const unsubscribe = tableService.subscribe(onEvent, { kind: 'staff' })
    tableService.listOpenCalls().then(
      (open) => {
        loaded = true
        if (stopped) return
        setCalls((current) => open.filter((c) => !resolvedMeanwhile.has(c.callId)).reduce(upsert, current))
      },
      () => {
        loaded = true
      },
    )
    return () => {
      stopped = true
      unsubscribe()
    }
  }, [active, tableService])

  const resolve = useCallback(
    async (callId: string) => {
      if (!tableService) return
      setResolveFailed(false)
      try {
        await tableService.resolveCall(callId)
      } catch (error) {
        // Ya la había atendido otro dispositivo: para este tablero está resuelta.
        if ((error as { code?: string }).code !== 'NOT_FOUND') {
          setResolveFailed(true)
          return
        }
      }
      setCalls((current) => current.filter((c) => c.callId !== callId))
    },
    [tableService],
  )

  const value = useMemo<CallsApi>(() => ({ calls, count: calls.length, enabled: active, resolve, resolveFailed }), [calls, active, resolve, resolveFailed])
  return <CallsContext.Provider value={value}>{children}</CallsContext.Provider>
}

/** Sin `CallsProvider` (o fuera del Salón) no hay llamadas. */
export function useCalls(): CallsApi {
  return useContext(CallsContext)
}
