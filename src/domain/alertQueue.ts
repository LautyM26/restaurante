// Cola de alertas del panel: críticas de a una, pila de altas e informativas y ráfagas (RF36-RF37, plan §6). Puro.
import { BURST_MIN, BURST_WINDOW_MS, MAX_VISIBLE_ALERTS } from '../config'
import type { Station } from './board'
import type { AlertDraft } from './alertRules'

export interface AlertItem extends AlertDraft {
  id: number
  /** Hora (ms) de la última vez que se emitió. */
  at: number
}

export interface AlertQueueState {
  /** Críticas en orden de llegada. */
  critical: AlertItem[]
  /** Altas e informativas, de la más vieja a la más nueva. */
  stack: AlertItem[]
  nextId: number
  /** Horas (ms) de los `order.new` recientes, para detectar la ráfaga. */
  recentNew: number[]
}

export type AlertQueueAction =
  | { type: 'push'; draft: AlertDraft; now: number }
  | { type: 'dismiss'; id: number }
  | { type: 'ack'; id: number }
  | { type: 'prune'; isValid: (item: AlertItem) => boolean }
  | { type: 'stationChanged'; station: Station; keep: (item: AlertItem) => boolean }
  | { type: 'clear' }

export const initialAlertQueueState: AlertQueueState = { critical: [], stack: [], nextId: 1, recentNew: [] }

const BURST_KEY = 'order.newBurst'

/** Agrega `item` a la lista; si ya hay una con la misma key, la reemplaza (conserva el id) y la mueve al final. */
function upsert(list: AlertItem[], item: AlertItem): AlertItem[] {
  const existing = list.find((a) => a.key === item.key)
  return [...list.filter((a) => a.key !== item.key), existing ? { ...item, id: existing.id } : item]
}

function push(state: AlertQueueState, draft: AlertDraft, now: number): AlertQueueState {
  const item: AlertItem = { ...draft, id: state.nextId, at: now }
  const base = { ...state, nextId: state.nextId + 1 }
  if (draft.priority === 'critical') {
    const exists = state.critical.some((a) => a.key === draft.key)
    return { ...base, critical: exists ? state.critical.map((a) => (a.key === draft.key ? { ...item, id: a.id } : a)) : [...state.critical, item] }
  }
  if (draft.kind !== 'order.new' || state.stack.some((a) => a.key === draft.key)) return { ...base, stack: upsert(state.stack, item) }

  // Pedido nuevo: se suma a la ráfaga abierta o, al llegar a BURST_MIN dentro de la ventana, abre una.
  const burst = state.stack.find((a) => a.key === BURST_KEY && now - a.at < BURST_WINDOW_MS)
  if (burst) {
    const count = Number(burst.vars.count) + 1
    return { ...base, stack: upsert(state.stack, { ...burst, at: now, vars: { count } }) }
  }
  const recentNew = [...state.recentNew.filter((t) => now - t < BURST_WINDOW_MS), now]
  if (recentNew.length < BURST_MIN) return { ...base, recentNew, stack: upsert(state.stack, item) }
  const rest = state.stack.filter((a) => !(a.kind === 'order.new' && now - a.at < BURST_WINDOW_MS))
  const burstItem: AlertItem = { key: BURST_KEY, kind: 'order.newBurst', priority: 'high', vars: { count: recentNew.length }, id: state.nextId, at: now }
  return { ...base, recentNew: [], stack: upsert(rest, burstItem) }
}

/** Filtra la pila; si no sale nada devuelve el mismo estado, para no provocar renders de más. */
function keepOnly(state: AlertQueueState, keep: (item: AlertItem) => boolean): AlertQueueState {
  const stack = state.stack.filter(keep)
  return stack.length === state.stack.length ? state : { ...state, stack }
}

export function alertQueueReducer(state: AlertQueueState, action: AlertQueueAction): AlertQueueState {
  switch (action.type) {
    case 'push':
      return push(state, action.draft, action.now)
    case 'dismiss':
      return { ...state, stack: state.stack.filter((a) => a.id !== action.id) }
    case 'ack':
      return { ...state, critical: state.critical.filter((a) => a.id !== action.id) }
    case 'prune':
      return keepOnly(state, action.isValid)
    case 'stationChanged':
      return keepOnly(state, action.keep)
    case 'clear':
      return { ...initialAlertQueueState, nextId: state.nextId }
  }
}

export interface VisibleAlerts {
  current?: AlertItem
  /** Posición de la crítica actual (desde 1); 0 de 0 si no hay. */
  criticalPosition: { index: number; total: number }
  /** La más nueva primero. */
  visible: AlertItem[]
  hiddenCount: number
}

export function selectVisible(state: AlertQueueState, max = MAX_VISIBLE_ALERTS): VisibleAlerts {
  const newestFirst = [...state.stack].reverse()
  const visible = newestFirst.slice(0, max)
  return {
    current: state.critical[0],
    criticalPosition: { index: state.critical.length > 0 ? 1 : 0, total: state.critical.length },
    visible,
    hiddenCount: newestFirst.length - visible.length,
  }
}
