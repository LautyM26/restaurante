// Constructor de pedidos para el tablero: el historial de estados es coherente con el estado actual.
import { ORDER_FLOW } from '../../src/domain/orderStatus'
import type { Order, OrderStatus } from '../../src/domain/types'
import { makeOrder } from './orders'

const MINUTE_MS = 60_000

/**
 * Pedido en el estado `status` con un historial que lo recorre paso a paso (un minuto por paso, desde
 * `createdAt`). `enteredAt` fija cuándo entró al estado actual; `updatedAt` es esa misma hora.
 * Cualquier otro campo de `Order` se puede reemplazar.
 */
export function makeBoardOrder(
  status: OrderStatus,
  overrides: Partial<Order> & { enteredAt?: string } = {},
): Order {
  const { enteredAt, ...rest } = overrides
  const createdAt = rest.createdAt ?? makeOrder().createdAt
  const steps: OrderStatus[] = status === 'cancelled' ? ['pending', 'cancelled'] : ORDER_FLOW.slice(0, ORDER_FLOW.indexOf(status) + 1)
  const statusHistory = steps.map((step, i) => ({ status: step, at: new Date(Date.parse(createdAt) + i * MINUTE_MS).toISOString() }))
  if (enteredAt) statusHistory[statusHistory.length - 1].at = enteredAt
  return makeOrder({ status, createdAt, statusHistory, updatedAt: statusHistory[statusHistory.length - 1].at, ...rest })
}
