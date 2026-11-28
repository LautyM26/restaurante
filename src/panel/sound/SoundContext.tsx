// Sonido del panel (plan §3, §5.6): estado del audio, silencio recordado en el dispositivo (RF45) y desbloqueo con
// el primer gesto del usuario (RF3, RF42). Va arriba del ingreso para que "Ingresar" ya pueda desbloquear.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import type { SoundCue } from '../../domain/alertRules'
import { createLocalStorage } from '../../services/storage'
import { createWebAudioPlayer } from './soundPlayer'
import type { SoundPlayer, SoundState } from './soundPlayer'

/** Clave bajo la cual se recuerda el silencio en este dispositivo. */
export const MUTED_STORAGE_KEY = 'restaurante.panel.muted'

export interface SoundApi {
  state: SoundState
  muted: boolean
  /** El usuario tocó "Activar sonido" y el navegador igual lo bloqueó. */
  blocked: boolean
  /** Intenta desbloquear dentro de un gesto (no marca `blocked`). */
  unlock: () => void
  /** Desbloqueo pedido con el botón "Activar sonido": si sigue bloqueado, marca `blocked`. */
  activate: () => Promise<void>
  toggleMuted: () => void
  /** Respeta el silencio; el reproductor respeta el estado y la separación mínima. */
  play: (cue: SoundCue) => void
}

// Sin proveedor (tests de pantallas sueltas) el sonido es un no-op: las alertas siguen siendo visuales (RF46).
const NO_SOUND: SoundApi = { state: 'unsupported', muted: false, blocked: false, unlock: () => {}, activate: async () => {}, toggleMuted: () => {}, play: () => {} }

const SoundContext = createContext<SoundApi>(NO_SOUND)

export function SoundProvider({ player: given, children }: { player?: SoundPlayer; children: ReactNode }) {
  const [player] = useState(() => given ?? createWebAudioPlayer())
  const [store] = useState(createLocalStorage)
  const [muted, setMuted] = useState(() => store.get(MUTED_STORAGE_KEY) === 'true')
  const [blocked, setBlocked] = useState(false)
  const state = useSyncExternalStore(player.subscribe, player.getState)

  const mutedRef = useRef(muted)
  useEffect(() => {
    mutedRef.current = muted
  }, [muted])

  const unlock = useCallback(() => void player.unlock(), [player])
  const activate = useCallback(async () => {
    await player.unlock()
    setBlocked(player.getState() === 'locked')
  }, [player])
  const toggleMuted = useCallback(() => {
    setMuted((current) => {
      store.set(MUTED_STORAGE_KEY, String(!current))
      return !current
    })
  }, [store])
  const play = useCallback(
    (cue: SoundCue) => {
      if (!mutedRef.current) player.play(cue)
    },
    [player],
  )

  // Cualquier primer toque o tecla desbloquea (D13); al quedar listo deja de escuchar.
  useEffect(() => {
    if (state !== 'locked') return
    const gesture = () => void player.unlock()
    document.addEventListener('pointerdown', gesture, true)
    document.addEventListener('keydown', gesture, true)
    return () => {
      document.removeEventListener('pointerdown', gesture, true)
      document.removeEventListener('keydown', gesture, true)
    }
  }, [state, player])

  // Cuando el audio vuelve a funcionar el aviso de bloqueo deja de tener sentido.
  useEffect(() => {
    if (state === 'ready') setBlocked(false)
  }, [state])

  const value = useMemo<SoundApi>(() => ({ state, muted, blocked, unlock, activate, toggleMuted, play }), [state, muted, blocked, unlock, activate, toggleMuted, play])
  return <SoundContext.Provider value={value}>{children}</SoundContext.Provider>
}

export function useSound(): SoundApi {
  return useContext(SoundContext)
}
