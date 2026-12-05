// Sesión vencida (RF7, plan §5.2): un alertdialog que no se cierra con Escape ni tocando el fondo y pide la
// contraseña de nuevo, con el correo del usuario precargado. Se cierra solo cuando el estado vuelve a 'signedIn'
// (AuthGate le pasa `open={false}`).
import { useI18n } from '../../i18n/I18nContext'
import type { StaffUser } from '../../services/contracts'
import { Dialog } from '../../ui/Dialog'
import { LoginForm } from './LoginForm'

interface SessionExpiredDialogProps {
  /** Lo maneja AuthGate (true en 'expired'); por defecto abierto. */
  open?: boolean
  user: StaffUser
  onGesture?: () => void
}

export function SessionExpiredDialog({ open = true, user, onGesture }: SessionExpiredDialogProps) {
  const { t } = useI18n()
  return (
    <Dialog
      open={open}
      role="alertdialog"
      critical
      title={t('panel.session.title')}
      description={t('panel.session.body')}
      initialFocus='[name="password"]'
    >
      <LoginForm defaultEmail={user.email} onGesture={onGesture} />
    </Dialog>
  )
}
