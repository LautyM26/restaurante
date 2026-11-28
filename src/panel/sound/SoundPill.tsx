// Control de sonido de la barra superior (plan §9.5, RF42, RF45, RF46). Bloqueado: la píldora blanca "Activar sonido"
// (lo único que el personal debe hacer sí o sí); listo: botón redondo que silencia; sin soporte: solo texto.
import { SpeakerHigh, SpeakerSimpleSlash, SpeakerSimpleX, SpeakerSlash } from '@phosphor-icons/react'
import { useI18n } from '../../i18n/I18nContext'
import { useSound } from './SoundContext'

export function SoundPill() {
  const { t } = useI18n()
  const { state, muted, blocked, activate, toggleMuted } = useSound()

  if (state === 'unsupported') {
    return (
      <p className="glass flex h-14 items-center gap-2 rounded-full px-4 text-sm text-ash-300">
        <SpeakerSimpleX aria-hidden="true" weight="fill" className="size-5 shrink-0" />
        {t('panel.sound.unsupported')}
      </p>
    )
  }

  if (state === 'locked') {
    return (
      <button
        type="button"
        onClick={() => void activate()}
        className="flex h-14 items-center gap-2 rounded-full bg-bone-50 px-5 text-coal-950 transition-colors hover:bg-bone-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bone-50"
      >
        <SpeakerSimpleSlash aria-hidden="true" weight="fill" className="size-5 shrink-0" />
        <span className="flex flex-col text-left leading-tight">
          <span className="text-sm font-semibold">{t('panel.sound.enable')}</span>
          {blocked && <span className="text-xs">{t('panel.sound.blocked')}</span>}
        </span>
      </button>
    )
  }

  const Icon = muted ? SpeakerSlash : SpeakerHigh
  return (
    <button
      type="button"
      aria-pressed={muted}
      title={t(muted ? 'panel.sound.muted' : 'panel.sound.on')}
      onClick={toggleMuted}
      className="glass flex size-12 items-center justify-center rounded-full text-bone-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bone-50"
    >
      <Icon aria-hidden="true" weight="fill" className="size-6" />
      <span className="sr-only">{t('panel.sound.mute')}</span>
    </button>
  )
}
