// Franja "Llamadas" del Salón (plan §9.5 CallsStrip, RF55, RF56): fichas píldora "Mesa 12 · hace 2 min · Atendida" sobre
// el tablero, con desplazamiento horizontal propio si no entran. No se dibuja si no hay llamadas abiertas.
import { BellRinging } from '@phosphor-icons/react'
import { elapsedMinutes } from '../../domain/board'
import { useI18n } from '../../i18n/I18nContext'
import { usePanelServices } from '../../services/PanelServicesContext'
import { useNow } from '../../state/useNow'
import { useCalls } from './CallsContext'

/** Cada cuánto se actualiza el "hace N min". */
const TICK_MS = 30_000

export function CallsStrip() {
  const { t } = useI18n()
  const { realtime } = usePanelServices()
  const { calls, resolve, resolveFailed } = useCalls()
  const now = useNow(TICK_MS) + realtime.serverOffsetMs()
  if (calls.length === 0) return null

  return (
    <section data-calls-strip className="flex flex-col gap-2 px-4 pb-3 md:px-6">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="flex shrink-0 items-center gap-1.5 text-sm font-semibold tracking-wide text-ash-300 uppercase">
          <BellRinging size={18} weight="fill" />
          {t('panel.calls.title')}
        </span>
        <ul aria-label={t('panel.calls.title')} className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto py-1">
          {calls.map((call) => (
            <li
              key={call.callId}
              className="flex shrink-0 items-center gap-2.5 rounded-full border border-ember-400/50 bg-coal-800 py-1 pr-1 pl-4 text-[0.9375rem] text-bone-50"
            >
              <span className="font-display text-lg font-extrabold tabular-nums">{t('panel.calls.table', { table: call.tableId })}</span>
              <span className="text-ash-300 tabular-nums">{t('panel.calls.since', { min: elapsedMinutes(call.at, now) })}</span>
              <button
                type="button"
                aria-label={t('panel.calls.resolveLabel', { table: call.tableId })}
                onClick={() => void resolve(call.callId)}
                className="inline-flex min-h-12 items-center rounded-full bg-bone-50 px-4 text-[0.9375rem] font-semibold text-coal-950 transition-transform duration-120 ease-out-strong active:scale-[0.97] motion-reduce:active:scale-100"
              >
                {t('panel.calls.resolve')}
              </button>
            </li>
          ))}
        </ul>
      </div>
      {resolveFailed && (
        <p role="alert" className="text-sm text-chili-400">
          {t('panel.calls.error')}
        </p>
      )}
    </section>
  )
}
