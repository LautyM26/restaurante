// Reglas de alertas del panel: qué avisa cada cambio y con qué prioridad (spec §3.4, plan §6). Puro.
import type { Station } from './board'
import { stepIndex } from './orderStatus'
import type { Order, OrderStatus } from './types'

export type AlertPriority = 'critical' | 'high' | 'info'
export type SoundCue = 'new' | 'ready' | 'cancelled' | 'delayed' | 'call' | 'connection'
export type AlertKind =
  | 'order.new'
  | 'order.newBurst'
  | 'order.ready'
  | 'order.cancelled'
  | 'order.delayed'
  | 'order.steppedBack'
  | 'order.noLongerActive'
  | 'move.conflict'
  | 'move.invalid'
  | 'move.failed'
  | 'move.undo'
  | 'sync.summary'
  | 'table.call'

/** `live`: evento en vivo; `resync`: carga o resincronización; `self`: acción hecha desde este dispositivo. */
export type ChangeOrigin = 'live' | 'resync' | 'self'
export type BoardChange = { type: 'created'; order: Order } | { type: 'status'; order: Order; previous: OrderStatus }

export interface AlertDraft {
  /** Clave de deduplicación, por ejemplo 'order.new:<id>'. */
  key: string
  kind: AlertKind
  priority: AlertPriority
  sound?: SoundCue
  orderId?: string
  /** Datos para el texto: code, table, count, previous... */
  vars: Record<string, string | number>
  /** La alerta queda obsoleta si la comanda ya no está en ese estado (RF40). */
  validWhile?: { orderId: string; status: OrderStatus }
  /** Duración propia; por defecto según la prioridad. */
  ttlMs?: number
  /** Lo que hace el botón de la alerta ("Reintentar", "Deshacer"); la interfaz lo ofrece si existe. */
  action?: () => void
}

/** Cancelar una comanda en esta etapa exige confirmación explícita (RF35). */
export function needsCancelAck(previous: OrderStatus, station: Station): boolean {
  return station === 'kitchen' ? previous === 'accepted' || previous === 'preparing' : previous === 'ready'
}

/** Pasar a un estado anterior del flujo (no cuenta cancelar). */
export function isStepBack(previous: OrderStatus, next: OrderStatus): boolean {
  return stepIndex(next) >= 0 && stepIndex(previous) >= 0 && stepIndex(next) < stepIndex(previous)
}

const orderVars = (order: Order) => ({ code: order.code, table: order.tableId })

function cancelledAlert(order: Order, previous: OrderStatus, station: Station): AlertDraft {
  const critical = needsCancelAck(previous, station)
  const loud = critical || station === 'kitchen'
  return {
    key: `order.cancelled:${order.id}`,
    kind: 'order.cancelled',
    priority: critical ? 'critical' : loud ? 'high' : 'info',
    ...(loud && { sound: 'cancelled' as const }),
    orderId: order.id,
    vars: { ...orderVars(order), previous },
  }
}

/** Alertas de un cambio de pedido para la estación (tabla spec §3.4). Lo propio y las cargas no alertan. */
export function alertsForChange(change: BoardChange, ctx: { station: Station; origin: ChangeOrigin }): AlertDraft[] {
  if (ctx.origin !== 'live') return []
  const { order } = change
  if (change.type === 'created') {
    if (ctx.station !== 'kitchen') return []
    const count = order.items.reduce((sum, item) => sum + item.quantity, 0)
    return [
      {
        key: `order.new:${order.id}`,
        kind: 'order.new',
        priority: 'high',
        sound: 'new',
        orderId: order.id,
        vars: { ...orderVars(order), count },
        validWhile: { orderId: order.id, status: 'pending' },
      },
    ]
  }
  if (order.status === 'cancelled') return [cancelledAlert(order, change.previous, ctx.station)]
  if (isStepBack(change.previous, order.status)) {
    return [{ key: `order.steppedBack:${order.id}`, kind: 'order.steppedBack', priority: 'info', orderId: order.id, vars: { ...orderVars(order), status: order.status, previous: change.previous } }]
  }
  if (order.status === 'ready') {
    const floor = ctx.station === 'floor'
    return [
      {
        key: `order.ready:${order.id}`,
        kind: 'order.ready',
        priority: floor ? 'high' : 'info',
        ...(floor && { sound: 'ready' as const }),
        orderId: order.id,
        vars: orderVars(order),
        validWhile: { orderId: order.id, status: 'ready' },
      },
    ]
  }
  return []
}

/** Resincronización (RF52): un resumen de los pedidos nuevos y las cancelaciones críticas una por una. */
export function alertsForResync(changes: BoardChange[], station: Station): AlertDraft[] {
  if (changes.length === 0) return []
  const created = changes.filter((c) => c.type === 'created').length
  const summary = staticAlert('sync.summary', station, { count: created }, 'sync.summary')!
  const criticals = changes
    .flatMap((c) => alertsForChange(c, { station, origin: 'live' }))
    .filter((a) => a.priority === 'critical')
  return [summary, ...criticals]
}

/** Aviso de demora, una sola vez por pedido (RF48): alta en Cocina, informativa en Salón. */
export function alertForDelay(order: Order, station: Station): AlertDraft {
  const kitchen = station === 'kitchen'
  return {
    key: `order.delayed:${order.id}`,
    kind: 'order.delayed',
    priority: kitchen ? 'high' : 'info',
    ...(kitchen && { sound: 'delayed' as const }),
    orderId: order.id,
    vars: orderVars(order),
    validWhile: { orderId: order.id, status: 'pending' },
  }
}

type Policy = { priority: AlertPriority; sound?: SoundCue }
// Filas de la tabla §3.4 que no salen de un cambio de pedido; `null` = esa estación no ve la alerta.
const STATIC_POLICY: Partial<Record<AlertKind, Record<Station, Policy | null>>> = {
  'table.call': { kitchen: null, floor: { priority: 'high', sound: 'call' } },
  'move.conflict': { kitchen: { priority: 'info' }, floor: { priority: 'info' } },
  'move.invalid': { kitchen: { priority: 'info' }, floor: { priority: 'info' } },
  'move.failed': { kitchen: { priority: 'high' }, floor: { priority: 'high' } },
  'move.undo': { kitchen: { priority: 'info' }, floor: { priority: 'info' } },
  'order.noLongerActive': { kitchen: { priority: 'info' }, floor: { priority: 'info' } },
  'sync.summary': { kitchen: { priority: 'info' }, floor: { priority: 'info' } },
}

/** Alerta de las filas que no dependen de un cambio de pedido; `null` si la estación no la muestra. */
export function staticAlert(kind: AlertKind, station: Station, vars: AlertDraft['vars'], key?: string): AlertDraft | null {
  const policy = STATIC_POLICY[kind]?.[station]
  if (!policy) return null
  return { key: key ?? `${kind}:${vars.code ?? vars.table ?? ''}`, kind, ...policy, vars }
}
