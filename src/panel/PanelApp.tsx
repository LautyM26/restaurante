// Raíz del panel de cocina y salón (plan §3). Hasta T3: servicios, idioma, movimiento y la puerta de autenticación;
// con sesión se muestra un contenido provisorio. Las tareas siguientes suman estación, tablero y alertas debajo de AuthGate.
import { MotionConfig } from 'motion/react'
import { I18nProvider } from '../i18n/I18nContext'
import type { PanelServices } from '../services/contracts'
import { PanelServicesProvider } from '../services/PanelServicesContext'
import { AuthProvider } from './auth/AuthContext'
import { AuthGate } from './auth/AuthGate'

export function PanelApp({ services }: { services: PanelServices }) {
  return (
    <PanelServicesProvider services={services}>
      <I18nProvider>
        <MotionConfig reducedMotion="user">
          <AuthProvider>
            <AuthGate>
              <main className="grid min-h-svh place-items-center bg-coal-950 px-4 text-bone-50">
                <h1 className="font-display text-3xl font-extrabold">Panel · Fogón</h1>
              </main>
            </AuthGate>
          </AuthProvider>
        </MotionConfig>
      </I18nProvider>
    </PanelServicesProvider>
  )
}
