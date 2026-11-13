// Ciclo de vida del pedido y reglas de cambio de estado (RF37, spec §3.1-§3.2, CL24, CL35).
import type { Order, OrderStatus } from './types'

/** Camino normal del pedido, en orden. */
export const ORDER_FLOW: readonly OrderStatus[] = ['pending', 'accepted', 'preparing', 'ready', 'delivered']
/** Estados finales: no admiten más transiciones. */
export const FINAL_STATUSES: readonly OrderStatus[] = ['delivered', 'cancelled']

export function isFinal(status: OrderStatus): boolean {
  return FINAL_STATUSES.includes(status)
}

/** Posición en el flujo normal (para la línea de tiempo); `cancelled` no está en el flujo y da -1. */
export function stepIndex(status: OrderStatus): number {
  return ORDER_FLOW.indexOf(status)
}

/** Paso anterior del flujo para "Deshacer" [P9]; `null` desde `pending` y desde los estados finales. */
export function previousStep(status: OrderStatus): OrderStatus | null {
  const index = stepIndex(status)
  return index > 0 && !isFinal(status) ? ORDER_FLOW[index - 1] : null
}

/** Opciones de la regla de transición; por defecto no se retrocede (la 001 no cambia). */
export interface TransitionOptions {
  allowStepBack?: boolean
}

/** Se puede pasar al siguiente estado del flujo, o a `cancelled` desde cualquier estado no final. Con `allowStepBack`, también un paso atrás [P9]. */
export function canTransition(from: OrderStatus, to: OrderStatus, opts: TransitionOptions = {}): boolean {
  if (from === to || isFinal(from)) return false
  if (to === 'cancelled') return true
  if (opts.allowStepBack && to === previousStep(from)) return true
  return stepIndex(to) === stepIndex(from) + 1
}

export type TransitionResult =
  | { kind: 'applied'; order: Order }
  | { kind: 'noop' }
  | { kind: 'conflict'; current: Order }
  | { kind: 'invalid' }

/**
 * Aplica un cambio de estado pedido por el personal.
 * `noop`: el pedido ya está en `to` (se ignora, sin aviso). `conflict`: quien lo pide veía otro
 * estado (`expectedStatus`) y se devuelve el pedido actual. `invalid`: transición no permitida.
 */
export function applyTransition(
  order: Order,
  to: OrderStatus,
  expectedStatus: OrderStatus,
  nowIso: string,
  opts?: TransitionOptions,
): TransitionResult {
  if (order.status === to) return { kind: 'noop' }
  if (order.status !== expectedStatus) return { kind: 'conflict', current: order }
  if (!canTransition(order.status, to, opts)) return { kind: 'invalid' }
  return {
    kind: 'applied',
    order: {
      ...order,
      status: to,
      updatedAt: nowIso,
      statusHistory: [...order.statusHistory, { status: to, at: nowIso }],
    },
  }
}
