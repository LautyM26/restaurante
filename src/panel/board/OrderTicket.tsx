// Tarjeta "comanda" (plan §9.5 OrderTicket, RF16-RF24, RF35, RF47): lo que cocina y salón necesitan de un vistazo.
// Presentacional: recibe la comanda del tablero y avisa lo que se toca (acción, cancelar, "Entendido"); quien la
// usa decide qué hacer con el movimiento. Estados: normal, guardando, demorada, compacta (Salón, "En cocina") y
// cancelada con sello (las acciones quedan `inert` y solo "Entendido" responde).
import { Timer } from '@phosphor-icons/react'
import { elapsedMinutes, enteredStatusAt, primaryAction } from '../../domain/board'
import type { Station } from '../../domain/board'
import { isDelayed } from '../../domain/delay'
import type { OrderStatus } from '../../domain/types'
import { useI18n } from '../../i18n/I18nContext'
import { PillAction } from '../../ui/PillAction'
import { StatusPill } from '../../ui/StatusPill'
import type { BoardItem } from './BoardContext'
import { TicketLines } from './TicketLines'

interface OrderTicketProps {
  item: BoardItem
  station: Station
  /** Tarjeta compacta: sin acción principal y con el detalle plegado (Salón, "En cocina"). */
  compact: boolean
  /** Hora del tablero en ms (corregida con la del servidor, CL29). */
  now: number
  /** Resalta el borde un instante (RF39). */
  highlighted: boolean
  onAction: (id: string, to: OrderStatus) => void
  onCancel: (id: string) => void
  onAcknowledge: (id: string) => void
}

export function OrderTicket({ item, station, compact, now, highlighted, onAction, onCancel, onAcknowledge }: OrderTicketProps) {
  const { t, formatTime } = useI18n()
  const { order, status, moving } = item
  const acknowledging = item.cancelAck === 'pending'
  const action = acknowledging || compact ? null : primaryAction(status, station)
  const delayed = isDelayed({ ...order, status }, now)
  const dishes = order.items.reduce((total, line) => total + line.quantity, 0)
  const byCustomer = order.statusHistory.findLast((entry) => entry.status === 'cancelled')?.by === 'customer'

  const ago = (fromIso: string) => {
    const minutes = elapsedMinutes(fromIso, now)
    return minutes === 0 ? t('panel.ticket.now') : t('panel.ticket.ago', { count: minutes })
  }

  const table = (
    <p className={`font-display leading-none font-semibold text-bone-50 ${station === 'floor' ? 'text-[2rem]' : 'text-2xl'}`}>
      {t('table.badge', { n: order.tableId })}
    </p>
  )
  const code = (
    <h3 className="min-w-0 font-display text-[1.75rem] leading-none font-extrabold tracking-[0.02em] break-words text-bone-50 uppercase">{order.code}</h3>
  )

  return (
    <article
      data-order-id={order.id}
      data-delayed={delayed || undefined}
      data-highlight={highlighted || undefined}
      tabIndex={-1}
      aria-label={t('panel.ticket.label', { code: order.code, table: order.tableId })}
      className={`ticket ${acknowledging ? 'min-h-48' : ''}`}
    >
      <div inert={acknowledging} className={`flex min-w-0 flex-col gap-3 p-3 md:p-4 ${delayed ? 'pl-4 md:pl-5' : ''}`}>
        <header className="flex min-w-0 flex-col gap-1.5">
          <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            {station === 'floor' ? (
              <>
                {table}
                {code}
              </>
            ) : (
              <>
                {code}
                {table}
              </>
            )}
          </div>
          <p className="text-[0.9375rem] text-ash-300 tabular-nums">{`${formatTime(order.createdAt)} · ${ago(order.createdAt)}`}</p>
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
            <StatusPill status={status} />
            {status !== 'pending' && <span className="text-[0.9375rem] text-ash-500 tabular-nums">{ago(enteredStatusAt(order))}</span>}
            {delayed && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-chili-400/12 py-1 pr-3 pl-2 text-[0.8125rem] font-semibold text-chili-400 tabular-nums">
                <Timer size={16} weight="bold" aria-hidden="true" />
                {t('panel.ticket.delayed', { count: elapsedMinutes(order.createdAt, now) })}
              </span>
            )}
          </div>
        </header>

        {compact ? (
          <details className="group min-w-0">
            <summary className="flex min-h-12 cursor-pointer items-center text-[0.9375rem] font-medium text-ash-300 tabular-nums">
              {t('panel.ticket.dishes', { count: dishes })}
            </summary>
            <TicketLines order={order} />
          </details>
        ) : (
          <TicketLines order={order} />
        )}

        {!acknowledging && (
          <footer className="flex flex-col gap-1">
            {action && (
              <PillAction
                variant={action.emphasis === 'secondary' ? 'secondary' : 'primary'}
                loading={moving}
                aria-label={`${t(`panel.action.${action.label}`)} ${order.code}`}
                onClick={() => onAction(order.id, action.to)}
              >
                {t(`panel.action.${action.label}`)}
              </PillAction>
            )}
            <button
              type="button"
              disabled={moving}
              aria-label={`${t('panel.action.cancel')} ${order.code}`}
              onClick={() => onCancel(order.id)}
              className="inline-flex min-h-12 items-center self-start rounded-full px-3 text-[0.9375rem] font-semibold text-chili-400 transition-[background-color,transform] duration-120 ease-out-strong hover:bg-chili-400/10 active:scale-[0.97] disabled:text-ash-500 disabled:hover:bg-transparent motion-reduce:transition-none motion-reduce:active:scale-100"
            >
              {t('panel.action.cancel')}
            </button>
          </footer>
        )}
      </div>

      {acknowledging && (
        <div className="ticket-veil">
          <p className="ticket-stamp">{t(byCustomer ? 'panel.ticket.cancelledByCustomer' : 'panel.ticket.cancelled')}</p>
          <PillAction onClick={() => onAcknowledge(order.id)}>{t('panel.ticket.ack')}</PillAction>
        </div>
      )}
    </article>
  )
}
