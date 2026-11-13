// Estado de autenticación para las pantallas del panel (plan §3, §5.1). Es un espejo del `AuthService`: la
// interfaz nunca ve el token (plan §15.1), solo el estado, el usuario y las acciones `login` / `logout`.
import { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import type { AuthState, StaffSession } from '../../services/contracts'
import { usePanelServices } from '../../services/PanelServicesContext'

interface AuthApi {
  state: AuthState
  login: (email: string, password: string) => Promise<StaffSession>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthApi | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const { authService } = usePanelServices()
  const state = useSyncExternalStore(authService.subscribe, authService.getState)

  // Al abrir el panel: recupera la sesión que haya (RF6). Solo si todavía no se resolvió.
  useEffect(() => {
    if (authService.getState().status === 'restoring') void authService.restore()
  }, [authService])

  const login = useCallback((email: string, password: string) => authService.login(email, password), [authService])
  const logout = useCallback(() => authService.logout(), [authService])
  const value = useMemo(() => ({ state, login, logout }), [state, login, logout])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthApi {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('useAuth debe usarse dentro de <AuthProvider>')
  return auth
}
