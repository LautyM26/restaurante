// Cáscara del panel (plan §3, §9.6): barra superior + aviso sin conexión + resumen de cifras + tablero. Las cifras y la
// hora de la última actualización salen del estado del tablero. Desde 768 px la cáscara ocupa la pantalla y solo se
// desplazan las columnas; en celular la página se desplaza normalmente.
import { RESTAURANT } from '../../config'
import { useI18n } from '../../i18n/I18nContext'
import { titleCount } from '../../domain/board'
import { AlertDialogHost } from '../alerts/AlertDialogHost'
import { AlertStack } from '../alerts/AlertStack'
import { useAlerts } from '../alerts/AlertsContext'
import { useBoard } from '../board/BoardContext'
import { useCalls } from '../calls/CallsContext'
import { CallsStrip } from '../calls/CallsStrip'
import { KanbanBoard } from '../board/KanbanBoard'
import { useStation } from '../station/StationContext'
import { KpiStrip } from './KpiStrip'
import { OfflineBanner } from './OfflineBanner'
import { PanelTopBar } from './PanelTopBar'
import { useTitleBadge } from './useTitleBadge'
import { useWakeLock } from './useWakeLock'

export function PanelShell() {
  const { t } = useI18n()
  const { station } = useStation()
  const { items, lastUpdatedAt, counts, focusOrder, acknowledgeCancel } = useBoard()
  const { criticalPending } = useAlerts()
  const calls = useCalls()
  const pending = station ? titleCount(items.map((item) => ({ ...item.order, status: item.status })), station) : 0
  useTitleBadge(pending, station ?? 'kitchen')
  useWakeLock()
  if (!station) return null

  return (
    <div className="flex min-h-svh flex-col bg-coal-950 text-bone-50 md:h-svh md:overflow-hidden">
      <PanelTopBar updatedAt={lastUpdatedAt} criticalPending={criticalPending} />
      <OfflineBanner />
      <KpiStrip station={station} counts={counts} callsCount={calls.enabled ? calls.count : undefined} />
      <CallsStrip />
      <main className="flex min-h-0 flex-1 flex-col px-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:px-6">
        <h1 className="sr-only">
          {RESTAURANT.name} · {t(station === 'kitchen' ? 'panel.station.kitchen' : 'panel.station.floor')}
        </h1>
        <KanbanBoard station={station} />
      </main>
      <AlertStack onView={focusOrder} />
      <AlertDialogHost onAcknowledgeCancel={acknowledgeCancel} />
    </div>
  )
}
