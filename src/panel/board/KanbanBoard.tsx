// Tablero Kanban (plan §3.2, §9.5-§9.6, §10; RF13-RF24, RF35, RF39): las columnas de la estación con sus comandas.
//   >= 768 px: todas las columnas (desde 1024 px en rejilla; en 768-1023 con desplazamiento propio y snap)
//   <  768 px: una sola columna elegida con `ColumnTabs`
// Una tarjeta cancelada que espera "Entendido" se queda en la columna en que estaba (`cancelledFrom`).
// Con la sesión vencida el tablero se atenúa y queda `inert` (RF7). El movimiento entre columnas es solo de
// posición (180 ms); con movimiento reducido no hay animación (MotionConfig `reducedMotion="user"`).
import { useEffect, useMemo, useRef, useState } from 'react'
import { LayoutGroup, motion } from 'motion/react'
import { STATION_COLUMNS, columnFor, groupBoard } from '../../domain/board'
import type { ColumnDef, ColumnId, Station } from '../../domain/board'
import { useI18n } from '../../i18n/I18nContext'
import type { TranslationKey } from '../../i18n/I18nContext'
import { EASE, prefersReducedMotion } from '../../ui/motion'
import { useMediaQuery } from '../../ui/useMediaQuery'
import { useBoard } from './BoardContext'
import type { FocusRequest } from './BoardContext'
import { BOARD_GRID, BoardEmpty, BoardError, BoardSkeleton } from './BoardStates'
import { CancelOrderDialog } from './CancelOrderDialog'
import { ColumnTabs, tabIdFor } from './ColumnTabs'
import { KanbanColumn } from './KanbanColumn'
import { OrderTicket } from './OrderTicket'

/** Cuánto dura el resaltado de la tarjeta a la que se llevó la vista (RF39) y el aviso del modal cerrado (CL27). */
const HIGHLIGHT_MS = 1200
const NOTICE_MS = 6000
const PANEL_ID = 'board-column-panel'
const MOVE_TRANSITION = { layout: { duration: 0.18, ease: EASE.outStrong } }

const titleKey = (station: Station, id: ColumnId) => (station === 'floor' && id === 'ready' ? 'panel.column.readyFloor' : `panel.column.${id}`) as TranslationKey
const emptyKey = (station: Station, id: ColumnId) => (station === 'floor' && id === 'ready' ? 'panel.board.empty.readyFloor' : `panel.board.empty.${id}`) as TranslationKey

export function KanbanBoard({ station }: { station: Station }) {
  const { t } = useI18n()
  const board = useBoard()
  const wide = useMediaQuery('(min-width: 768px)')
  const columns = STATION_COLUMNS[station]
  const groups = useMemo(() => groupBoard(board.items, station, (item) => item.cancelledFrom ?? item.status), [board.items, station])

  // Celular: columna elegida (Cocina empieza en "Nuevos", Salón en "Listas para servir": la primera de cada una).
  const [active, setActive] = useState<ColumnId>(columns[0].id)
  const [cancelId, setCancelId] = useState<string | null>(null)
  const [notice, setNotice] = useState(false)
  const [highlight, setHighlight] = useState<FocusRequest | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const handledFocus = useRef(0)

  // RF39: llevar la vista a la tarjeta (cambiando de columna en celular), enfocarla y resaltarla un instante.
  const { focusRequest, items } = board
  useEffect(() => {
    if (!focusRequest || focusRequest.nonce === handledFocus.current) return
    const item = items.find((candidate) => candidate.order.id === focusRequest.id)
    const column = item ? columnFor(item.cancelledFrom ?? item.status, station) : null
    if (!item || !column) {
      handledFocus.current = focusRequest.nonce // no está en el tablero: nada que mostrar
      return
    }
    if (!wide && column !== active) {
      setActive(column) // el efecto vuelve a correr con la columna ya visible
      return
    }
    const card = Array.from(rootRef.current?.querySelectorAll<HTMLElement>('[data-order-id]') ?? []).find((node) => node.dataset.orderId === focusRequest.id)
    if (!card) return
    handledFocus.current = focusRequest.nonce
    card.focus({ preventScroll: true })
    card.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
    setHighlight(focusRequest)
  }, [focusRequest, items, active, wide, station])

  useEffect(() => {
    if (!highlight) return
    const timer = setTimeout(() => setHighlight(null), HIGHLIGHT_MS)
    return () => clearTimeout(timer)
  }, [highlight])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(false), NOTICE_MS)
    return () => clearTimeout(timer)
  }, [notice])

  const renderColumn = (definition: ColumnDef) => {
    const entries = groups[definition.id]
    return (
      <KanbanColumn
        key={definition.id}
        id={definition.id}
        title={t(titleKey(station, definition.id))}
        count={entries.length}
        emptyText={t(emptyKey(station, definition.id))}
        className={wide ? 'md:w-[calc(50%-0.375rem)] md:shrink-0 md:snap-start lg:w-auto' : ''}
      >
        {entries.map((item) => (
          <motion.li key={item.order.id} layout="position" layoutId={item.order.id} transition={MOVE_TRANSITION}>
            <OrderTicket
              item={item}
              station={station}
              compact={definition.compact}
              now={board.now}
              highlighted={highlight?.id === item.order.id}
              onAction={(id, to) => void board.move(id, to)}
              onCancel={setCancelId}
              onAcknowledge={board.acknowledgeCancel}
            />
          </motion.li>
        ))}
      </KanbanColumn>
    )
  }

  let content
  if (board.status === 'loading') content = <BoardSkeleton station={station} />
  else if (board.status === 'error') content = <BoardError offline={board.connection !== 'live'} onRetry={board.reload} />
  else if (board.items.length === 0) content = <BoardEmpty updatedAt={board.lastUpdatedAt} />
  else if (wide) {
    content = (
      <div
        className={`flex min-h-0 flex-1 snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain pb-1 lg:overflow-visible ${BOARD_GRID[station]} lg:grid-rows-[minmax(0,1fr)]`}
      >
        {columns.map(renderColumn)}
      </div>
    )
  } else {
    const current = columns.find((definition) => definition.id === active) ?? columns[0]
    content = (
      <>
        <ColumnTabs
          idPrefix="board"
          panelId={PANEL_ID}
          value={current.id}
          onChange={setActive}
          tabs={columns.map((definition) => ({ id: definition.id, label: t(titleKey(station, definition.id)), count: groups[definition.id].length }))}
        />
        <div id={PANEL_ID} role="tabpanel" aria-labelledby={tabIdFor('board', current.id)} className="min-h-0 flex-1">
          {renderColumn(current)}
        </div>
      </>
    )
  }

  return (
    <div ref={rootRef} className="flex min-h-0 flex-1 flex-col gap-3">
      <LayoutGroup>
        <div
          data-testid="kanban-board"
          inert={board.frozen}
          className={`flex min-h-0 flex-1 flex-col gap-3 transition-opacity duration-200 motion-reduce:transition-none ${board.frozen ? 'opacity-55' : ''}`}
        >
          {content}
        </div>
      </LayoutGroup>
      {/* Región viva siempre presente: el aviso se anuncia al cambiar su texto. El sistema de alertas llega en T7. */}
      <p role="status" className={notice ? 'rounded-2xl border border-hairline bg-coal-800 px-4 py-3 text-bone-50' : 'sr-only'}>
        {notice && t('panel.board.noLongerActive')}
      </p>
      <CancelOrderDialog orderId={cancelId} onClose={() => setCancelId(null)} onUnavailable={() => setNotice(true)} />
    </div>
  )
}
