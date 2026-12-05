// Líneas de una comanda (plan §9.5 OrderTicket): "2×" + plato, opciones en una línea, nota de la línea destacada y,
// al final, la nota general del pedido. Nada se corta (CL19): los textos largos se parten.
import { NotePencil } from '@phosphor-icons/react'
import type { Order } from '../../domain/types'
import { useI18n } from '../../i18n/I18nContext'

/** Bloque de nota: fondo cálido y borde izquierdo de brasa; el rótulo va en texto, no solo en el ícono. */
function Note({ label, text }: { label: string; text: string }) {
  return (
    <div data-note="" className="mt-1.5 flex min-w-0 items-start gap-2 border-l-[3px] border-ember-500 bg-[#3b2014] py-1.5 pr-2 pl-2.5">
      <NotePencil size={18} weight="bold" aria-hidden="true" className="mt-0.5 shrink-0 text-ember-300" />
      <p className="min-w-0 text-[0.9375rem] leading-[1.4] font-medium text-bone-50">
        <span className="mr-1.5 text-ash-300">{label}</span>
        <span className="break-words">{text}</span>
      </p>
    </div>
  )
}

export function TicketLines({ order }: { order: Order }) {
  const { t, localize } = useI18n()

  return (
    <div className="min-w-0">
      <ul className="flex flex-col gap-2.5">
        {order.items.map((line) => (
          <li key={line.lineId} className="min-w-0">
            <p className="flex items-baseline gap-2 text-[1.0625rem] leading-[1.3]">
              <span className="shrink-0 font-display font-semibold text-bone-50 tabular-nums">{line.quantity}×</span>
              <span className="min-w-0 font-semibold break-words text-bone-50">{localize(line.name)}</span>
            </p>
            {line.options.length > 0 && (
              <p className="mt-0.5 pl-[calc(1ch+0.5rem)] text-[0.9375rem] leading-[1.35] break-words text-ash-300">
                {line.options.map((option) => localize(option.name)).join(' · ')}
              </p>
            )}
            {line.note && <Note label={t('panel.ticket.note')} text={line.note} />}
          </li>
        ))}
      </ul>
      {order.note && <Note label={t('panel.ticket.orderNote')} text={order.note} />}
    </div>
  )
}
