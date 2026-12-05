// AuthService simulado (plan §7.3, §5.1-§5.2): cuentas fijas, límite de intentos, renovación y vencimiento del
// token. El token SOLO vive dentro de este módulo; en el almacenamiento se guarda únicamente como simulación de la
// cookie `httpOnly` del backend real (plan §15.1). Sin SDK de Supabase ni librerías de JWT: el token es opaco.
import { MOCK_SHIFT_MS, MOCK_TOKEN_TTL_MS } from '../../config'
import { isExpired, needsRefresh } from '../../domain/session'
import { createId } from '../../lib/id'
import { ServiceError } from '../contracts'
import type { AuthService, AuthState, StaffSession, StaffUser } from '../contracts'
import { createSessionStorage } from '../storage'
import type { SafeStorage } from '../storage'
import { wait } from './latency'
import { MOCK_STAFF_ACCOUNTS } from './staffUsers'
import type { MockStaffAccount } from './staffUsers'

/** Clave donde se guarda la sesión simulada (hace de cookie `httpOnly`). */
export const STAFF_SESSION_KEY = 'restaurante.mock.staffSession'

/** Ingresos fallidos tolerados dentro de la ventana antes de limitar. */
const MAX_FAILURES = 5
const FAILURE_WINDOW_MS = 60_000

export interface MockAuthService extends AuthService {
  /** Ayuda de demo: el token vence ya, así que el próximo uso lo renueva en silencio. */
  expireToken(): void
  /** Ayuda de demo: el servidor "revoca" la sesión; el próximo uso la deja en 'expired'. */
  revokeSession(): void
}

export interface MockAuthServiceDeps {
  /** Por defecto, sessionStorage: la cookie de sesión no se comparte con otras pestañas. */
  storage?: SafeStorage
  now?: () => number
  latencyMs: number
  users?: readonly MockStaffAccount[]
  tokenTtlMs?: number
  shiftMs?: number
  newToken?: () => string
  /** Se llama antes de cada pedido simulado al "servidor"; si lanza, simula una falla (por ejemplo de red). */
  beforeRequest?: () => void
}

/** Lo que el "servidor" recuerda de la sesión. */
interface StoredSession {
  user: StaffUser
  token: string
  expiresAt: string
  shiftEndsAt: string
  revoked?: boolean
}

const isString = (value: unknown): value is string => typeof value === 'string'

function parseStored(raw: string | null): StoredSession | null {
  if (!raw) return null
  try {
    const value: unknown = JSON.parse(raw)
    if (typeof value !== 'object' || value === null) return null
    const { user, token, expiresAt, shiftEndsAt } = value as Record<string, unknown>
    const u = user as Record<string, unknown> | null
    const restaurant = u?.restaurant as Record<string, unknown> | undefined
    if (!u || ![u.id, u.name, u.email, restaurant?.slug, restaurant?.name, token, expiresAt, shiftEndsAt].every(isString)) return null
    return value as StoredSession
  } catch {
    return null
  }
}

export function createMockAuthService({
  storage = createSessionStorage(),
  now = () => Date.now(),
  latencyMs,
  users = MOCK_STAFF_ACCOUNTS,
  tokenTtlMs = MOCK_TOKEN_TTL_MS,
  shiftMs = MOCK_SHIFT_MS,
  newToken = createId,
  beforeRequest,
}: MockAuthServiceDeps): MockAuthService {
  let state: AuthState = { status: 'restoring' }
  let session: StoredSession | null = null
  let failures: number[] = []
  let refreshing: Promise<boolean> | null = null
  const listeners = new Set<(state: AuthState) => void>()

  const setState = (next: AuthState) => {
    state = next
    for (const listener of [...listeners]) listener(state)
  }

  const persist = () => {
    if (session) storage.set(STAFF_SESSION_KEY, JSON.stringify(session))
    else storage.remove(STAFF_SESSION_KEY)
  }

  /** Una llamada simulada al servidor: latencia y posible falla inyectada. */
  const request = async () => {
    await wait(latencyMs)
    beforeRequest?.()
  }

  const toPublic = (stored: StoredSession): StaffSession => ({ user: stored.user, expiresAt: stored.expiresAt })

  const signIn = (stored: StoredSession): StaffSession => {
    session = stored
    persist()
    setState({ status: 'signedIn', session: toPublic(stored) })
    return toPublic(stored)
  }

  const expire = (user: StaffUser) => {
    session = null
    persist()
    setState({ status: 'expired', user })
  }

  /** Renueva el token si la sesión sigue vigente; si no, deja 'expired'. Una sola a la vez. */
  const refresh = (): Promise<boolean> => {
    refreshing ??= (async () => {
      const current = session
      if (!current) return false
      try {
        await request()
      } catch {
        // Sin red no se pierde la sesión: el token actual sigue valendo hasta que venza.
        return !isExpired(current.expiresAt, now())
      }
      if (current.revoked || isExpired(current.shiftEndsAt, now())) {
        expire(current.user)
        return false
      }
      signIn({ ...current, token: newToken(), expiresAt: new Date(now() + tokenTtlMs).toISOString() })
      return true
    })().finally(() => {
      refreshing = null
    })
    return refreshing
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },

    async restore() {
      const stored = parseStored(storage.get(STAFF_SESSION_KEY))
      if (!stored || stored.revoked || isExpired(stored.shiftEndsAt, now())) {
        session = null
        persist()
        setState({ status: 'signedOut' })
        return state
      }
      session = stored
      await refresh()
      if (state.status !== 'signedIn') setState({ status: 'signedOut' })
      return state
    },

    async login(email, password) {
      await request()
      const at = now()
      failures = failures.filter((t) => at - t < FAILURE_WINDOW_MS)
      if (failures.length >= MAX_FAILURES) {
        const retryAfterSec = Math.ceil((failures[0] + FAILURE_WINDOW_MS - at) / 1000)
        throw new ServiceError('RATE_LIMITED', 'Demasiados intentos de ingreso', { retryAfterSec })
      }
      const account = users.find((u) => u.user.email === email.trim().toLowerCase())
      if (!account || account.password !== password) {
        failures.push(at)
        // Un solo mensaje: no revela si falló el correo o la contraseña (RF4).
        throw new ServiceError('INVALID_CREDENTIALS', 'Correo o contraseña incorrectos')
      }
      failures = []
      return signIn({
        user: account.user,
        token: newToken(),
        expiresAt: new Date(at + tokenTtlMs).toISOString(),
        shiftEndsAt: new Date(at + shiftMs).toISOString(),
      })
    },

    async logout() {
      try {
        await request()
      } catch {
        // Aunque falle la red, lo local se limpia igual.
      } finally {
        session = null
        persist()
        setState({ status: 'signedOut' })
      }
    },

    async getAccessToken() {
      if (state.status !== 'signedIn' || !session) return null
      if (needsRefresh(session.expiresAt, now())) await refresh()
      return state.status === 'signedIn' && session ? session.token : null
    },

    async handleUnauthorized() {
      if (state.status !== 'signedIn') return false
      return refresh()
    },

    expireToken() {
      if (!session) return
      session = { ...session, expiresAt: new Date(now()).toISOString() }
      persist()
    },

    revokeSession() {
      if (!session) return
      session = { ...session, revoked: true, expiresAt: new Date(now()).toISOString() }
      persist()
    },
  }
}
