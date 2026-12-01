// "Llamar al mozo" (RF54-RF58; plan §5.9, §9.5): píldora de vidrio de 44 px junto a la insignia de la mesa y en el
// aviso de demora. Solo existe con una mesa verificada (la carta sin QR válido es de solo lectura). Al enviarse dice
// "Avisamos al mozo" (también por una región de estado propia) y queda apagada durante el enfriamiento; si falla,
// explica el motivo y pasa a "Reintentar" (RF58).
import { BellRinging, CheckCircle } from '@phosphor-icons/react'
import { useI18n } from '../../i18n/I18nContext'
import { useCallWaiter } from '../../state/useCallWaiter'

export function CallWaiterButton({ className = '' }: { className?: string }) {
  const { t } = useI18n()
  const { available, status, call } = useCallWaiter()
  if (!available) return null

  const sent = status === 'sent'
  const label = sent ? t('table.callWaiter.sent') : status === 'error' ? t('table.callWaiter.retry') : t('table.callWaiter')
  const Icon = sent ? CheckCircle : BellRinging

  return (
    <div className={`flex min-w-0 flex-col items-start gap-1.5 ${className}`.trim()}>
      <button
        type="button"
        disabled={sent}
        aria-busy={status === 'sending' || undefined}
        onClick={() => void call()}
        className="glass inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-[0.9375rem] font-semibold text-bone-50 transition-opacity disabled:text-herb-400 disabled:opacity-90"
      >
        <Icon size={20} weight={sent ? 'fill' : 'bold'} aria-hidden="true" className="shrink-0" />
        <span className="truncate">{label}</span>
      </button>
      {/* Región de estado siempre presente: el texto que entra después sí se anuncia. */}
      <span role="status" className="sr-only">
        {sent ? t('table.callWaiter.sent') : ''}
      </span>
      {status === 'error' && (
        <p role="alert" className="max-w-[28ch] text-[0.8125rem] leading-snug text-chili-400">
          {t('table.callWaiter.error')}
        </p>
      )}
    </div>
  )
}
