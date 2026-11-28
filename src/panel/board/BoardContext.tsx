// Estado del tablero del panel (plan §5.3-§5.4, §5.7-§5.8): carga, tiempo real, movimientos optimistas, conflictos,
// demora y resincronización. Sin librería de estado: un `Map` en una ref (fuente de verdad síncrona, para que dos
// toques seguidos o un eco antes de la respuesta vean lo mismo) y un contador que fuerza el render.
//
// Consistencia (misma receta que MyOrdersProvider, RNF10): se suscribe ANTES de pedir las comandas y guarda en un
// buffer lo que llega mientras carga; todo pasa por `mergeOrder` (gana el `updatedAt` más nuevo). Los pedidos que
// llegan a un estado final se CONSERVAN dentro del mapa (sin mostrarse): así una respuesta vieja de la carga no
// vuelve a meter en el tablero una comanda que ya se entregó.
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { NOW_TICK_MS, RESYNC_OVERLAP_MS, SELF_ECHO_TTL_MS, UNDO_MS } from '../../config'
import { alertForDelay, alertsForChange, alertsForResync, isStepBack, needsCancelAck, staticAlert } from '../../domain/alertRules'
import type { AlertDraft, BoardChange } from '../../domain/alertRules'
import { ACTIVE_STATUSES, boardCounts } from '../../domain/board'
import type { BoardCounts, Station } from '../../domain/board'
import { isDelayed } from '../../domain/delay'
import { mergeOrder } from '../../domain/orderMerge'
import { isFinal } from '../../domain/orderStatus'
import type { Order, OrderEvent, OrderStatus } from '../../domain/types'
import { ServiceError } from '../../services/contracts'
import type { RealtimeStatus } from '../../services/contracts'
import { usePanelServices } from '../../services/PanelServicesContext'
import { useNow } from '../../state/useNow'
import { useOptionalAlerts } from '../alerts/AlertsContext'

/** Una comanda tal como la muestra el tablero. */
export interface BoardItem {
  order: Order
  /** Estado mostrado: el del movimiento en curso (optimista) o, si no hay, el del servidor. */
  status: OrderStatus
  /** Hay un movimiento esperando la respuesta del servidor. */
  moving: boolean
  /** Cancelada en una etapa que exige confirmación: se muestra con sello hasta `acknowledgeCancel` (RF35). */
  cancelAck?: 'pending'
  /** Estado en que estaba cuando se canceló (decide la columna del sello). */
  cancelledFrom?: OrderStatus
}

export interface BoardApi {
  status: 'loading' | 'ready' | 'error'
  items: BoardItem[]
  counts: BoardCounts
  /** Hora del tablero en ms (reloj local + desfase del servidor); se refresca cada `NOW_TICK_MS`. */
  now: number
  connection: RealtimeStatus
  /** Sesión vencida: el tablero se ve pero no recibe eventos ni admite acciones (RF7). */
  frozen: boolean
  /** Última vez que los datos se confirmaron con el servidor (ms), o `null` antes de la primera carga. */
  lastUpdatedAt: number | null
  /** Mueve una comanda de estado con respuesta inmediata y reversión si falla (RF23, RF29). */
  move: (id: string, to: OrderStatus) => Promise<void>
  /** "Entendido" sobre una cancelación con sello (RF35). */
  acknowledgeCancel: (id: string) => void
  /** Vuelve a cargar el tablero tras un error. */
  reload: () => void
  /** Último pedido de llevar la vista a una tarjeta (RF39); `nonce` cambia aunque se pida el mismo id dos veces. */
  focusRequest: FocusRequest | null
  /** Pide llevar la vista a la tarjeta (cambia de columna en celular), enfocarla y resaltarla ("Ver", RF39). */
  focusOrder: (id: string) => void
  /** Envía alertas a la cola (por ejemplo, "esa comanda ya no está activa", CL27). */
  pushAlerts: (drafts: AlertDraft[]) => void
}

export interface FocusRequest {
  id: string
  nonce: number
}

interface Entry {
  order: Order
  cancelAck?: 'pending'
  cancelledFrom?: OrderStatus
}

/** Cómo leer un pedido entrante cuando el tablero todavía no lo conocía o llegó de este mismo dispositivo. */
interface IngestHint {
  /** Es un pedido nuevo (evento `order.created` o resincronización). */
  created?: boolean
  /** Estado anterior que informa el evento. */
  previous?: OrderStatus
  /** Lo hizo este dispositivo: una cancelación propia no pide confirmación. */
  self?: boolean
}

/** Estados a los que se avanza con "Deshacer" disponible [P9]. */
const UNDO_TARGETS: readonly OrderStatus[] = ['accepted', 'preparing', 'ready']

const BoardContext = createContext<BoardApi | null>(null)

export function BoardProvider({
  station,
  pushAlerts,
  children,
}: {
  station: Station
  /** Recibe las alertas del tablero; por defecto, la cola del `AlertsProvider` que lo envuelve (si hay). */
  pushAlerts?: (drafts: AlertDraft[]) => void
  children: ReactNode
}) {
  const { orderService, authService, realtime } = usePanelServices()
  const auth = useSyncExternalStore(authService.subscribe, authService.getState)
  const connection = useSyncExternalStore(realtime.subscribe, realtime.getStatus)
  const frozen = auth.status !== 'signedIn'
  const now = useNow(NOW_TICK_MS) + realtime.serverOffsetMs()

  const [status, setStatus] = useState<BoardApi['status']>('loading')
  const [attempt, setAttempt] = useState(0)
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null)
  const [version, bump] = useReducer((n: number) => n + 1, 0)
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null)

  // Lo vigente para los callbacks de servicio, que viven más que un render.
  const alerts = useOptionalAlerts()
  const stationRef = useRef(station)
  const pushRef = useRef(pushAlerts ?? alerts?.push)
  useEffect(() => {
    stationRef.current = station
    pushRef.current = pushAlerts ?? alerts?.push
  })
  const entries = useRef(new Map<string, Entry>())
  const pendingMoves = useRef(new Map<string, { from: OrderStatus; to: OrderStatus }>())
  /** `${id}:${estado}` → hasta cuándo se reconoce como eco propio (RF40). */
  const selfMoves = useRef(new Map<string, number>())
  const delayAlerted = useRef(new Set<string>())
  const lastSeen = useRef(0)
  const loaded = useRef(false)
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const push = useCallback((drafts: AlertDraft[]) => {
    if (drafts.length > 0) pushRef.current?.(drafts)
  }, [])

  /** Incorpora un pedido (CL26): devuelve el cambio real, o `null` si era viejo, igual o de un estado que no se muestra. */
  const ingest = useCallback((incoming: Order, hint: IngestHint = {}): BoardChange | null => {
    const previous = entries.current.get(incoming.id)
    const merged = mergeOrder(previous?.order, incoming)
    if (previous && merged === previous.order) return null
    lastSeen.current = Math.max(lastSeen.current, Date.parse(merged.updatedAt))

    const entry: Entry = { order: merged }
    if (previous?.cancelAck) Object.assign(entry, { cancelAck: previous.cancelAck, cancelledFrom: previous.cancelledFrom })
    if (
      previous &&
      !hint.self &&
      merged.status === 'cancelled' &&
      previous.order.status !== 'cancelled' &&
      needsCancelAck(previous.order.status, stationRef.current)
    ) {
      Object.assign(entry, { cancelAck: 'pending', cancelledFrom: previous.order.status })
    }
    entries.current.set(merged.id, entry)

    if (!previous) {
      if (isFinal(merged.status)) return null
      return hint.created ? { type: 'created', order: merged } : { type: 'status', order: merged, previous: hint.previous ?? merged.status }
    }
    return previous.order.status === merged.status ? null : { type: 'status', order: merged, previous: previous.order.status }
  }, [])

  const markUpdated = useCallback(() => {
    if (mounted.current) setLastUpdatedAt(Date.now())
  }, [])

  /** Las comandas ya demoradas al llegar no vuelven a avisar (RF48). */
  const rememberDelayed = useCallback(
    (orders: Iterable<Order>) => {
      const nowMs = Date.now() + realtime.serverOffsetMs()
      for (const order of orders) if (isDelayed(order, nowMs)) delayAlerted.current.add(order.id)
    },
    [realtime],
  )

  /** Un evento en vivo: se aplica y alerta según la estación, salvo el eco de un movimiento propio (RF40). */
  const onEvent = useCallback(
    (event: OrderEvent) => {
      const { order } = event
      const self = (selfMoves.current.get(`${order.id}:${order.status}`) ?? 0) > Date.now()
      const change = ingest(order, event.type === 'order.created' ? { created: true, self } : { previous: event.previousStatus, self })
      markUpdated()
      bump()
      if (change) push(alertsForChange(change, { station: stationRef.current, origin: self ? 'self' : 'live' }))
    },
    [ingest, markUpdated, push],
  )

  // 1) Suscribir PRIMERO, con buffer. 2) Cargar solo los estados activos. 3) Aplicar el buffer y seguir en vivo.
  useEffect(() => {
    let active = true
    loaded.current = false
    const buffer: OrderEvent[] = []
    const unsubscribe = orderService.subscribe(
      (event) => {
        if (!active || authService.getState().status !== 'signedIn') return // congelado (RF7)
        if (loaded.current) onEvent(event)
        else buffer.push(event)
      },
      { kind: 'staff' },
    )
    orderService.listOrders({ statuses: [...ACTIVE_STATUSES] }).then(
      (list) => {
        if (!active) return
        for (const order of list) ingest(order)
        rememberDelayed(list)
        // Lo que llegó durante la carga cuenta como resincronización: resumen y críticas, nada individual (CL42).
        const changes: BoardChange[] = []
        for (const event of buffer.splice(0)) {
          const change = ingest(event.order, event.type === 'order.created' ? { created: true } : { previous: event.previousStatus })
          if (change) changes.push(change)
          rememberDelayed([event.order])
        }
        loaded.current = true
        setStatus('ready')
        setLastUpdatedAt(Date.now())
        bump()
        push(alertsForResync(changes, stationRef.current))
      },
      () => {
        if (!active) return
        unsubscribe()
        setStatus('error')
      },
    )
    return () => {
      active = false
      loaded.current = false
      unsubscribe()
    }
  }, [orderService, authService, attempt, ingest, onEvent, push, rememberDelayed])

  const reload = useCallback(() => {
    setStatus('loading')
    setAttempt((n) => n + 1)
  }, [])

  /** Trae lo que cambió desde la última vez que se vio algo (RF52): todos los estados, también los finales. */
  const resync = useCallback(async () => {
    if (!loaded.current || authService.getState().status !== 'signedIn') return
    const since = new Date(lastSeen.current - RESYNC_OVERLAP_MS).toISOString()
    let list: Order[]
    try {
      list = await orderService.listOrders({ since })
    } catch {
      return // sigue desactualizado; el próximo regreso de conexión vuelve a intentar
    }
    if (!mounted.current || !loaded.current) return
    const changes: BoardChange[] = []
    for (const order of list) {
      const change = ingest(order, { created: true })
      if (change) changes.push(change)
    }
    rememberDelayed(list)
    markUpdated()
    bump()
    push(alertsForResync(changes, stationRef.current))
  }, [orderService, authService, ingest, rememberDelayed, markUpdated, push])

  // Al volver a "en vivo" (RF52)...
  const wasLive = useRef(connection === 'live')
  useEffect(() => {
    if (!wasLive.current && connection === 'live') void resync()
    wasLive.current = connection === 'live'
  }, [connection, resync])

  // ...al volver a primer plano...
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void resync()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [resync])

  // ...y al volver a ingresar tras una sesión vencida (si la carga había fallado, se vuelve a cargar entera).
  const wasSignedIn = useRef(auth.status === 'signedIn')
  useEffect(() => {
    const signedIn = auth.status === 'signedIn'
    if (!wasSignedIn.current && signedIn) {
      if (loaded.current) void resync()
      else reload()
    }
    wasSignedIn.current = signedIn
  }, [auth.status, resync, reload])

  // Demora: en cada tic, una sola alerta por comanda que cruza los 10 min en pending (RF47, RF48).
  useEffect(() => {
    if (status !== 'ready') return
    const drafts: AlertDraft[] = []
    for (const { order } of entries.current.values()) {
      if (isDelayed(order, now) && !delayAlerted.current.has(order.id)) {
        delayAlerted.current.add(order.id)
        drafts.push(alertForDelay(order, stationRef.current))
      }
    }
    push(drafts)
  }, [now, status, push])

  const move = useCallback(
    async (id: string, to: OrderStatus): Promise<void> => {
      if (authService.getState().status !== 'signedIn') return
      const entry = entries.current.get(id)
      if (!entry || pendingMoves.current.has(id)) return // un solo movimiento a la vez (RF30)
      const from = entry.order.status
      const { code } = entry.order
      const echoKey = `${id}:${to}`
      // Antes de llamar: el mock emite el eco en la misma pestaña y no debe alertar.
      pendingMoves.current.set(id, { from, to })
      selfMoves.current.set(echoKey, Date.now() + SELF_ECHO_TTL_MS)
      bump()
      const alert = (kind: 'move.failed' | 'move.conflict' | 'move.invalid' | 'move.undo', vars: AlertDraft['vars'], extra: Partial<AlertDraft> = {}) => {
        const draft = staticAlert(kind, stationRef.current, { code, ...vars }, `${kind}:${id}`)
        return draft ? [{ ...draft, orderId: id, ...extra }] : []
      }
      /** Aplica un pedido real del servidor como un cambio en vivo (otro dispositivo lo movió). */
      const adoptAsLive = (order: Order) => {
        const change = ingest(order)
        return change ? alertsForChange(change, { station: stationRef.current, origin: 'live' }) : []
      }
      try {
        const updated = await orderService.updateOrderStatus(id, to, from)
        ingest(updated, { self: true }) // la respuesta confirma; si el eco llegó antes, no cambia nada (RF27)
        markUpdated()
        if (UNDO_TARGETS.includes(to) && !isStepBack(from, to)) {
          push(alert('move.undo', { status: to }, { ttlMs: UNDO_MS, action: () => void move(id, from) }))
        }
      } catch (error) {
        selfMoves.current.delete(echoKey)
        const errorCode = error instanceof ServiceError ? error.code : 'SERVER'
        if (errorCode === 'STATUS_CONFLICT' && error instanceof ServiceError && error.details?.order) {
          const actual = error.details.order
          push([...adoptAsLive(actual), ...(actual.status === to ? [] : alert('move.conflict', { status: actual.status }))])
        } else if (errorCode === 'STATUS_CONFLICT' || errorCode === 'INVALID_TRANSITION' || errorCode === 'NOT_FOUND') {
          // Se pide esa comanda para mostrar cómo está de verdad (CL27); si ya no existe, sale del tablero.
          const [current] = await orderService.getOrders([id]).catch(() => [] as Order[])
          if (current) push(adoptAsLive(current))
          else entries.current.delete(id)
          push(alert('move.invalid', {}))
        } else if (errorCode === 'UNAUTHORIZED') {
          push(alert('move.failed', { reason: 'session' }))
        } else {
          const retry = () => {
            if (entries.current.get(id)?.order.status === from) void move(id, to)
          }
          push(alert('move.failed', { reason: 'network' }, { action: retry }))
        }
      } finally {
        pendingMoves.current.delete(id)
        if (mounted.current) bump()
      }
    },
    [authService, orderService, ingest, markUpdated, push],
  )

  const acknowledgeCancel = useCallback((id: string) => {
    const entry = entries.current.get(id)
    if (!entry?.cancelAck) return
    entries.current.set(id, { order: entry.order })
    bump()
  }, [])

  const focusOrder = useCallback((id: string) => setFocusRequest((last) => ({ id, nonce: (last?.nonce ?? 0) + 1 })), [])

  // Las alertas ligadas a un estado (p. ej. "pedido nuevo", pendiente) se retiran cuando la comanda cambia (RF40, CL43).
  const prune = alerts?.prune
  useEffect(() => {
    prune?.((item) => !item.validWhile || entries.current.get(item.validWhile.orderId)?.order.status === item.validWhile.status)
  }, [version, prune])

  const value = useMemo<BoardApi>(() => {
    const items: BoardItem[] = []
    for (const [id, entry] of entries.current) {
      const moving = pendingMoves.current.get(id)
      const shown = moving?.to ?? entry.order.status
      if (isFinal(shown) && !entry.cancelAck) continue // entregada o cancelada sin sello: fuera del tablero
      items.push({
        order: entry.order,
        status: shown,
        moving: moving !== undefined,
        ...(entry.cancelAck && { cancelAck: entry.cancelAck, cancelledFrom: entry.cancelledFrom }),
      })
    }
    items.sort((a, b) => Date.parse(a.order.createdAt) - Date.parse(b.order.createdAt))
    const counts = boardCounts(
      items.map((item) => ({ ...item.order, status: item.status })),
      station,
      now,
    )
    return { status, items, counts, now, connection, frozen, lastUpdatedAt, move, acknowledgeCancel, reload, focusRequest, focusOrder, pushAlerts: push }
    // `version` invalida el cálculo cuando cambian las refs (comandas y movimientos en curso).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, status, station, now, connection, frozen, lastUpdatedAt, move, acknowledgeCancel, reload, focusRequest, focusOrder, push])

  return <BoardContext.Provider value={value}>{children}</BoardContext.Provider>
}

export function useBoard(): BoardApi {
  const board = useContext(BoardContext)
  if (!board) throw new Error('useBoard debe usarse dentro de <BoardProvider>')
  return board
}
