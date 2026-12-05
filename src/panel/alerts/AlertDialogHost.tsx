// Modal de alertas críticas (plan §9.5, RF35-RF36): una cancelación de una comanda ya en marcha exige "Entendido".
// Es un `alertdialog`: sin Escape ni toque en el fondo. Muestra de a una, en orden de llegada, con "1 de 3" cuando
// hay varias; "Entendido" saca la actual y avisa al tablero para que retire la tarjeta sellada.
import { WarningOctagon } from '@phosphor-icons/react'
import { useRef } from 'react'
import type { AlertItem } from '../../domain/alertQueue'
import { useI18n } from '../../i18n/I18nContext'
import type { TranslationKey } from '../../i18n/I18nContext'
import { Dialog } from '../../ui/Dialog'
import { PillAction } from '../../ui/PillAction'
import { useAlerts } from './AlertsContext'

export function AlertDialogHost({ onAcknowledgeCancel }: { onAcknowledgeCancel: (orderId: string) => void }) {
  const { t } = useI18n()
  const { current, criticalPosition, ack } = useAlerts()

  // Sostiene el contenido mientras el modal corre su animación de salida.
  const lastShown = useRef<AlertItem | undefined>(undefined)
  if (current) lastShown.current = current
  const shown = current ?? lastShown.current

  const acknowledge = () => {
    if (!current) return
    ack(current.id)
    if (current.orderId) onAcknowledgeCancel(current.orderId)
  }

  const vars = shown?.vars ?? {}
  const previous = t(`status.${vars.previous}` as TranslationKey)
  return (
    <Dialog
      open={current !== undefined}
      role="alertdialog"
      critical
      title={t('panel.alert.critical.title', { code: vars.code ?? '' })}
      description={t('panel.alert.critical.body', { table: vars.table ?? '', previous })}
      initialFocus="[data-autofocus]"
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3 text-ash-300">
          <WarningOctagon size={28} weight="fill" aria-hidden="true" className="text-chili-400" />
          {criticalPosition.total > 1 && (
            <p className="font-semibold tabular-nums">{t('panel.alert.critical.position', { index: criticalPosition.index, total: criticalPosition.total })}</p>
          )}
        </div>
        <PillAction data-autofocus="" onClick={acknowledge}>
          {t('panel.alert.critical.ack')}
        </PillAction>
      </div>
    </Dialog>
  )
}
