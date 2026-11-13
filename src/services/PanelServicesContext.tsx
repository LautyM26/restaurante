// Inyección de los servicios del panel (RNF4): igual que `ServicesContext`, pero con la autenticación del personal.
import { createContext, useContext } from 'react'
import type { ReactNode } from 'react'
import type { PanelServices } from './contracts'

const PanelServicesContext = createContext<PanelServices | null>(null)

export function PanelServicesProvider({ services, children }: { services: PanelServices; children: ReactNode }) {
  return <PanelServicesContext.Provider value={services}>{children}</PanelServicesContext.Provider>
}

export function usePanelServices(): PanelServices {
  const services = useContext(PanelServicesContext)
  if (!services) throw new Error('usePanelServices debe usarse dentro de <PanelServicesProvider>')
  return services
}
