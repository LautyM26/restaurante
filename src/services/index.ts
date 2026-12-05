// ÚNICO punto donde se elige la implementación de los servicios (RNF4). Hoy: el mock con localStorage y
// BroadcastChannel. Con el backend real, solo cambia este archivo (más el adaptador REST + WebSocket de §7.3-§7.4).
import type { PanelServices, Services } from './contracts'
import { createMockAuthService } from './mock/mockAuthService'
import type { MockAuthService } from './mock/mockAuthService'
import { createMockMenuService } from './mock/mockMenuService'
import type { MockMenuService } from './mock/mockMenuService'
import { createMockOrderService } from './mock/mockOrderService'
import { createMockRealtimeStatus } from './mock/mockRealtimeStatus'
import { createMockTableService } from './mock/mockTableService'
import type { MockTableService } from './mock/mockTableService'
import type { MockRealtimeStatus } from './mock/mockRealtimeStatus'
import type { ChannelFactory, MockOrderService } from './mock/mockOrderService'
import { createLocalStorage } from './storage'
import type { SafeStorage } from './storage'
import { withStaffAuth } from './withStaffAuth'

export interface MockConfig {
  latencyMs: number
  autoAdvance: boolean
}

export interface MockServices extends Services {
  menuService: MockMenuService
  orderService: MockOrderService
  tableService: MockTableService
}

const DEFAULT_LATENCY_MS = 400

/** Lee `VITE_MOCK_LATENCY_MS` (entero >= 0) y `VITE_MOCK_AUTO_ADVANCE` (solo "true" lo activa). */
export function readMockConfig(env: Record<string, unknown>): MockConfig {
  const latency = env.VITE_MOCK_LATENCY_MS
  return {
    latencyMs: typeof latency === 'string' && /^\d+$/.test(latency) ? Number(latency) : DEFAULT_LATENCY_MS,
    autoAdvance: env.VITE_MOCK_AUTO_ADVANCE === 'true',
  }
}

/** Arma los servicios simulados; `storage` y `channelFactory` se pueden inyectar (tests). */
export function buildMockServices(
  config: MockConfig,
  deps: { storage?: SafeStorage; channelFactory?: ChannelFactory } = {},
): MockServices {
  const storage = deps.storage ?? createLocalStorage()
  const menuService = createMockMenuService({ storage, latencyMs: config.latencyMs })
  // El pedido consulta la carta por dentro: con una carta sin latencia propia, cada llamada espera una sola vez.
  const instantMenu = createMockMenuService({ storage, latencyMs: 0 })
  const orderService = createMockOrderService({
    storage,
    latencyMs: config.latencyMs,
    autoAdvance: config.autoAdvance,
    menuService: instantMenu,
    ...(deps.channelFactory ? { channelFactory: deps.channelFactory } : {}),
  })
  const tableService = createMockTableService({
    storage,
    latencyMs: config.latencyMs,
    ...(deps.channelFactory ? { channelFactory: deps.channelFactory } : {}),
  })
  return { menuService, orderService, tableService }
}

let instance: MockServices | undefined

/**
 * Servicios de la aplicación. Una sola instancia por página: `main.tsx` (ayudas de demo) y la interfaz
 * deben compartirla para que los avisos locales y los temporizadores sean los mismos.
 */
export function createServices(): MockServices {
  instance ??= buildMockServices(readMockConfig(import.meta.env))
  return instance
}

export interface MockPanelServices extends PanelServices {
  authService: MockAuthService
  realtime: MockRealtimeStatus
  /** Los servicios sin envolver, para las ayudas de demo (que editan la carta y los pedidos sin sesión). */
  raw: MockServices
}

let panelInstance: MockPanelServices | undefined

/**
 * Servicios del panel del personal. Una sola instancia por página, sobre los mismos `createServices()`
 * (mismo storage y canal que la carta): un pedido de la carta aparece en el panel. Los pedidos se envuelven
 * con `withStaffAuth`: ninguna operación del personal sale sin sesión.
 */
export function createPanelServices(): MockPanelServices {
  if (!panelInstance) {
    const raw = createServices()
    const authService = createMockAuthService({ latencyMs: readMockConfig(import.meta.env).latencyMs })
    panelInstance = {
      raw,
      authService,
      realtime: createMockRealtimeStatus(),
      orderService: withStaffAuth(raw.orderService, authService),
      tableService: raw.tableService,
    }
  }
  return panelInstance
}
