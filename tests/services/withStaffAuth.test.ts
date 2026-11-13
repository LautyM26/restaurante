import { describe, expect, it } from 'vitest'
import { ServiceError } from '../../src/services/contracts'
import type { OrderEvent } from '../../src/domain/types'
import { withStaffAuth } from '../../src/services/withStaffAuth'
import { createFakeAuthService, testSession, testUser } from '../fixtures/fakeAuthService'
import { createFakeOrderService } from '../fixtures/fakeOrderService'
import { makeOrder } from '../fixtures/orders'

function setup(initial?: Parameters<typeof createFakeAuthService>[0]) {
  const inner = createFakeOrderService()
  const auth = createFakeAuthService(initial)
  return { inner, auth, wrapped: withStaffAuth(inner, auth) }
}

async function rejection(promise: Promise<unknown>): Promise<ServiceError> {
  try {
    await promise
  } catch (error) {
    expect(error).toBeInstanceOf(ServiceError)
    return error as ServiceError
  }
  throw new Error('Se esperaba un rechazo')
}

describe('operaciones del personal sin sesión (RF1, RF9)', () => {
  it('updateOrderStatus sin token falla con UNAUTHORIZED y no llama al servicio interno', async () => {
    const { inner, auth, wrapped } = setup({ status: 'signedOut' })
    expect((await rejection(wrapped.updateOrderStatus('o1', 'accepted', 'pending'))).code).toBe('UNAUTHORIZED')
    expect(auth.getAccessToken).toHaveBeenCalledTimes(1)
    expect(inner.updateOrderStatus).not.toHaveBeenCalled()
  })

  it('listOrders sin tableIds (lista del personal) también exige sesión', async () => {
    const { inner, wrapped } = setup({ status: 'expired', user: testUser })
    expect((await rejection(wrapped.listOrders({ statuses: ['pending'] }))).code).toBe('UNAUTHORIZED')
    expect(inner.listOrders).not.toHaveBeenCalled()
  })

  it('con sesión, delega con los mismos argumentos y devuelve el resultado', async () => {
    const { inner, wrapped } = setup()
    const order = makeOrder({ status: 'accepted' })
    inner.updateOrderStatus.mockResolvedValueOnce(order)
    inner.orders.push(order)

    expect(await wrapped.updateOrderStatus(order.id, 'accepted', 'pending')).toBe(order)
    expect(inner.updateOrderStatus).toHaveBeenCalledWith(order.id, 'accepted', 'pending')
    expect(await wrapped.listOrders({ since: '2030-01-01T00:00:00.000Z' })).toEqual([order])
  })
})

describe('401 del servidor (RF9)', () => {
  it('UNAUTHORIZED del interno: llama a handleUnauthorized, relanza y NO reintenta', async () => {
    const { inner, auth, wrapped } = setup()
    inner.updateOrderStatus.mockRejectedValue(new ServiceError('UNAUTHORIZED', 'Token vencido'))

    const error = await rejection(wrapped.updateOrderStatus('o1', 'accepted', 'pending'))

    expect(error.code).toBe('UNAUTHORIZED')
    expect(auth.handleUnauthorized).toHaveBeenCalledTimes(1)
    expect(inner.updateOrderStatus).toHaveBeenCalledTimes(1)
  })

  it('otros errores se relanzan sin tocar la sesión', async () => {
    const { inner, auth, wrapped } = setup()
    inner.listOrders.mockRejectedValue(new ServiceError('NETWORK', 'Sin conexión'))

    expect((await rejection(wrapped.listOrders({}))).code).toBe('NETWORK')
    expect(auth.handleUnauthorized).not.toHaveBeenCalled()
  })
})

describe('operaciones del cliente pasan sin token', () => {
  it('listOrders con tableIds, createOrder, getOrders y findByClientRequestId no piden token', async () => {
    const { inner, auth, wrapped } = setup({ status: 'signedOut' })
    const order = makeOrder({ tableId: 4, clientRequestId: 'req-9' })
    inner.orders.push(order)
    inner.createOrder.mockResolvedValueOnce(order)

    expect(await wrapped.listOrders({ tableIds: [4] })).toEqual([order])
    expect(await wrapped.listOrders({ tableIds: [5] })).toEqual([])
    expect(await wrapped.getOrders([order.id])).toEqual([order])
    expect(await wrapped.findByClientRequestId('req-9')).toEqual(order)
    expect(await wrapped.createOrder({ clientRequestId: 'req-9', tableId: 4, items: [], expectedTotalCents: 0 })).toBe(order)
    expect(auth.getAccessToken).not.toHaveBeenCalled()
  })
})

describe('subscribe', () => {
  const created = (tableId: number): OrderEvent => ({ type: 'order.created', order: makeOrder({ tableId }) })

  it('staff: no entrega eventos mientras la sesión está vencida y vuelve a entregar al reingresar', () => {
    const { inner, auth, wrapped } = setup()
    const received: OrderEvent[] = []
    wrapped.subscribe((e) => received.push(e), { kind: 'staff' })

    inner.emit(created(1))
    auth.setState({ status: 'expired', user: testUser })
    inner.emit(created(2))
    auth.setState({ status: 'signedIn', session: testSession })
    inner.emit(created(3))

    expect(received.map((e) => e.order.tableId)).toEqual([1, 3])
  })

  it('staff: sin sesión no entrega nada, y la baja cancela la suscripción interna', () => {
    const { inner, wrapped } = setup({ status: 'signedOut' })
    const received: OrderEvent[] = []
    const unsubscribe = wrapped.subscribe((e) => received.push(e), { kind: 'staff' })
    inner.emit(created(1))
    expect(received).toEqual([])

    unsubscribe()
    expect(inner.subscriptions[0].active).toBe(false)
  })

  it('por mesas: no se filtra por sesión', () => {
    const { inner, wrapped } = setup({ status: 'signedOut' })
    const received: OrderEvent[] = []
    wrapped.subscribe((e) => received.push(e), { kind: 'tables', tableIds: [7] })

    inner.emit(created(7))
    inner.emit(created(8))

    expect(received.map((e) => e.order.tableId)).toEqual([7])
  })
})
