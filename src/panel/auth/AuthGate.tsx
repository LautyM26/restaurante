// Puerta del panel (plan §3, §5.2, RF1): nada del personal se monta sin sesión.
//   restoring → pantalla de carga · signedOut → ingreso · signedIn → hijos
//   expired   → los hijos siguen visibles (RF7) y encima el aviso de sesión vencida
import type { ReactNode } from 'react'
import { useAuth } from './AuthContext'
import { LoginScreen } from './LoginScreen'
import { PanelSplash } from './PanelSplash'
import { SessionExpiredDialog } from './SessionExpiredDialog'

interface AuthGateProps {
  children: ReactNode
  /** Gesto del usuario en "Ingresar" (desbloqueo del sonido, RF3). */
  onGesture?: () => void
}

export function AuthGate({ children, onGesture }: AuthGateProps) {
  const { state } = useAuth()
  switch (state.status) {
    case 'restoring':
      return <PanelSplash />
    case 'signedOut':
      return <LoginScreen onGesture={onGesture} />
    case 'signedIn':
    case 'expired':
      // Un solo árbol para ambos estados: al volver a 'signedIn' los hijos no se remontan (RF7) y el aviso sale animado.
      return (
        <>
          {children}
          <SessionExpiredDialog
            open={state.status === 'expired'}
            user={state.status === 'expired' ? state.user : state.session.user}
            onGesture={onGesture}
          />
        </>
      )
  }
}
