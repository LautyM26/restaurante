// Estados del tablero que no son el tablero (RF13): cargando (esqueleto con la forma de las columnas), error de
// carga con "Reintentar" y vacío general. El esqueleto es decorativo; el aviso para el lector de pantalla es texto.
import { STATION_COLUMNS } from '../../domain/board'
import type { Station } from '../../domain/board'
import { useI18n } from '../../i18n/I18nContext'
import { GlowButton } from '../../ui/GlowButton'
import { Skeleton } from '../../ui/Skeleton'

/** Rejilla del tablero a partir de 1024 px (plan §9.6); por debajo, las columnas se desplazan o se eligen con pestañas. */
export const BOARD_GRID: Record<Station, string> = {
  kitchen: 'lg:grid lg:grid-cols-4',
  floor: 'lg:grid lg:grid-cols-[1.4fr_1fr]',
}

export function BoardSkeleton({ station }: { station: Station }) {
  const { t } = useI18n()
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <p role="status" className="sr-only">
        {t('panel.board.loading')}
      </p>
      <div className={`grid min-h-0 flex-1 grid-cols-1 gap-3 md:grid-cols-2 ${BOARD_GRID[station]}`}>
        {STATION_COLUMNS[station].map((column, index) => (
          <div
            key={column.id}
            data-skeleton-column=""
            className={`flex min-h-64 flex-col gap-2 rounded-column bg-coal-900 p-2 ${index > 1 ? 'hidden lg:flex' : ''}`}
          >
            <Skeleton className="h-8 w-2/5 rounded-full" />
            <Skeleton className="h-40 rounded-row" />
            <Skeleton className="h-28 rounded-row" />
          </div>
        ))}
      </div>
    </div>
  )
}

export function BoardError({ offline, onRetry }: { offline: boolean; onRetry: () => void }) {
  const { t } = useI18n()
  return (
    <div role="alert" className="flex flex-1 flex-col items-center justify-center gap-5 px-4 py-16 text-center">
      <p className="max-w-md text-lg text-bone-50">{t(offline ? 'panel.board.errorOffline' : 'panel.board.error')}</p>
      <GlowButton onClick={onRetry}>{t('common.retry')}</GlowButton>
    </div>
  )
}

export function BoardEmpty({ updatedAt }: { updatedAt: number | null }) {
  const { t, formatTime } = useI18n()
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 px-4 py-16 text-center">
      <p className="font-display text-3xl font-extrabold tracking-wide text-bone-50 uppercase">{t('panel.board.emptyAll')}</p>
      {updatedAt !== null && <p className="text-ash-300 tabular-nums">{t('panel.connection.updated', { time: formatTime(new Date(updatedAt).toISOString()) })}</p>}
    </div>
  )
}
