// Elección de estación (plan §9.5 StationPicker, RF10): dos botones grandes, una columna en celular.
import { BellRinging, CookingPot } from '@phosphor-icons/react'
import type { Icon } from '@phosphor-icons/react'
import type { Station } from '../../domain/board'
import { useI18n } from '../../i18n/I18nContext'
import type { TranslationKey } from '../../i18n/I18nContext'
import { useStation } from './StationContext'

const OPTIONS: readonly { station: Station; label: TranslationKey; help: TranslationKey; icon: Icon }[] = [
  { station: 'kitchen', label: 'panel.station.kitchen', help: 'panel.station.kitchenHelp', icon: CookingPot },
  { station: 'floor', label: 'panel.station.floor', help: 'panel.station.floorHelp', icon: BellRinging },
]

export function StationPicker() {
  const { t } = useI18n()
  const { setStation } = useStation()

  return (
    <main className="flex min-h-svh flex-col justify-center gap-6 bg-coal-950 px-4 py-10 pt-[max(2.5rem,env(safe-area-inset-top))] pb-[max(2.5rem,env(safe-area-inset-bottom))] text-bone-50 md:px-10">
      <header className="mx-auto w-full max-w-5xl">
        <h1 className="font-display text-3xl font-extrabold tracking-[-0.005em] uppercase">{t('panel.station.choose')}</h1>
        <p className="mt-2 text-ash-300">{t('panel.station.chooseHelp')}</p>
      </header>
      <div className="mx-auto grid w-full max-w-5xl grid-cols-1 gap-4 md:grid-cols-2">
        {OPTIONS.map(({ station, label, help, icon: Glyph }) => (
          <button
            key={station}
            type="button"
            onClick={() => setStation(station)}
            className="group flex min-h-12 flex-col items-start gap-3 rounded-column border border-hairline bg-coal-900 p-6 text-left transition-[border-color,transform] duration-120 ease-out-strong hover:border-ember-500 focus-visible:border-ember-500 active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 md:min-h-64"
          >
            <Glyph size={32} weight="fill" aria-hidden="true" className="text-ember-400" />
            <span className="font-display text-[clamp(3rem,8vw,6rem)] leading-[0.9] font-extrabold uppercase">{t(label)}</span>
            <span className="text-ash-300">{t(help)}</span>
          </button>
        ))}
      </div>
    </main>
  )
}
