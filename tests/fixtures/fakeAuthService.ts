// AuthService falso escrito a mano, SIN transporte ni temporizadores: sirve para probar el decorador y las
// pantallas del panel. El estado se controla con `setState`; los métodos son `vi.fn` reconfigurables.
import { vi } from 'vitest'
import type { AuthService, AuthState, StaffSession, StaffUser } from '../../src/services/contracts'

type Mocked<T extends (...args: never[]) => unknown> = ReturnType<typeof vi.fn<T>>

export const testUser: StaffUser = {
  id: 'staff-1',
  name: 'Demo',
  email: 'demo@fogon.test',
  restaurant: { slug: 'fogon', name: 'Fogón' },
}

export const testSession: StaffSession = { user: testUser, expiresAt: '2030-01-01T00:00:00.000Z' }

export interface FakeAuthService extends AuthService {
  restore: Mocked<AuthService['restore']>
  login: Mocked<AuthService['login']>
  logout: Mocked<AuthService['logout']>
  getAccessToken: Mocked<AuthService['getAccessToken']>
  handleUnauthorized: Mocked<AuthService['handleUnauthorized']>
  /** Cambia el estado y avisa a los suscriptores. */
  setState(state: AuthState): void
}

export function createFakeAuthService(initial: AuthState = { status: 'signedIn', session: testSession }): FakeAuthService {
  let state = initial
  const listeners = new Set<(state: AuthState) => void>()
  const setState = (next: AuthState) => {
    state = next
    for (const listener of [...listeners]) listener(state)
  }

  return {
    getState: () => state,
    setState,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    restore: vi.fn<AuthService['restore']>(async () => state),
    login: vi.fn<AuthService['login']>(async () => {
      setState({ status: 'signedIn', session: testSession })
      return testSession
    }),
    logout: vi.fn<AuthService['logout']>(async () => setState({ status: 'signedOut' })),
    getAccessToken: vi.fn<AuthService['getAccessToken']>(async () => (state.status === 'signedIn' ? 'fake-token' : null)),
    handleUnauthorized: vi.fn<AuthService['handleUnauthorized']>(async () => false),
  }
}
