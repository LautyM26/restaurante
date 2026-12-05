import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { API_CONFIG } from '../../src/services/apiConfig'
import { ServiceError } from '../../src/services/contracts'
import type { AuthState } from '../../src/services/contracts'
import { createMockAuthService } from '../../src/services/mock/mockAuthService'
import type { MockAuthServiceDeps } from '../../src/services/mock/mockAuthService'
import { createSafeStorage } from '../../src/services/storage'
import { createMemoryStorage, createThrowingStorage } from '../fixtures/storage'

const SESSION_KEY = 'restaurante.mock.staffSession'
const MINUTE = 60_000
const TTL = 15 * MINUTE
const SHIFT = 12 * 60 * MINUTE
const EMAIL = 'demo@fogon.test'
const PASSWORD = 'fogon'
const START = Date.parse('2030-01-01T09:00:00.000Z')

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(START)
  window.localStorage.clear()
})
afterEach(() => vi.useRealTimers())

function setup(deps: Partial<MockAuthServiceDeps> = {}) {
  const backing = createMemoryStorage()
  const storage = deps.storage ?? createSafeStorage(() => backing)
  let n = 0
  const service = createMockAuthService({
    latencyMs: 0,
    newToken: () => `tok-${++n}`,
    ...deps,
    storage,
  })
  return { service, backing, storage }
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

async function signedIn(deps: Partial<MockAuthServiceDeps> = {}) {
  const ctx = setup(deps)
  await ctx.service.login(EMAIL, PASSWORD)
  return ctx
}

describe('login', () => {
  it('correcto: queda signedIn con usuario y restaurante, y el estado no contiene el token', async () => {
    const { service } = setup()
    const session = await service.login(EMAIL, PASSWORD)

    expect(session.user.email).toBe(EMAIL)
    expect(session.user.restaurant.slug).toBe(API_CONFIG.restaurantSlug)
    expect(session.expiresAt).toBe(new Date(START + TTL).toISOString())
    expect(service.getState()).toEqual({ status: 'signedIn', session })
    const token = await service.getAccessToken()
    expect(token).toBeTruthy()
    expect(JSON.stringify(service.getState())).not.toContain(token!)
    expect(JSON.stringify(session)).not.toContain(token!)
  })

  it('el correo no distingue mayúsculas ni espacios de los bordes', async () => {
    const { service } = setup()
    expect((await service.login('  DEMO@Fogon.test ', PASSWORD)).user.email).toBe(EMAIL)
  })

  it('credenciales malas: el mismo error para correo o contraseña incorrectos', async () => {
    const { service } = setup()
    const badPassword = await rejection(service.login(EMAIL, 'otra'))
    const badEmail = await rejection(service.login('nadie@fogon.test', PASSWORD))

    expect(badPassword.code).toBe('INVALID_CREDENTIALS')
    expect(badEmail.code).toBe('INVALID_CREDENTIALS')
    expect(badEmail.message).toBe(badPassword.message)
    expect(service.getState().status).not.toBe('signedIn')
  })

  it('5 fallos en 60 s: el siguiente intento da RATE_LIMITED con retryAfterSec, aun con la contraseña correcta', async () => {
    const { service } = setup()
    for (let i = 0; i < 5; i++) {
      expect((await rejection(service.login(EMAIL, 'mal'))).code).toBe('INVALID_CREDENTIALS')
      await vi.advanceTimersByTimeAsync(1000)
    }
    // El primer fallo fue hace 5 s: la ventana de 60 s se libera en 55 s.
    const limited = await rejection(service.login(EMAIL, PASSWORD))
    expect(limited.code).toBe('RATE_LIMITED')
    expect(limited.details?.retryAfterSec).toBe(55)
  })

  it('se libera al vencer la ventana', async () => {
    const { service } = setup()
    for (let i = 0; i < 5; i++) await rejection(service.login(EMAIL, 'mal'))
    expect((await rejection(service.login(EMAIL, PASSWORD))).code).toBe('RATE_LIMITED')

    await vi.advanceTimersByTimeAsync(MINUTE)

    expect((await service.login(EMAIL, PASSWORD)).user.email).toBe(EMAIL)
  })

  it('4 fallos no alcanzan el límite y un ingreso correcto reinicia la cuenta', async () => {
    const { service } = setup()
    for (let i = 0; i < 4; i++) await rejection(service.login(EMAIL, 'mal'))
    await service.login(EMAIL, PASSWORD)
    for (let i = 0; i < 4; i++) await rejection(service.login(EMAIL, 'mal'))
    expect((await rejection(service.login(EMAIL, 'mal'))).code).toBe('INVALID_CREDENTIALS')
  })

  it('el usuario demo pertenece al restaurante de API_CONFIG (K3)', async () => {
    const { service } = setup()
    const { user } = await service.login(EMAIL, PASSWORD)
    expect(user.restaurant).toEqual({ slug: API_CONFIG.restaurantSlug, name: 'Fogón' })
  })

  it('espera la latencia simulada', async () => {
    const { service } = setup({ latencyMs: 400 })
    let done = false
    const promise = service.login(EMAIL, PASSWORD).then(() => (done = true))
    await vi.advanceTimersByTimeAsync(399)
    expect(done).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    await promise
    expect(done).toBe(true)
  })
})

describe('restore', () => {
  it('empieza en restoring, y sin nada guardado pasa a signedOut', async () => {
    const { service } = setup()
    expect(service.getState()).toEqual({ status: 'restoring' })
    expect(await service.restore()).toEqual({ status: 'signedOut' })
    expect(service.getState()).toEqual({ status: 'signedOut' })
  })

  it('con sesión guardada y turno vigente, queda signedIn con el mismo usuario (recargar no pide la contraseña)', async () => {
    const first = await signedIn()
    const reloaded = setup({ storage: first.storage })

    const state = await reloaded.service.restore()

    expect(state.status).toBe('signedIn')
    expect(state.status === 'signedIn' && state.session.user.email).toBe(EMAIL)
    expect(await reloaded.service.getAccessToken()).toBeTruthy()
  })

  it('con el turno terminado vuelve a signedOut y borra lo guardado', async () => {
    const first = await signedIn()
    vi.setSystemTime(START + SHIFT + 1)
    const reloaded = setup({ storage: first.storage })

    expect(await reloaded.service.restore()).toEqual({ status: 'signedOut' })
    expect(first.backing.getItem(SESSION_KEY)).toBeNull()
  })

  it('ignora un registro guardado corrupto', async () => {
    const { service, backing } = setup()
    backing.setItem(SESSION_KEY, '{no es json')
    expect(await service.restore()).toEqual({ status: 'signedOut' })
    backing.setItem(SESSION_KEY, JSON.stringify({ user: 1 }))
    expect(await service.restore()).toEqual({ status: 'signedOut' })
  })
})

describe('getAccessToken (RF7)', () => {
  it('sin sesión devuelve null', async () => {
    expect(await setup().service.getAccessToken()).toBeNull()
  })

  it('no renueva mientras falten más de 60 s y renueva a 60 s del vencimiento', async () => {
    const { service } = await signedIn()
    const first = await service.getAccessToken()

    vi.setSystemTime(START + TTL - MINUTE - 1000) // faltan 61 s
    expect(await service.getAccessToken()).toBe(first)

    vi.setSystemTime(START + TTL - MINUTE) // faltan 60 s
    const renewed = await service.getAccessToken()
    expect(renewed).not.toBe(first)
    const state = service.getState()
    expect(state.status === 'signedIn' && state.session.expiresAt).toBe(new Date(START + TTL - MINUTE + TTL).toISOString())
  })

  it('comparte una sola renovación en vuelo', async () => {
    const { service } = setup({ latencyMs: 100 })
    const login = service.login(EMAIL, PASSWORD)
    await vi.advanceTimersByTimeAsync(100)
    await login
    vi.setSystemTime(START + TTL)
    const calls = [service.getAccessToken(), service.getAccessToken(), service.getAccessToken()]
    await vi.advanceTimersByTimeAsync(100)
    const tokens = await Promise.all(calls)

    expect(new Set(tokens).size).toBe(1)
    expect(tokens[0]).toBe('tok-2') // login = tok-1; una única renovación = tok-2
  })

  it('turno terminado: devuelve null, pasa a expired con el usuario y borra lo guardado', async () => {
    const { service, backing } = await signedIn()
    vi.setSystemTime(START + SHIFT)

    expect(await service.getAccessToken()).toBeNull()
    const state = service.getState()
    expect(state.status).toBe('expired')
    expect(state.status === 'expired' && state.user.email).toBe(EMAIL)
    expect(backing.getItem(SESSION_KEY)).toBeNull()
  })

  it('sesión revocada: devuelve null y pasa a expired', async () => {
    const { service } = await signedIn()
    service.revokeSession()
    expect(await service.getAccessToken()).toBeNull()
    expect(service.getState().status).toBe('expired')
  })

  it('expireToken fuerza una renovación silenciosa y la sesión sigue', async () => {
    const { service } = await signedIn()
    const first = await service.getAccessToken()
    service.expireToken()
    const renewed = await service.getAccessToken()
    expect(renewed).not.toBe(first)
    expect(service.getState().status).toBe('signedIn')
  })

  it('tras expired, volver a ingresar deja la sesión activa', async () => {
    const { service } = await signedIn()
    service.revokeSession()
    await service.getAccessToken()
    await service.login(EMAIL, PASSWORD)
    expect(service.getState().status).toBe('signedIn')
    expect(await service.getAccessToken()).toBeTruthy()
  })
})

describe('handleUnauthorized (RF9)', () => {
  it('renueva una vez y devuelve true si la sesión es renovable', async () => {
    const { service } = await signedIn()
    const first = await service.getAccessToken()
    expect(await service.handleUnauthorized()).toBe(true)
    expect(await service.getAccessToken()).not.toBe(first)
    expect(service.getState().status).toBe('signedIn')
  })

  it('devuelve false y pasa a expired si fue revocada', async () => {
    const { service } = await signedIn()
    service.revokeSession()
    expect(await service.handleUnauthorized()).toBe(false)
    expect(service.getState().status).toBe('expired')
  })

  it('sin sesión devuelve false sin cambiar el estado', async () => {
    const { service } = setup()
    await service.restore()
    expect(await service.handleUnauthorized()).toBe(false)
    expect(service.getState()).toEqual({ status: 'signedOut' })
  })
})

describe('logout', () => {
  it('limpia lo guardado y queda signedOut', async () => {
    const { service, backing } = await signedIn()
    expect(backing.getItem(SESSION_KEY)).not.toBeNull()
    await service.logout()
    expect(backing.getItem(SESSION_KEY)).toBeNull()
    expect(service.getState()).toEqual({ status: 'signedOut' })
    expect(await service.getAccessToken()).toBeNull()
  })

  it('limpia lo local aunque falle la red', async () => {
    let fail = false
    const { service, backing } = await signedIn({
      beforeRequest: () => {
        if (fail) throw new ServiceError('NETWORK', 'Sin conexión')
      },
    })
    fail = true

    await expect(service.logout()).resolves.toBeUndefined()

    expect(backing.getItem(SESSION_KEY)).toBeNull()
    expect(service.getState()).toEqual({ status: 'signedOut' })
  })
})

describe('subscribe', () => {
  it('avisa cada cambio de estado y deja de avisar al darse de baja', async () => {
    const { service } = setup()
    const seen: AuthState['status'][] = []
    const unsubscribe = service.subscribe((s) => seen.push(s.status))

    await service.restore()
    await service.login(EMAIL, PASSWORD)
    service.revokeSession()
    await service.getAccessToken()
    await service.login(EMAIL, PASSWORD)
    await service.logout()
    expect(seen).toEqual(['signedOut', 'signedIn', 'expired', 'signedIn', 'signedOut'])

    unsubscribe()
    await service.login(EMAIL, PASSWORD)
    expect(seen).toHaveLength(5)
  })
})

describe('almacenamiento bloqueado (RNF12)', () => {
  it('funciona en memoria si el almacenamiento lanza error', async () => {
    const storage = createSafeStorage(() => createThrowingStorage())
    const { service } = setup({ storage })

    expect((await service.restore()).status).toBe('signedOut')
    await service.login(EMAIL, PASSWORD)
    expect(service.getState().status).toBe('signedIn')
    expect(await service.getAccessToken()).toBeTruthy()
    await service.logout()
    expect(service.getState().status).toBe('signedOut')
  })
})

describe('el token no se filtra (plan §15.1-§15.2)', () => {
  it('no está en localStorage, ni en la URL, ni en el estado expuesto, ni en mensajes de error', async () => {
    const before = window.location.href
    const { service } = await signedIn()
    const token = (await service.getAccessToken())!

    expect(token).toBeTruthy()
    expect(JSON.stringify({ ...window.localStorage })).not.toContain(token)
    expect(window.location.href).toBe(before)
    expect(JSON.stringify(service.getState())).not.toContain(token)

    const error = await rejection(service.login(EMAIL, 'mal'))
    expect(error.message).not.toContain(token)
  })

  it('el valor guardado SOLO vive en el almacenamiento inyectado (simula la cookie httpOnly)', async () => {
    const { backing } = await signedIn()
    expect(backing.getItem(SESSION_KEY)).toContain('tok-1')
    expect(window.localStorage.length).toBe(0)
  })
})
