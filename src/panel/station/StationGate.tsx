// Puerta de estación (RF10): sin estación recordada pide elegirla; con una, muestra el panel.
import type { ReactNode } from 'react'
import { StationPicker } from './StationPicker'
import { useStation } from './StationContext'

export function StationGate({ children }: { children: ReactNode }) {
  const { station } = useStation()
  return station ? <>{children}</> : <StationPicker />
}
