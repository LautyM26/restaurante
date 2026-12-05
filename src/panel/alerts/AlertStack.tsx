// Pila de avisos del panel (plan §9.5 AlertStack, §10): hasta `MAX_VISIBLE_ALERTS` a la vez, el más nuevo arriba, y
// "y 2 avisos más" con el resto. Cada aviso tiene su propio temporizador (alta 10 s, informativa 4 s o el `ttlMs` de la
// alerta) que se PAUSA con el puntero, con el foco dentro y con la pestaña oculta (WCAG 2.2.1). No es una región viva:
// el anuncio sale por la región global (AlertsProvider). Entra desde la derecha (arriba en celular) y sale por el mismo
// lado; con movimiento reducido solo se funde.
import { useCallback, useEffect, useRef, useState } from 'react'
import { X } from '@phosphor-icons/react'
import { AnimatePresence, motion, useReducedMotionConfig } from 'motion/react'
import { ALERT_HIGH_MS, ALERT_INFO_MS } from '../../config'
import type { AlertItem } from '../../domain/alertQueue'
import { useI18n } from '../../i18n/I18nContext'
import { IconTile } from '../../ui/IconTile'
import { EASE } from '../../ui/motion'
import { useMediaQuery } from '../../ui/useMediaQuery'
import { alertActionKey, alertContent, alertIcon } from './alertText'
import { useAlerts } from './AlertsContext'

const BUTTON =
  'inline-flex min-h-12 items-center justify-center rounded-full px-3 text-[0.9375rem] font-semibold transition-[background-color,transform] duration-120 ease-out-strong active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100'

const durationOf = (item: AlertItem) => item.ttlMs ?? (item.priority === 'high' ? ALERT_HIGH_MS : ALERT_INFO_MS)

/** ¿La pestaña está oculta? Con ella oculta nadie puede leer el aviso. */
function useDocumentHidden() {
  const [hidden, setHidden] = useState(() => document.hidden)
  useEffect(() => {
    const update = () => setHidden(document.hidden)
    document.addEventListener('visibilitychange', update)
    return () => document.removeEventListener('visibilitychange', update)
  }, [])
  return hidden
}

/** Cuenta regresiva de `ms` que se detiene con `paused` y sigue con lo que faltaba; `resetKey` la reinicia. */
function useCountdown(ms: number, paused: boolean, resetKey: number, onExpire: () => void) {
  const remaining = useRef(ms)
  const startedAt = useRef(0)
  useEffect(() => {
    remaining.current = ms
  }, [ms, resetKey])
  useEffect(() => {
    if (paused) return
    startedAt.current = Date.now()
    const timer = setTimeout(onExpire, remaining.current)
    return () => {
      clearTimeout(timer)
      remaining.current -= Date.now() - startedAt.current
    }
  }, [paused, resetKey, onExpire])
}

interface AlertCardProps {
  item: AlertItem
  hidden: boolean
  origin: 'right' | 'top'
  onView: (orderId: string) => void
}

function AlertCard({ item, hidden, origin, onView }: AlertCardProps) {
  const { t } = useI18n()
  const { dismiss } = useAlerts()
  const reduceMotion = useReducedMotionConfig()
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const paused = hovered || focused || hidden
  const ms = durationOf(item)
  const close = useCallback(() => dismiss(item.id), [dismiss, item.id])
  useCountdown(ms, paused, item.at, close)

  const { title, detail } = alertContent(item, t)
  const Glyph = alertIcon(item.kind)
  const offscreen = reduceMotion ? {} : origin === 'right' ? { x: 24 } : { y: -12 }

  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0, ...offscreen }}
      animate={{ opacity: 1, x: 0, y: 0, transition: { duration: reduceMotion ? 0.2 : 0.32, ease: EASE.expo } }}
      exit={{ opacity: 0, ...offscreen, transition: { duration: 0.18, ease: EASE.outStrong } }}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false)
      }}
      className="pointer-events-auto"
    >
      <div data-alert={item.kind} className="relative overflow-hidden rounded-2xl border border-hairline bg-coal-800 shadow-[0_12px_32px_rgb(0_0_0/0.45)]">
        <div className="flex items-center gap-3 py-2 pr-1 pl-3">
          <IconTile icon={Glyph} />
          <div className="min-w-0 flex-1 py-1">
            <p className="font-semibold text-bone-50 [overflow-wrap:anywhere]">{title}</p>
            {detail && <p className="text-[0.9375rem] text-ash-300 [overflow-wrap:anywhere]">{detail}</p>}
          </div>
          {item.action ? (
            <button
              type="button"
              className={`${BUTTON} shrink-0 text-ember-400 hover:bg-ember-500/10`}
              onClick={() => {
                item.action?.()
                close()
              }}
            >
              {t(alertActionKey(item.kind))}
            </button>
          ) : (
            item.orderId && (
              <button
                type="button"
                className={`${BUTTON} shrink-0 text-ember-400 hover:bg-ember-500/10`}
                onClick={() => {
                  onView(item.orderId!)
                  close()
                }}
              >
                {t('panel.alert.view')}
              </button>
            )
          )}
          <button type="button" aria-label={t('panel.alert.dismiss')} onClick={close} className={`${BUTTON} size-12 shrink-0 px-0 text-ash-300 hover:bg-white/10`}>
            <X size={18} weight="bold" aria-hidden="true" />
          </button>
        </div>
        {/* Tiempo restante: se detiene con la pausa y se reinicia cuando la alerta se vuelve a emitir. */}
        <div
          key={item.at}
          aria-hidden="true"
          className="alert-timer h-0.5 origin-left bg-ember-500/70"
          style={{ animationDuration: `${ms}ms`, animationPlayState: paused ? 'paused' : 'running' }}
        />
      </div>
    </motion.li>
  )
}

export function AlertStack({ onView }: { onView: (orderId: string) => void }) {
  const { t } = useI18n()
  const { visible, hiddenCount } = useAlerts()
  const wide = useMediaQuery('(min-width: 768px)')
  const hidden = useDocumentHidden()
  const origin = wide ? 'right' : 'top'

  // Siempre montada: así el último aviso corre su animación de salida; vacía, no se expone a lectores.
  return (
    <ul
      data-testid="alert-stack"
      data-origin={origin}
      aria-label={t('panel.alert.stack')}
      aria-hidden={visible.length === 0 || undefined}
      className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+4.75rem)] z-(--z-toast) flex flex-col gap-2 px-3 md:inset-x-auto md:right-6 md:w-[380px] md:px-0"
    >
      <AnimatePresence initial={false}>
        {visible.map((item) => (
          <AlertCard key={item.id} item={item} hidden={hidden} origin={origin} onView={onView} />
        ))}
      </AnimatePresence>
      {hiddenCount > 0 && (
        <li className="pointer-events-auto rounded-full border border-hairline bg-coal-800 px-4 py-2 text-center text-[0.9375rem] text-ash-300">
          {t('panel.alert.more', { count: hiddenCount })}
        </li>
      )}
    </ul>
  )
}
