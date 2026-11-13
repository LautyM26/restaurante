// Cáscara del panel (plan §3, §9.6): barra superior + aviso sin conexión + resumen de cifras + tablero. Las cifras y la
// hora de la última actualización salen del estado del tablero. Desde 768 px la cáscara ocupa la pantalla y solo se
// desplazan las columnas; en celular la página se desplaza normalmente.
import { RESTAURANT } from '../../config'
import { useI18n } from '../../i18n/I18nContext'
import { useBoard } from '../board/BoardContext'
import { KanbanBoard } from '../board/KanbanBoard'
import { useStation } from '../station/StationContext'
import { KpiStrip } from './KpiStrip'
import { OfflineBanner } from './OfflineBanner'
import { PanelTopBar } from './PanelTopBar'

export function PanelShell() {
  const { t } = useI18n()
  const { station } = useStation()
  const { counts, lastUpdatedAt } = useBoard()
  if (!station) return null

  return (
    <div className="flex min-h-svh flex-col bg-coal-950 text-bone-50 md:h-svh md:overflow-hidden">
      <PanelTopBar updatedAt={lastUpdatedAt} />
      <OfflineBanner />
      <KpiStrip station={station} counts={counts} />
      <main className="flex min-h-0 flex-1 flex-col px-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:px-6">
        <h1 className="sr-only">
          {RESTAURANT.name} · {t(station === 'kitchen' ? 'panel.station.kitchen' : 'panel.station.floor')}
        </h1>
        <KanbanBoard station={station} />
      </main>
    </div>
  )
}
