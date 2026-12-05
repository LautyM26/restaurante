// Resumen de cifras (plan §9.5 KpiStrip, RF19): cifras gigantes sin cajas, con divisores diagonales decorativos
// entre ellas (ocultos en celular). Cada cifra también es texto ("3 nuevas") para el lector de pantalla.
// Las cifras reales las calcula `boardCounts` en el estado del tablero y llegan por `counts` (T6); acá solo se presentan.
import type { BoardCounts, Station } from '../../domain/board'
import { useI18n } from '../../i18n/I18nContext'

type Metric = 'new' | 'preparing' | 'ready' | 'inKitchen' | 'delayed' | 'calls'
type Tone = 'normal' | 'ok' | 'alert'

const METRICS: Record<Station, readonly Metric[]> = {
  kitchen: ['new', 'preparing', 'ready', 'delayed'],
  floor: ['ready', 'inKitchen', 'delayed'],
}

// `calls` no sale de las comandas: llega aparte (`callsCount`).
const VALUE: Record<Exclude<Metric, 'calls'>, (counts: BoardCounts) => number> = {
  new: (c) => c.new,
  preparing: (c) => c.inProgress,
  ready: (c) => c.ready,
  inKitchen: (c) => c.inKitchen,
  delayed: (c) => c.delayed,
}

const toneOf = (metric: Metric, value: number): Tone =>
  (metric === 'delayed' || metric === 'calls') && value > 0 ? 'alert' : metric === 'ready' ? 'ok' : 'normal'

const TONE_CLASS: Record<Tone, string> = { normal: 'text-bone-50', ok: 'text-herb-400', alert: 'text-chili-400' }

/** `callsCount` (llamadas de mesa abiertas, RF19 [P12]) solo cuenta en Salón; sin él, no hay cifra de llamadas. */
export function KpiStrip({ station, counts, callsCount }: { station: Station; counts: BoardCounts; callsCount?: number }) {
  const { t } = useI18n()
  const metrics = station === 'floor' && callsCount !== undefined ? [...METRICS.floor, 'calls' as const] : METRICS[station]

  return (
    <ul aria-label={t('panel.kpi.label')} className="flex items-end justify-between gap-2 px-4 py-4 md:justify-start md:gap-0 md:px-6 md:py-6">
      {metrics.map((metric, index, all) => {
        const value = metric === 'calls' ? (callsCount ?? 0) : VALUE[metric](counts)
        const tone = toneOf(metric, value)
        return (
          <li key={metric} data-tone={tone} className="relative min-w-0 flex-1 md:flex-none md:pr-16 md:pl-8 md:first:pl-0">
            <span className="sr-only">{t(`panel.kpi.${metric}.count` as 'panel.kpi.new.count', { count: value })}</span>
            <span aria-hidden="true" className={`block font-display text-5xl leading-none font-extrabold tabular-nums md:text-7xl ${TONE_CLASS[tone]}`}>
              {value}
            </span>
            <span aria-hidden="true" className="mt-1 block truncate text-xs text-ash-300 md:text-base">
              {t(`panel.kpi.${metric}` as 'panel.kpi.new')}
            </span>
            {index < all.length - 1 && <span aria-hidden="true" className="kpi-divider" data-tilt={index % 2 === 0 ? 'up' : 'down'} />}
          </li>
        )
      })}
    </ul>
  )
}
