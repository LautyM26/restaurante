// Cáscara del panel (plan §3, §9.6): barra superior + aviso sin conexión + resumen de cifras + región provisoria del
// tablero. Las cifras llegan por props desde el estado del tablero; el tablero real llega en T6.
import type { BoardCounts } from '../../domain/board'
import { RESTAURANT } from '../../config'
import { useI18n } from '../../i18n/I18nContext'
import { useStation } from '../station/StationContext'
import { KpiStrip } from './KpiStrip'
import { OfflineBanner } from './OfflineBanner'
import { PanelTopBar } from './PanelTopBar'

const NO_COUNTS: BoardCounts = { new: 0, inProgress: 0, ready: 0, inKitchen: 0, delayed: 0 }

export function PanelShell({ counts = NO_COUNTS, updatedAt = null }: { counts?: BoardCounts; updatedAt?: number | null }) {
  const { t } = useI18n()
  const { station } = useStation()
  if (!station) return null

  return (
    <div className="flex min-h-svh flex-col bg-coal-950 text-bone-50">
      <PanelTopBar updatedAt={updatedAt} />
      <OfflineBanner />
      <KpiStrip station={station} counts={counts} />
      <main className="flex-1 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:px-6">
        <h1 className="sr-only">
          {RESTAURANT.name} · {t(station === 'kitchen' ? 'panel.station.kitchen' : 'panel.station.floor')}
        </h1>
      </main>
    </div>
  )
}
