// Aviso persistente sin conexión (RF51): aparece cuando la conexión lleva OFFLINE_ESCALATE_MS sin estar en vivo y
// desaparece al volver. Al aparecer suena el cue de conexión, una vez por corte.
import { useEffect, useState } from 'react'
import { WarningCircle } from '@phosphor-icons/react'
import { OFFLINE_ESCALATE_MS } from '../../config'
import { useI18n } from '../../i18n/I18nContext'
import { useSound } from '../sound/SoundContext'
import { useConnection } from './useConnection'

export function OfflineBanner() {
  const { t } = useI18n()
  const status = useConnection()
  const live = status === 'live'
  const { play } = useSound()
  const [escalated, setEscalated] = useState(false)

  // El plazo cuenta desde que se pierde la conexión: pasar de "reconectando" a "sin conexión" no lo reinicia.
  useEffect(() => {
    if (live) {
      setEscalated(false)
      return
    }
    const timer = setTimeout(() => {
      setEscalated(true)
      play('connection')
    }, OFFLINE_ESCALATE_MS)
    return () => clearTimeout(timer)
  }, [live, play])

  if (!escalated || live) return null
  return (
    <div role="status" className="mx-4 mt-3 flex items-start gap-3 rounded-2xl border border-chili-400/40 bg-coal-800 px-4 py-3 text-bone-50 md:mx-6">
      <WarningCircle aria-hidden="true" weight="fill" className="mt-0.5 size-6 shrink-0 text-chili-400" />
      <p className="text-base leading-snug">{t('panel.connection.banner')}</p>
    </div>
  )
}
