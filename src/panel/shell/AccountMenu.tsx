// Menú de la cuenta (plan §9.5 AccountMenu, RF8, RF59): patrón de divulgación, sin librería de menús (ponytail).
// `aria-expanded` en el botón; Escape y tocar afuera lo cierran. Adentro: usuario y restaurante, idioma ES | EN,
// la estación (solo en celular, donde la barra no la muestra) y "Cerrar sesión", que pide confirmación (CL10).
import { useEffect, useId, useRef, useState } from 'react'
import { SignOut } from '@phosphor-icons/react'
import { LanguageToggle } from '../../features/layout/LanguageToggle'
import { useI18n } from '../../i18n/I18nContext'
import { Dialog } from '../../ui/Dialog'
import { useAuth } from '../auth/AuthContext'
import { StationSwitch } from './StationSwitch'

interface AccountMenuProps {
  /** Muestra el selector de estación dentro del menú (celular). */
  showStation?: boolean
  /** Alertas críticas sin confirmar: la confirmación de cierre lo advierte. */
  criticalPending?: number
}

const ROW = 'flex min-h-12 items-center justify-between gap-3'

export function AccountMenu({ showStation = false, criticalPending = 0 }: AccountMenuProps) {
  const { t } = useI18n()
  const { state, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelId = useId()

  const user = state.status === 'signedIn' ? state.session.user : state.status === 'expired' ? state.user : null

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      buttonRef.current?.focus()
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const confirmLogout = () => {
    setConfirming(false)
    setOpen(false)
    void logout()
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={t('panel.account.open')}
        onClick={() => setOpen((value) => !value)}
        className="glass inline-flex size-12 items-center justify-center rounded-full font-display text-xl font-extrabold text-bone-50 uppercase transition-transform duration-120 ease-out-strong active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100"
      >
        <span aria-hidden="true">{(user?.name ?? '?').charAt(0)}</span>
      </button>

      {open && (
        <div
          id={panelId}
          className="absolute top-[calc(100%+8px)] right-0 z-(--z-panel) flex w-72 max-w-[calc(100vw-2rem)] flex-col rounded-column border border-hairline bg-coal-800 p-3 shadow-[0_24px_64px_rgb(0_0_0/0.55)]"
        >
          {user && (
            <div className="min-w-0 px-2 pb-2">
              <p className="truncate font-semibold text-bone-50">{user.name}</p>
              <p className="truncate text-sm text-ash-300">{user.email}</p>
              <p className="truncate text-sm text-ash-300">{user.restaurant.name}</p>
            </div>
          )}
          <div className={`${ROW} border-t border-hairline px-2`}>
            <LanguageToggle />
          </div>
          {showStation && (
            <div className={`${ROW} border-t border-hairline px-2`}>
              <StationSwitch />
            </div>
          )}
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="mt-1 flex min-h-12 items-center gap-3 rounded-full border-t border-hairline px-2 text-left font-semibold text-chili-400 hover:bg-white/5 active:scale-[0.97] motion-reduce:active:scale-100"
          >
            <SignOut size={20} aria-hidden="true" />
            {t('panel.logout')}
          </button>
        </div>
      )}

      <Dialog open={confirming} onClose={() => setConfirming(false)} title={t('panel.logout.title')} description={t('panel.logout.body')} initialFocus="[data-safe]">
        {criticalPending > 0 && (
          <p className="mb-4 border-l-2 border-chili-400 pl-3 text-bone-50">{t('panel.logout.critical', { count: criticalPending })}</p>
        )}
        <div className="flex flex-col gap-2 sm:flex-row-reverse">
          <button
            type="button"
            onClick={confirmLogout}
            className="min-h-12 flex-1 rounded-full bg-chili-400 px-5 font-semibold text-coal-950 active:scale-[0.97] motion-reduce:active:scale-100"
          >
            {t('panel.logout.confirm')}
          </button>
          <button
            type="button"
            data-safe=""
            onClick={() => setConfirming(false)}
            className="min-h-12 flex-1 rounded-full border border-hairline px-5 font-semibold text-bone-50 hover:bg-white/5 active:scale-[0.97] motion-reduce:active:scale-100"
          >
            {t('panel.logout.cancel')}
          </button>
        </div>
      </Dialog>
    </div>
  )
}
