// Barra superior del panel (plan §9.5 PanelTopBar): tres píldoras flotantes. (1) marca + estación, (2) cambio de
// estación (desde 768 px; en celular va dentro del menú de la cuenta) y (3) conexión + sonido + cuenta.
import { Fire } from '@phosphor-icons/react'
import { RESTAURANT } from '../../config'
import { useI18n } from '../../i18n/I18nContext'
import { GlassPill } from '../../ui/GlassPill'
import { IconTile } from '../../ui/IconTile'
import { useMediaQuery } from '../../ui/useMediaQuery'
import { SoundPill } from '../sound/SoundPill'
import { useStation } from '../station/StationContext'
import { AccountMenu } from './AccountMenu'
import { ConnectionPill } from './ConnectionPill'
import { StationSwitch } from './StationSwitch'

export function PanelTopBar({ criticalPending = 0, updatedAt = null }: { criticalPending?: number; updatedAt?: number | null }) {
  const { t } = useI18n()
  const { station } = useStation()
  const wide = useMediaQuery('(min-width: 768px)')

  return (
    <header className="flex items-center justify-between gap-3 px-4 pt-[calc(env(safe-area-inset-top)+12px)] md:px-6">
      <GlassPill className="flex h-14 min-w-0 items-center gap-2 pr-5 pl-3">
        <IconTile icon={Fire} />
        <p className="flex min-w-0 items-baseline gap-2 truncate">
          <span className="font-display text-xl font-extrabold tracking-wide text-bone-50 uppercase">{RESTAURANT.name}</span>
          {station && (
            <>
              <span aria-hidden="true" className="text-ash-500">
                ·
              </span>
              <span className="text-ash-300">{t(station === 'kitchen' ? 'panel.station.kitchen' : 'panel.station.floor')}</span>
            </>
          )}
        </p>
      </GlassPill>

      {wide && (
        <GlassPill className="flex h-14 items-center px-2">
          <StationSwitch />
        </GlassPill>
      )}

      <div className="flex items-center gap-2">
        <ConnectionPill updatedAt={updatedAt} />
        <SoundPill />
        <AccountMenu showStation={!wide} criticalPending={criticalPending} />
      </div>
    </header>
  )
}
