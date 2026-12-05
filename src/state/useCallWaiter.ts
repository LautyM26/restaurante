// "Llamar al mozo" del lado del cliente (RF54, RF58; plan §5.9): envía el aviso con la mesa verificada y, si salió bien,
// no deja repetirlo durante CALL_COOLDOWN_MS. El enfriamiento se guarda por mesa en sessionStorage (recargar no
// permite repetir el aviso) y se comparte entre todos los botones de la página con un evento propio.
import { useCallback, useEffect, useRef, useState } from 'react'
import { CALL_COOLDOWN_MS } from '../config'
import { useOptionalServices } from '../services/ServicesContext'
import { createSessionStorage } from '../services/storage'
import { useOptionalTable } from './TableContext'

export type CallWaiterStatus = 'idle' | 'sending' | 'sent' | 'error'

export interface CallWaiter {
  /** Hay mesa verificada y servicio de llamadas: si no, no se ofrece el botón (la carta queda de solo lectura). */
  available: boolean
  status: CallWaiterStatus
  call: () => Promise<void>
}

export const callCooldownKey = (tableId: number) => `restaurante.callCooldown.table-${tableId}`
const COOLDOWN_EVENT = 'restaurante:callCooldown'

const storage = createSessionStorage()

/** Hasta cuándo (ms) la mesa no puede volver a llamar; 0 si puede. */
function readCooldownUntil(tableId: number | undefined): number {
  if (tableId === undefined) return 0
  const until = Number(storage.get(callCooldownKey(tableId)))
  return Number.isFinite(until) && until > Date.now() ? until : 0
}

export function useCallWaiter(): CallWaiter {
  const table = useOptionalTable()
  const services = useOptionalServices()
  const tableService = services?.tableService
  const tableId = table?.status === 'valid' ? table.tableId : undefined
  const available = tableId !== undefined && tableService !== undefined

  const [until, setUntil] = useState(() => readCooldownUntil(tableId))
  const [state, setState] = useState<'idle' | 'sending' | 'error'>('idle')
  // Dos toques antes de que React vuelva a dibujar verían el mismo `status`: la bandera los distingue.
  const inFlight = useRef(false)

  // Cambia de mesa o de otro botón: se vuelve a leer lo guardado. Al vencer el plazo, el botón se libera solo.
  useEffect(() => {
    const sync = () => setUntil(readCooldownUntil(tableId))
    sync()
    window.addEventListener(COOLDOWN_EVENT, sync)
    return () => window.removeEventListener(COOLDOWN_EVENT, sync)
  }, [tableId])
  useEffect(() => {
    if (until === 0) return
    const timer = setTimeout(() => setUntil(0), Math.max(0, until - Date.now()))
    return () => clearTimeout(timer)
  }, [until])

  const status: CallWaiterStatus = until > 0 ? 'sent' : state
  const call = useCallback(async () => {
    if (tableId === undefined || !tableService || inFlight.current || status === 'sent') return
    inFlight.current = true
    setState('sending')
    try {
      await tableService.callWaiter(tableId)
    } catch {
      setState('error')
      return
    } finally {
      inFlight.current = false
    }
    storage.set(callCooldownKey(tableId), String(Date.now() + CALL_COOLDOWN_MS))
    setState('idle')
    window.dispatchEvent(new Event(COOLDOWN_EVENT))
  }, [tableId, tableService, status])

  return { available, status, call }
}
