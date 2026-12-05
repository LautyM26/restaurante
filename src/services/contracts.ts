// Contratos de la capa de servicios (plan §7.1). Las pantallas dependen SOLO de este archivo (RNF4).
// Independiente del transporte (RNF10): aquí no hay canales, sockets, sobres ni estados de conexión.
import type {
  CreateOrderInput,
  LineIssueReason,
  Menu,
  Order,
  OrderEvent,
  OrderStatus,
} from '../domain/types'

export type ServiceErrorCode =
  | 'NETWORK'
  | 'SERVER'
  | 'NOT_FOUND'
  | 'VALIDATION'
  | 'INVALID_TABLE'
  | 'LINES_REJECTED'
  | 'PRICE_CHANGED'
  | 'IDEMPOTENCY_CONFLICT'
  | 'INVALID_TRANSITION'
  | 'STATUS_CONFLICT'
  // Autenticación del personal (Spec 002, plan §7.1)
  | 'UNAUTHORIZED'
  | 'INVALID_CREDENTIALS'
  | 'RATE_LIMITED'

export interface ServiceErrorDetails {
  /** LINES_REJECTED: cada línea rechazada con su motivo. */
  lines?: { lineId: string; dishId: string; reason: LineIssueReason; optionId?: string; groupId?: string }[]
  /** PRICE_CHANGED: total vigente y precio unitario vigente de cada línea (el cliente compara con lo que vio). */
  totalCents?: number
  priceLines?: { lineId: string; unitPriceCents: number }[]
  /** STATUS_CONFLICT: el pedido tal como está ahora. */
  order?: Order
  /** RATE_LIMITED: segundos hasta poder volver a intentar el ingreso. */
  retryAfterSec?: number
}

/** Error tipado de los servicios; la interfaz lo traduce a mensajes (plan §7.1). */
export class ServiceError extends Error {
  // Campos declarados a mano: `erasableSyntaxOnly` no admite propiedades de parámetro.
  code: ServiceErrorCode
  details?: ServiceErrorDetails

  constructor(code: ServiceErrorCode, message: string, details?: ServiceErrorDetails) {
    super(message)
    this.name = 'ServiceError'
    this.code = code
    this.details = details
  }
}

/** Qué pedidos quiere recibir un suscriptor: los de unas mesas, o todos (panel del personal, Spec 002). */
export type SubscriptionFilter = { kind: 'tables'; tableIds: number[] } | { kind: 'staff' }

export interface MenuService {
  getMenu(): Promise<Menu>
  /** `null` si la mesa no existe. */
  getTable(tableId: number): Promise<{ id: number } | null>
}

export interface OrderService {
  createOrder(input: CreateOrderInput): Promise<Order>
  /** Resuelve un intento de resultado desconocido (RF26): `null` si nunca se registró. */
  findByClientRequestId(clientRequestId: string): Promise<Order | null>
  /** Omite los pedidos inexistentes. */
  getOrders(ids: string[]): Promise<Order[]>
  /** `since`: solo pedidos cuyo `updatedAt` es posterior (re-sincronización y Spec 002). */
  listOrders(filter: { tableIds?: number[]; statuses?: OrderStatus[]; since?: string }): Promise<Order[]>
  /** Solo la Spec 002 cambia estados; el cliente no. */
  updateOrderStatus(id: string, status: OrderStatus, expectedStatus: OrderStatus): Promise<Order>
  /** Devuelve la función para cancelar la suscripción. */
  subscribe(listener: (event: OrderEvent) => void, filter: SubscriptionFilter): () => void
}

export interface Services {
  menuService: MenuService
  orderService: OrderService
  /** [P12] Llamadas de mesa; la carta lo usa para "Llamar al mozo". Opcional: sin él el botón no aparece. */
  tableService?: TableService
}

/** Persona del personal que ingresó al panel (Spec 002, plan §7.1). */
export interface StaffUser {
  id: string
  name: string
  email: string
  restaurant: { slug: string; name: string }
}

/** Sesión del personal tal como la ve la interfaz: SIN token (solo vive dentro de `AuthService`, plan §15.1). */
export interface StaffSession {
  user: StaffUser
  expiresAt: string
}

export type AuthState =
  | { status: 'restoring' }
  | { status: 'signedOut' }
  | { status: 'signedIn'; session: StaffSession }
  | { status: 'expired'; user: StaffUser }

export interface AuthService {
  getState(): AuthState
  subscribe(listener: (state: AuthState) => void): () => void
  /** Al abrir el panel: recupera la sesión con lo que haya guardado (cookie de renovación en el real). */
  restore(): Promise<AuthState>
  /** Rechaza con INVALID_CREDENTIALS | RATE_LIMITED | NETWORK | SERVER. */
  login(email: string, password: string): Promise<StaffSession>
  /** Siempre limpia lo local, aunque falle la red. */
  logout(): Promise<void>
  /** SOLO para adaptadores y `withStaffAuth`. Renueva si vence en menos de 60 s; `null` si la sesión no es renovable. */
  getAccessToken(): Promise<string | null>
  /** El servidor respondió 401: intenta renovar una vez; `false` deja el estado en 'expired'. */
  handleUnauthorized(): Promise<boolean>
}

/** Estado de la conexión en tiempo real, tal como lo ve la interfaz (RNF8): no sabe de sockets. */
export type RealtimeStatus = 'live' | 'connecting' | 'offline'

export interface RealtimeStatusService {
  getStatus(): RealtimeStatus
  subscribe(listener: (status: RealtimeStatus) => void): () => void
  /** Hora del servidor menos hora local, en ms (0 si no se conoce). CL29 */
  serverOffsetMs(): number
}

/** Una llamada de mesa abierta (Spec 002 [P12], plan §7.1). Hay una sola abierta por mesa. */
export interface WaiterCall {
  callId: string
  tableId: number
  /** Hora de la última llamada (ISO). */
  at: string
}

export type TableEvent =
  | { type: 'table.waiter_called'; callId: string; tableId: number; at: string }
  | { type: 'table.call_resolved'; callId: string; tableId: number; at: string }

/**
 * Servicio aparte del de pedidos para que ese contrato no cambie (RNF9). El adaptador WebSocket real comparte una
 * sola conexión: los `order.*` van a OrderService, los `table.*` a TableService y los tipos desconocidos se ignoran.
 */
export interface TableService {
  /** Si la mesa ya tiene una llamada abierta, devuelve esa con `at` actualizado (RF57). */
  callWaiter(tableId: number): Promise<WaiterCall>
  /** Solo personal. */
  listOpenCalls(): Promise<WaiterCall[]>
  /** Solo personal: la atiende y la quita en todos los dispositivos (RF56). */
  resolveCall(callId: string): Promise<WaiterCall>
  subscribe(listener: (event: TableEvent) => void, filter: SubscriptionFilter): () => void
}

/** Lo que usa el panel del personal (Spec 002). */
export interface PanelServices {
  /** Ya envuelto con `withStaffAuth`: ninguna operación del personal sale sin sesión. */
  orderService: OrderService
  authService: AuthService
  realtime: RealtimeStatusService
  /** [P12] Llamadas de mesa; sin él el panel no muestra la franja de llamadas. */
  tableService?: TableService
}
