// Pantalla de carga mientras se restaura la sesión (estado 'restoring'): evita mostrar el formulario por un
// instante si en realidad hay una sesión vigente (RF6). No muestra ningún dato del restaurante.
import { Fire } from '@phosphor-icons/react'
import { useI18n } from '../../i18n/I18nContext'
import { IconTile } from '../../ui/IconTile'

export function PanelSplash() {
  const { t } = useI18n()
  return (
    <main className="grid min-h-svh place-items-center bg-coal-950 px-4 text-bone-50">
      <div role="status" className="flex items-center gap-3">
        <IconTile icon={Fire} />
        <span className="font-display text-2xl font-extrabold tracking-[0.02em] uppercase">Fogón</span>
        <span className="sr-only">{t('panel.splash')}</span>
      </div>
    </main>
  )
}
