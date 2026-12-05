// Pestañas de columna del celular (plan §9.6, RF14): una columna por vez. Patrón WAI-ARIA de pestañas con
// activación automática: las flechas mueven el foco y seleccionan; solo la activa entra en el orden de tabulación.
import { useRef } from 'react'
import type { KeyboardEvent } from 'react'
import type { ColumnId } from '../../domain/board'
import { useI18n } from '../../i18n/I18nContext'

export interface ColumnTab {
  id: ColumnId
  label: string
  count: number
}

interface ColumnTabsProps {
  tabs: readonly ColumnTab[]
  value: ColumnId
  onChange: (id: ColumnId) => void
  /** Prefijo de los `id` de las pestañas (`${idPrefix}-tab-${columna}`), para que el panel las nombre. */
  idPrefix?: string
  /** `id` del panel que gobiernan las pestañas; si no hay panel, se omite `aria-controls`. */
  panelId?: string
}

export const tabIdFor = (idPrefix: string, column: ColumnId) => `${idPrefix}-tab-${column}`

export function ColumnTabs({ tabs, value, onChange, idPrefix = 'columns', panelId }: ColumnTabsProps) {
  const { t } = useI18n()
  const refs = useRef(new Map<ColumnId, HTMLButtonElement>())

  const go = (index: number) => {
    const next = tabs[(index + tabs.length) % tabs.length]
    onChange(next.id)
    refs.current.get(next.id)?.focus()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const target =
      event.key === 'ArrowRight' ? index + 1 : event.key === 'ArrowLeft' ? index - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : null
    if (target === null) return
    event.preventDefault()
    go(target)
  }

  return (
    <div role="tablist" aria-label={t('panel.board.tabs')} className="flex gap-1 overflow-x-auto rounded-full border border-hairline bg-coal-900 p-1">
      {tabs.map((tab, index) => {
        const selected = tab.id === value
        return (
          <button
            key={tab.id}
            ref={(node) => {
              if (node) refs.current.set(tab.id, node)
              else refs.current.delete(tab.id)
            }}
            id={tabIdFor(idPrefix, tab.id)}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={selected ? panelId : undefined}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab.id)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={`inline-flex min-h-12 min-w-fit flex-1 items-center justify-center gap-2 rounded-full px-4 text-[0.9375rem] font-semibold whitespace-nowrap transition-[background-color,color,transform] duration-120 ease-out-strong active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 ${
              selected ? 'bg-coal-700 text-bone-50 shadow-[inset_0_-2px_0_0_var(--color-ember-500)]' : 'text-ash-300 hover:text-bone-50'
            }`}
          >
            {tab.label}{' '}
            <span className="font-display text-lg leading-none font-semibold tabular-nums">{tab.count}</span>
          </button>
        )
      })}
    </div>
  )
}
