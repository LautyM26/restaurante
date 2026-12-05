// Decorador de OrderService para el personal (plan §7.2, RF1, RF9): ninguna operación del personal sale sin
// sesión. Con el backend real el adaptador HTTP agrega `Authorization: Bearer`; esto queda como defensa en profundidad.
import type { AuthService, OrderService } from './contracts'
import { ServiceError } from './contracts'

export function withStaffAuth(orderService: OrderService, authService: AuthService): OrderService {
  /** Corre una operación del personal con sesión; un 401 renueva una vez y se relanza SIN reintentar (RF9). */
  const asStaff = async <T>(operation: () => Promise<T>): Promise<T> => {
    const token = await authService.getAccessToken()
    if (token === null) throw new ServiceError('UNAUTHORIZED', 'No hay una sesión activa')
    try {
      return await operation()
    } catch (error) {
      if (error instanceof ServiceError && error.code === 'UNAUTHORIZED') await authService.handleUnauthorized()
      throw error
    }
  }

  return {
    ...orderService,
    updateOrderStatus: (id, status, expectedStatus) =>
      asStaff(() => orderService.updateOrderStatus(id, status, expectedStatus)),
    // Con `tableIds` es la consulta del cliente sobre sus mesas; sin ellas es la lista del personal.
    listOrders: (filter) => (filter.tableIds ? orderService.listOrders(filter) : asStaff(() => orderService.listOrders(filter))),
    // Solo la suscripción del personal depende de la sesión (R8.4 del backend replicado en el cliente).
    subscribe: (listener, filter) =>
      filter.kind === 'staff'
        ? orderService.subscribe((event) => authService.getState().status === 'signedIn' && listener(event), filter)
        : orderService.subscribe(listener, filter),
  }
}
