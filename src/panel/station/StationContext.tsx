// Estación del dispositivo (RF10-RF12, plan §3): Cocina o Salón. No es un rol del token (P6): se elige una vez por
// dispositivo y se recuerda en el almacenamiento seguro (RNF12), así que cerrar sesión no la borra (RF8).
import { createContext, useContext, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { Station } from '../../domain/board'
import { createLocalStorage } from '../../services/storage'

/** Clave bajo la cual se recuerda la estación elegida en este dispositivo. */
export const STATION_STORAGE_KEY = 'restaurante.panel.station'

interface StationApi {
  /** `null` mientras no se haya elegido ninguna. */
  station: Station | null
  setStation: (station: Station) => void
}

const StationContext = createContext<StationApi | null>(null)

const isStation = (value: string | null): value is Station => value === 'kitchen' || value === 'floor'

export function StationProvider({ children }: { children: ReactNode }) {
  const [store] = useState(createLocalStorage)
  const [station, setStationState] = useState<Station | null>(() => {
    const saved = store.get(STATION_STORAGE_KEY)
    return isStation(saved) ? saved : null
  })

  const value = useMemo<StationApi>(
    () => ({
      station,
      setStation: (next) => {
        setStationState(next)
        store.set(STATION_STORAGE_KEY, next)
      },
    }),
    [station, store],
  )

  return <StationContext.Provider value={value}>{children}</StationContext.Provider>
}

export function useStation(): StationApi {
  const api = useContext(StationContext)
  if (!api) throw new Error('useStation debe usarse dentro de <StationProvider>')
  return api
}
