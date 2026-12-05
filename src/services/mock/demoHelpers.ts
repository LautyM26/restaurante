// Ayudas de demostración para la consola del navegador (plan §7.2). SOLO en desarrollo: permiten probar a
// mano cambios de estado (RF39, RF40), de precio (RF46) y de disponibilidad (RF27, RF44) sin el panel de la 002.
//
//   window.__demo.list()                         pedidos guardados
//   window.__demo.setStatus('K7F2', 'preparing') cambia el estado por código o id
//   window.__demo.advance('K7F2')                pasa al siguiente estado del flujo
//   window.__demo.setPrice('flan', 650000)       precio en centavos
//   window.__demo.setAvailable('flan', false)    agota (o repone) un plato
//   window.__demo.reset()                        borra pedidos y cambios de la carta
//
// Panel del personal (Spec 002, plan §7.4), solo si se pasa el `authService`:
//   window.__demo.expireToken()                  el token vence: la próxima acción lo renueva en silencio
//   window.__demo.revokeSession()                la sesión se revoca: la próxima acción muestra "sesión vencida"
//   window.__demo.setConnection('offline')       fuerza 'live' | 'connecting' | 'offline'; null vuelve a seguir al navegador
//   window.__demo.cancelAsCustomer('K7F2')       cancela como el cliente (solo en pending): "Cancelado por el cliente"
//   window.__demo.callWaiter(12)                 llamada de mesa sin abrir la carta (con `tableService`)
import { ORDER_FLOW, isFinal, stepIndex } from '../../domain/orderStatus'
import type { Order, OrderStatus } from '../../domain/types'
import { ServiceError } from '../contracts'
import type { RealtimeStatus, WaiterCall } from '../contracts'
import type { MockAuthService } from './mockAuthService'
import type { MockMenuService } from './mockMenuService'
import type { MockOrderService } from './mockOrderService'
import type { MockRealtimeStatus } from './mockRealtimeStatus'
import type { MockTableService } from './mockTableService'

export interface DemoHelpers {
  list(): Promise<Order[]>
  setStatus(codeOrId: string, status: OrderStatus): Promise<Order>
  advance(codeOrId: string): Promise<Order>
  setPrice(dishId: string, priceCents: number): void
  setAvailable(dishId: string, available: boolean): void
  reset(): Promise<void>
  /** Solo en el panel. */
  expireToken?(): void
  /** Solo en el panel. */
  revokeSession?(): void
  /** Solo en el panel. */
  setConnection?(status: RealtimeStatus | null): void
  /** Solo en el panel. */
  cancelAsCustomer?(codeOrId: string): Promise<Order>
  /** Solo con `tableService`. */
  callWaiter?(tableId: number): Promise<WaiterCall>
}

declare global {
  interface Window {
    __demo?: DemoHelpers
  }
}

interface DemoServices {
  menuService: MockMenuService
  orderService: MockOrderService
  /** Solo en el panel del personal: suma `expireToken` y `revokeSession`. */
  authService?: Pick<MockAuthService, 'expireToken' | 'revokeSession'>
  /** Solo en el panel del personal: suma `setConnection` y `cancelAsCustomer`. */
  realtime?: Pick<MockRealtimeStatus, 'force'>
  /** [P12] Suma `callWaiter` y hace que `reset` borre también las llamadas. */
  tableService?: Pick<MockTableService, 'callWaiter' | 'reset'>
}

export interface InstallOptions {
  /** Por defecto, `import.meta.env.DEV`: en producción no se instala nada. */
  isDev?: boolean
  target?: { __demo?: DemoHelpers }
}

/** Instala `window.__demo` y lo devuelve; fuera de desarrollo no hace nada y devuelve `undefined`. */
export function installDemoHelpers(
  { menuService, orderService, authService, realtime, tableService }: DemoServices,
  { isDev = import.meta.env.DEV, target = window }: InstallOptions = {},
): DemoHelpers | undefined {
  if (!isDev) return undefined

  const find = async (codeOrId: string): Promise<Order> => {
    const key = codeOrId.toUpperCase()
    const order = (await orderService.listOrders({})).find((o) => o.id === codeOrId || o.code === key)
    if (!order) throw new ServiceError('NOT_FOUND', `No hay un pedido con código o id "${codeOrId}"`)
    return order
  }

  const setStatus = async (codeOrId: string, status: OrderStatus) => {
    const order = await find(codeOrId)
    return orderService.updateOrderStatus(order.id, status, order.status)
  }

  const demo: DemoHelpers = {
    list: () => orderService.listOrders({}),
    setStatus,
    async advance(codeOrId) {
      const order = await find(codeOrId)
      const next = ORDER_FLOW[stepIndex(order.status) + 1]
      if (isFinal(order.status) || !next) {
        throw new ServiceError('INVALID_TRANSITION', `El pedido ${order.code} ya está en un estado final (${order.status})`)
      }
      return orderService.updateOrderStatus(order.id, next, order.status)
    },
    setPrice: (dishId, priceCents) => menuService.setPrice(dishId, priceCents),
    setAvailable: (dishId, available) => menuService.setAvailable(dishId, available),
    async reset() {
      orderService.reset()
      menuService.resetOverrides()
      tableService?.reset()
    },
  }
  if (authService) {
    demo.expireToken = () => authService.expireToken()
    demo.revokeSession = () => authService.revokeSession()
  }
  if (realtime) {
    demo.setConnection = (status) => realtime.force(status)
    demo.cancelAsCustomer = async (codeOrId) => {
      const order = await find(codeOrId)
      return orderService.cancelByCustomer(order.id, order.clientRequestId)
    }
  }
  if (tableService) demo.callWaiter = (tableId) => tableService.callWaiter(tableId)
  target.__demo = demo
  return demo
}
