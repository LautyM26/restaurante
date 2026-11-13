// Columna del tablero (plan §9.5 KanbanColumn, RF14, RF18): una `section` con su nombre y cantidad, un encabezado
// fijo (borde superior del tono del estado, ícono, nombre y contador) y un cuerpo que se desplaza solo. El cuerpo
// se desvanece abajo únicamente cuando hay más contenido para ver (`data-overflow`).
import { useCallback, useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { CookingPot } from '@phosphor-icons/react'
import type { ColumnId } from '../../domain/board'
import { useI18n } from '../../i18n/I18nContext'
import { STATUS_ICON } from '../../ui/StatusPill'

const COLUMN_ICON = {
  new: STATUS_ICON.pending,
  accepted: STATUS_ICON.accepted,
  preparing: STATUS_ICON.preparing,
  ready: STATUS_ICON.ready,
  inKitchen: CookingPot,
} as const

/** Tono decorativo del borde superior (el significado va en el texto y en el ícono). */
const COLUMN_TONE: Record<ColumnId, string> = {
  new: 'border-t-ember-500',
  accepted: 'border-t-ash-300',
  preparing: 'border-t-ember-300',
  ready: 'border-t-herb-400',
  inKitchen: 'border-t-ember-300',
}

interface KanbanColumnProps {
  id: ColumnId
  title: string
  count: number
  /** Texto del estado vacío de esta columna. */
  emptyText: string
  /** Las tarjetas, cada una dentro de su `<li>`. */
  children?: ReactNode
  className?: string
}

export function KanbanColumn({ id, title, count, emptyText, children, className = '' }: KanbanColumnProps) {
  const { t } = useI18n()
  const Glyph = COLUMN_ICON[id]
  const bodyRef = useRef<HTMLDivElement>(null)

  /** Marca si hay contenido oculto más abajo, para mostrar el desvanecido. */
  const syncOverflow = useCallback(() => {
    const body = bodyRef.current
    if (!body) return
    const hidden = body.scrollHeight - body.clientHeight - body.scrollTop > 1
    body.dataset.overflow = String(hidden)
  }, [])

  useEffect(() => {
    syncOverflow()
    const body = bodyRef.current
    if (!body || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(syncOverflow)
    observer.observe(body)
    if (body.firstElementChild) observer.observe(body.firstElementChild)
    return () => observer.disconnect()
  }, [syncOverflow, count])

  return (
    <section
      data-column={id}
      aria-label={t('panel.board.column', { name: title, count })}
      className={`flex min-h-0 min-w-0 flex-col rounded-column border-t-2 bg-coal-900 p-2 ${COLUMN_TONE[id]} ${className}`.trim()}
    >
      <header className="flex items-center gap-2 px-2 pt-1 pb-3">
        <Glyph size={20} weight="fill" aria-hidden="true" className="shrink-0 text-ash-300" />
        <h2 className="flex min-w-0 flex-1 items-baseline justify-between gap-2 text-[0.9375rem] font-medium tracking-[0.01em] text-ash-300">
          <span className="min-w-0 break-words">{title}</span>
          <span aria-hidden="true" className="font-display text-[2rem] leading-[0.9] font-semibold tracking-[-0.02em] text-bone-50 tabular-nums">
            {count}
          </span>
        </h2>
      </header>
      <div
        ref={bodyRef}
        data-column-body=""
        onScroll={syncOverflow}
        className="column-fade min-h-0 flex-1 overflow-y-auto overscroll-contain"
      >
        {count === 0 || !children ? (
          <p className="px-2 py-6 text-center text-[0.9375rem] text-ash-500">{emptyText}</p>
        ) : (
          <ol className="flex flex-col gap-2">{children}</ol>
        )}
      </div>
    </section>
  )
}
