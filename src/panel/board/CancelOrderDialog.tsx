// Confirmación de cancelar una comanda (RF25, CL27): muestra código, mesa y estado actual, avisa que no se puede
// deshacer y arranca con el foco en "Volver", la opción segura. Si mientras está abierto otro dispositivo entrega
// o cancela la comanda, se cierra solo y avisa por `onUnavailable` ("Esta comanda ya no está activa").
import { useEffect, useRef } from 'react'
import { isFinal } from '../../domain/orderStatus'
import { useI18n } from '../../i18n/I18nContext'
import { Dialog } from '../../ui/Dialog'
import { StatusPill } from '../../ui/StatusPill'
import { useBoard } from './BoardContext'
import type { BoardItem } from './BoardContext'

interface CancelOrderDialogProps {
  /** Comanda que se quiere cancelar; `null` = cerrado. */
  orderId: string | null
  onClose: () => void
  /** La comanda dejó de estar activa (o ya no existe) con el modal pedido o abierto. */
  onUnavailable?: () => void
}

export function CancelOrderDialog({ orderId, onClose, onUnavailable }: CancelOrderDialogProps) {
  const { t } = useI18n()
  const { status, items, move } = useBoard()
  const item = orderId ? items.find((candidate) => candidate.order.id === orderId) : undefined
  const active = item !== undefined && !isFinal(item.status)

  // Lo último que se mostró: sostiene el contenido mientras el modal corre su animación de salida.
  const lastShown = useRef<BoardItem | undefined>(undefined)
  useEffect(() => {
    if (item && active) lastShown.current = item
  })
  const shown = active ? item : lastShown.current

  // Comanda cuya cancelación ya se confirmó: que deje de estar activa es lo esperado, no un aviso.
  const confirmed = useRef<string | null>(null)

  // Recién con el tablero cargado se puede afirmar que la comanda ya no está (mientras carga, se espera).
  useEffect(() => {
    if (orderId === null) confirmed.current = null
    if (orderId === null || status !== 'ready' || active || confirmed.current === orderId) return
    onUnavailable?.()
    onClose()
  }, [orderId, status, active, onUnavailable, onClose])

  const confirm = () => {
    if (!shown) return
    confirmed.current = orderId
    void move(shown.order.id, 'cancelled')
    onClose()
  }

  return (
    <Dialog
      open={active}
      onClose={onClose}
      title={t('panel.cancel.title')}
      description={t('panel.cancel.body')}
      initialFocus="[data-autofocus]"
      critical
    >
      {shown && (
        <div className="flex flex-col gap-6">
          <div className="flex min-w-0 flex-col gap-3">
            <p className="flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-1">
              <span className="min-w-0 font-display text-[2rem] leading-none font-extrabold tracking-[0.02em] break-words text-bone-50 uppercase">
                {shown.order.code}
              </span>
              <span className="font-display text-2xl leading-none font-semibold text-bone-50">{t('table.badge', { n: shown.order.tableId })}</span>
            </p>
            <StatusPill status={shown.status} className="self-start" />
          </div>
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button
              type="button"
              data-autofocus=""
              onClick={onClose}
              className="inline-flex min-h-12 items-center justify-center rounded-full border border-hairline px-6 font-semibold text-bone-50 transition-[background-color,transform] duration-120 ease-out-strong hover:bg-white/10 active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100"
            >
              {t('panel.cancel.back')}
            </button>
            <button
              type="button"
              onClick={confirm}
              className="inline-flex min-h-12 items-center justify-center rounded-full bg-chili-400 px-6 font-semibold text-coal-950 transition-[filter,transform] duration-120 ease-out-strong hover:brightness-110 active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100"
            >
              {t('panel.cancel.confirm')}
            </button>
          </div>
        </div>
      )}
    </Dialog>
  )
}
