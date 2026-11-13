// Píldora de conexión (RF50): "En vivo" SOLO cuando la conexión está viva. Si no, dice la verdad ("Reconectando…" /
// "Sin conexión") y desde cuándo son los datos que se ven ("Actualizado 21:04"). El estado va en texto, no solo en color.
import { formatTime } from '../../i18n/format'
import { useI18n } from '../../i18n/I18nContext'
import { GlassPill } from '../../ui/GlassPill'
import { useConnection } from './useConnection'

const LABEL = {
  live: 'panel.connection.live',
  connecting: 'panel.connection.connecting',
  offline: 'panel.connection.offline',
} as const

const DOT = { live: 'bg-herb-400', connecting: 'bg-ember-400', offline: 'bg-chili-400' } as const

/** `updatedAt`: última vez que los datos del tablero se confirmaron (ms), o `null` si todavía no hubo carga. */
export function ConnectionPill({ updatedAt }: { updatedAt: number | null }) {
  const { t, lang } = useI18n()
  const status = useConnection()
  const time = updatedAt === null ? '' : formatTime(new Date(updatedAt).toISOString(), lang)

  return (
    <GlassPill role="status" className="flex h-14 items-center gap-2 px-4">
      <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${DOT[status]}`} />
      <span className="flex flex-col leading-tight">
        <span className="text-sm font-semibold text-bone-50">{t(LABEL[status])}</span>
        {status !== 'live' && time && <span className="text-xs text-ash-300">{t('panel.connection.updated', { time })}</span>}
      </span>
    </GlassPill>
  )
}
