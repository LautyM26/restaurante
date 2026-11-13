// Tablero de comandas: columnas por estación, orden, acciones y contadores (plan §6). Puro.
import { isDelayed } from './delay'
import type { Order, OrderStatus } from './types'

export type Station = 'kitchen' | 'floor'
export type ColumnId = 'new' | 'accepted' | 'preparing' | 'ready' | 'inKitchen'
export interface ColumnDef {
  id: ColumnId
  statuses: readonly OrderStatus[]
  /** Tarjeta compacta (sin acciones), como "En cocina" de Salón. */
  compact: boolean
}

export const ACTIVE_STATUSES: readonly OrderStatus[] = ['pending', 'accepted', 'preparing', 'ready']

export const STATION_COLUMNS: Record<Station, readonly ColumnDef[]> = {
  kitchen: [
    { id: 'new', statuses: ['pending'], compact: false },
    { id: 'accepted', statuses: ['accepted'], compact: false },
    { id: 'preparing', statuses: ['preparing'], compact: false },
    { id: 'ready', statuses: ['ready'], compact: false },
  ],
  floor: [
    { id: 'ready', statuses: ['ready'], compact: false },
    { id: 'inKitchen', statuses: ['pending', 'accepted', 'preparing'], compact: true },
  ],
}

const ALL_COLUMNS: readonly ColumnId[] = ['new', 'accepted', 'preparing', 'ready', 'inKitchen']

/** Columna de un estado en la estación, o `null` si no se muestra (estados finales). */
export function columnFor(status: OrderStatus, station: Station): ColumnId | null {
  return STATION_COLUMNS[station].find((c) => c.statuses.includes(status))?.id ?? null
}

/** Hora en que el pedido entró a su estado actual: última entrada del historial; respaldo `updatedAt`. */
export function enteredStatusAt(order: Order): string {
  return order.statusHistory.findLast((h) => h.status === order.status)?.at ?? order.updatedAt
}

/**
 * Reparte las entradas en columnas. Orden: `createdAt` ascendente; en "Listas", por hora de entrada al
 * estado (RF17). `statusOf` permite mostrar una entrada en la columna de otro estado (cancelación sin confirmar).
 */
export function groupBoard<T extends { order: Order }>(
  entries: T[],
  station: Station,
  statusOf: (entry: T) => OrderStatus = (e) => e.order.status,
): Record<ColumnId, T[]> {
  const board = Object.fromEntries(ALL_COLUMNS.map((id) => [id, [] as T[]])) as Record<ColumnId, T[]>
  for (const entry of entries) {
    const column = columnFor(statusOf(entry), station)
    if (column) board[column].push(entry)
  }
  const sortKey = (e: T, column: ColumnId) => Date.parse(column === 'ready' ? enteredStatusAt(e.order) : e.order.createdAt)
  for (const column of ALL_COLUMNS) board[column].sort((a, b) => sortKey(a, column) - sortKey(b, column))
  return board
}

export interface PrimaryAction {
  to: OrderStatus
  label: 'confirm' | 'start' | 'ready' | 'deliver'
  emphasis: 'primary' | 'secondary'
}

const KITCHEN_ACTIONS: Partial<Record<OrderStatus, PrimaryAction>> = {
  pending: { to: 'accepted', label: 'confirm', emphasis: 'primary' },
  accepted: { to: 'preparing', label: 'start', emphasis: 'primary' },
  preparing: { to: 'ready', label: 'ready', emphasis: 'primary' },
  ready: { to: 'delivered', label: 'deliver', emphasis: 'secondary' },
}

/** Acción del botón principal de la tarjeta según estado y estación (P7). */
export function primaryAction(status: OrderStatus, station: Station): PrimaryAction | null {
  if (station === 'kitchen') return KITCHEN_ACTIONS[status] ?? null
  return status === 'ready' ? { to: 'delivered', label: 'deliver', emphasis: 'primary' } : null
}

/** Minutos enteros desde `fromIso`; nunca negativo aunque el reloj del servidor vaya adelantado (CL29). */
export function elapsedMinutes(fromIso: string, nowMs: number): number {
  return Math.max(0, Math.floor((nowMs - Date.parse(fromIso)) / 60_000))
}

export interface BoardCounts {
  new: number
  inProgress: number
  ready: number
  inKitchen: number
  delayed: number
}

/** Cifras del resumen: cuentan solo lo que la estación muestra; las demoradas siguen `isDelayed` (RF48). */
export function boardCounts(orders: Order[], station: Station, nowMs: number): BoardCounts {
  const counts: BoardCounts = { new: 0, inProgress: 0, ready: 0, inKitchen: 0, delayed: 0 }
  for (const order of orders) {
    const column = columnFor(order.status, station)
    if (column === 'new') counts.new++
    else if (column === 'accepted' || column === 'preparing') counts.inProgress++
    else if (column === 'ready') counts.ready++
    else if (column === 'inKitchen') counts.inKitchen++
    if (isDelayed(order, nowMs)) counts.delayed++
  }
  return counts
}

/** Número del título de la pestaña: nuevas sin confirmar (Cocina) o listas sin entregar (Salón) (RF41). */
export function titleCount(orders: Order[], station: Station): number {
  const status: OrderStatus = station === 'kitchen' ? 'pending' : 'ready'
  return orders.filter((o) => o.status === status).length
}
