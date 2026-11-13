// Reglas de tiempo de la sesión del personal (RF7, plan §6). Puro: recibe la hora como parámetro.
import { SESSION_REFRESH_LEAD_MS } from '../config'

/** Hay que renovar el token cuando faltan `leadMs` o menos para el vencimiento (o ya venció). */
export function needsRefresh(expiresAtIso: string, nowMs: number, leadMs = SESSION_REFRESH_LEAD_MS): boolean {
  return Date.parse(expiresAtIso) - nowMs <= leadMs
}

/** El token venció en el instante exacto de `expiresAt`. */
export function isExpired(expiresAtIso: string, nowMs: number): boolean {
  return nowMs >= Date.parse(expiresAtIso)
}
