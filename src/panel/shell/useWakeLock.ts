// Pantalla encendida (RF61, P18): mientras haya sesión válida y el panel esté visible pide el bloqueo de pantalla y
// lo vuelve a pedir al regresar a primer plano (el navegador lo suelta al ocultar la pestaña). Si no hay API
// (o no hay HTTPS) no hace nada: es opcional.
import { useEffect } from 'react'
import { useAuth } from '../auth/AuthContext'

interface Sentinel {
  release: () => Promise<void>
  addEventListener: (type: 'release', listener: () => void) => void
}

export function useWakeLock() {
  const { state } = useAuth()
  const signedIn = state.status === 'signedIn'

  useEffect(() => {
    const wakeLock = (navigator as unknown as { wakeLock?: { request: (type: 'screen') => Promise<Sentinel> } }).wakeLock
    if (!signedIn || !wakeLock) return

    let sentinel: Sentinel | null = null
    let requesting = false
    let active = true

    const request = async () => {
      if (!active || sentinel || requesting || document.visibilityState !== 'visible') return
      requesting = true
      try {
        const acquired = await wakeLock.request('screen')
        if (!active) {
          void acquired.release().catch(() => {})
          return
        }
        sentinel = acquired
        acquired.addEventListener('release', () => {
          if (sentinel === acquired) sentinel = null
        })
      } catch {
        // Denegado (batería baja, sin permiso): el panel funciona igual.
      } finally {
        requesting = false
      }
    }

    void request()
    document.addEventListener('visibilitychange', request)
    return () => {
      active = false
      document.removeEventListener('visibilitychange', request)
      void sentinel?.release().catch(() => {})
    }
  }, [signedIn])
}
