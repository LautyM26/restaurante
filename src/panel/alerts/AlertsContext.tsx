// Cola de alertas del panel (plan §5.5): recibe borradores del tablero, aplica la cola pura (`alertQueue`), hace sonar
// las altas y críticas, anuncia por la región viva todo lo que no es crítico (la crítica la anuncia el `alertdialog`)
// y repite el sonido de la crítica actual hasta "Entendido" (RF44).
//
// El estado vive en una ref síncrona (como el tablero): así, al empujar varias alertas juntas, cada una ve el
// resultado de la anterior y se decide bien cuál suena. Un contador fuerza el render.
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef } from 'react'
import type { ReactNode } from 'react'
import { BURST_WINDOW_MS, CRITICAL_REPEAT_MAX, CRITICAL_REPEAT_MS } from '../../config'
import { alertQueueReducer, initialAlertQueueState, selectVisible } from '../../domain/alertQueue'
import type { AlertItem, AlertQueueAction, AlertQueueState, VisibleAlerts } from '../../domain/alertQueue'
import type { AlertDraft, SoundCue } from '../../domain/alertRules'
import type { Station } from '../../domain/board'
import { useI18n } from '../../i18n/I18nContext'
import { useAnnounce } from '../../ui/LiveRegion'
import { useSound } from '../sound/SoundContext'
import { alertAnnouncement } from './alertText'

/** Lo único que las alertas necesitan del reproductor de sonido. Sin `soundPlayer` propio usan el del `SoundProvider`. */
export interface AlertSoundPlayer {
  play: (cue: SoundCue) => void
}

export interface AlertsApi extends VisibleAlerts {
  /** Agrega alertas; las repetidas (misma `key`) no vuelven a sonar ni a anunciarse. */
  push: (drafts: AlertDraft[]) => void
  /** Quita las no críticas que ya no valen (RF40). */
  prune: (isValid: (item: AlertItem) => boolean) => void
  dismiss: (id: number) => void
  /** "Entendido" sobre una crítica. */
  ack: (id: number) => void
  /** Críticas sin confirmar (las muestra el aviso al cerrar sesión). */
  criticalPending: number
}

const AlertsContext = createContext<AlertsApi | null>(null)

const BURST_KIND = 'order.newBurst'

export function AlertsProvider({ station, soundPlayer, children }: { station: Station; soundPlayer?: AlertSoundPlayer; children: ReactNode }) {
  const { t } = useI18n()
  const announce = useAnnounce()
  const [, bump] = useReducer((n: number) => n + 1, 0)
  const queue = useRef<AlertQueueState>(initialAlertQueueState)
  const lastNewSound = useRef(Number.NEGATIVE_INFINITY)

  // Lo vigente para los callbacks estables.
  const sound = useSound()
  const player = soundPlayer ?? sound
  const live = useRef({ t, announce, soundPlayer: player })
  useEffect(() => {
    live.current = { t, announce, soundPlayer: player }
  })

  const apply = useCallback((action: AlertQueueAction) => {
    const next = alertQueueReducer(queue.current, action)
    if (next === queue.current) return queue.current
    queue.current = next
    bump()
    return next
  }, [])

  const push = useCallback(
    (drafts: AlertDraft[]) => {
      for (const draft of drafts) {
        const before = queue.current
        const now = Date.now()
        const duplicate = [...before.critical, ...before.stack].some((a) => a.key === draft.key)
        const burstBefore = before.stack.find((a) => a.kind === BURST_KIND)
        const after = apply({ type: 'push', draft, now })
        if (duplicate) continue
        const burstAfter = after.stack.find((a) => a.kind === BURST_KIND)
        const joinsBurst = draft.kind === 'order.new' && burstAfter !== undefined && (burstBefore === undefined || burstBefore.vars.count !== burstAfter.vars.count)
        // Un pedido que entra o abre una ráfaga se anuncia como la ráfaga, y sin un sonido más (RF37).
        const shown = joinsBurst && burstAfter ? burstAfter : draft
        const { announce: say, soundPlayer: player, t: translate } = live.current
        const loud = draft.priority !== 'info' && draft.sound !== undefined && !joinsBurst
        const repeated = draft.sound === 'new' && now - lastNewSound.current < BURST_WINDOW_MS
        if (loud && !repeated) {
          if (draft.sound === 'new') lastNewSound.current = now
          player?.play(draft.sound!)
        }
        if (draft.priority !== 'critical') say(alertAnnouncement(shown, translate))
      }
    },
    [apply],
  )

  const prune = useCallback((isValid: (item: AlertItem) => boolean) => void apply({ type: 'prune', isValid }), [apply])
  const dismiss = useCallback((id: number) => void apply({ type: 'dismiss', id }), [apply])
  const ack = useCallback((id: number) => void apply({ type: 'ack', id }), [apply])

  // Cambio de estación: las no críticas eran de la otra estación; las críticas siguen hasta "Entendido" (CL30).
  const lastStation = useRef(station)
  useEffect(() => {
    if (lastStation.current === station) return
    lastStation.current = station
    apply({ type: 'stationChanged', station, keep: () => false })
  }, [station, apply])

  // La crítica actual repite su sonido cada 30 s, hasta 5 veces o hasta que se confirme (RF44).
  const state = queue.current
  const current = state.critical[0]
  const currentId = current?.id
  const currentSound = current?.sound
  useEffect(() => {
    if (currentId === undefined || currentSound === undefined) return
    let repeats = 0
    const timer = setInterval(() => {
      live.current.soundPlayer?.play(currentSound)
      if (++repeats >= CRITICAL_REPEAT_MAX) clearInterval(timer)
    }, CRITICAL_REPEAT_MS)
    return () => clearInterval(timer)
  }, [currentId, currentSound])

  const visible = selectVisible(state)
  const value = useMemo<AlertsApi>(
    () => ({ ...visible, push, prune, dismiss, ack, criticalPending: state.critical.length }),
    // `state` cambia de identidad con cada acción que modifica la cola.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state, push, prune, dismiss, ack],
  )
  return <AlertsContext.Provider value={value}>{children}</AlertsContext.Provider>
}

export function useAlerts(): AlertsApi {
  const api = useContext(AlertsContext)
  if (!api) throw new Error('useAlerts debe usarse dentro de <AlertsProvider>')
  return api
}

/** Como `useAlerts`, pero `null` fuera del proveedor (el tablero también se usa sin alertas). */
export function useOptionalAlerts(): AlertsApi | null {
  return useContext(AlertsContext)
}
