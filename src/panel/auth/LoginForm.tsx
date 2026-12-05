// Formulario de ingreso del personal (plan §5.1, §15.3; RF2-RF5). Sirve a la pantalla de ingreso y al aviso de
// sesión vencida. Reglas de seguridad y accesibilidad:
//   - correo y contraseña con etiquetas visibles y autocomplete="username" / "current-password"; pegar permitido
//   - la contraseña vive solo en el estado local del campo: nunca en la URL (el <form> es method="post" aunque el
//     manejador no llegara a enlazarse), ni en un atributo, ni en un mensaje; se vacía tras un ingreso fallido
//   - error genérico para credenciales malas (no dice si falló el correo o la contraseña)
//   - un envío a la vez (RF5) y cuenta regresiva si el servidor limita los intentos
import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Eye, EyeSlash } from '@phosphor-icons/react'
import { useI18n } from '../../i18n/I18nContext'
import { ServiceError } from '../../services/contracts'
import { GlowButton } from '../../ui/GlowButton'
import { useSound } from '../sound/SoundContext'
import { useAuth } from './AuthContext'

interface LoginFormProps {
  /** Correo precargado (aviso de sesión vencida). */
  defaultEmail?: string
  /** Se llama dentro del gesto del envío, antes de ingresar: aquí se desbloquea el sonido (RF3). */
  onGesture?: () => void
}

type FormError = 'credentials' | 'network' | 'rate'

export function LoginForm({ defaultEmail = '', onGesture }: LoginFormProps) {
  const { unlock: unlockSound } = useSound()
  const { t } = useI18n()
  const { login } = useAuth()
  const ids = useId()
  const emailId = `${ids}-email`
  const passwordId = `${ids}-password`
  const errorId = `${ids}-error`

  const [email, setEmail] = useState(defaultEmail)
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  // `error` lleva un objeto nuevo en cada fallo: así el efecto del foco corre también en el segundo intento.
  const [error, setError] = useState<{ kind: FormError } | null>(null)
  const [secondsLeft, setSecondsLeft] = useState(0)
  const passwordRef = useRef<HTMLInputElement>(null)
  const inFlight = useRef(false)

  useEffect(() => {
    if (error?.kind === 'credentials') passwordRef.current?.focus()
  }, [error])

  // Cuenta regresiva del límite de intentos: al llegar a cero se libera el botón y desaparece el aviso.
  useEffect(() => {
    if (secondsLeft <= 0) {
      setError((current) => (current?.kind === 'rate' ? null : current))
      return
    }
    const timer = setTimeout(() => setSecondsLeft((s) => s - 1), 1000)
    return () => clearTimeout(timer)
  }, [secondsLeft])

  const rateLimited = error?.kind === 'rate' && secondsLeft > 0

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (inFlight.current || rateLimited) return
    inFlight.current = true
    setSubmitting(true)
    setError(null)
    onGesture?.()
    unlockSound()
    try {
      await login(email, password)
      setPassword('')
    } catch (failure) {
      if (failure instanceof ServiceError && failure.code === 'INVALID_CREDENTIALS') {
        setPassword('')
        setError({ kind: 'credentials' })
      } else if (failure instanceof ServiceError && failure.code === 'RATE_LIMITED') {
        setError({ kind: 'rate' })
        setSecondsLeft(Math.max(1, failure.details?.retryAfterSec ?? 1))
      } else {
        setError({ kind: 'network' })
      }
    } finally {
      inFlight.current = false
      setSubmitting(false)
    }
  }

  const message =
    error?.kind === 'credentials' ? t('panel.login.invalid') : error?.kind === 'network' ? t('panel.login.network') : null

  return (
    <form method="post" onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={emailId} className="px-1 text-sm font-medium text-ash-300">
          {t('panel.login.email')}
        </label>
        <input
          id={emailId}
          name="email"
          type="email"
          inputMode="email"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className="input-pill"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={passwordId} className="px-1 text-sm font-medium text-ash-300">
          {t('panel.login.password')}
        </label>
        <div className="relative">
          <input
            ref={passwordRef}
            id={passwordId}
            name="password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-invalid={error?.kind === 'credentials' || undefined}
            aria-describedby={error ? errorId : undefined}
            className="input-pill pr-14"
          />
          <button
            type="button"
            aria-label={t('panel.login.showPassword')}
            aria-pressed={showPassword}
            onClick={() => setShowPassword((shown) => !shown)}
            className="absolute top-1/2 right-1 inline-flex size-12 -translate-y-1/2 items-center justify-center rounded-full text-ash-300 transition-[background-color,transform] duration-120 ease-out-strong hover:bg-white/10 active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100"
          >
            {showPassword ? <EyeSlash size={22} aria-hidden="true" /> : <Eye size={22} aria-hidden="true" />}
          </button>
        </div>
      </div>

      {message && (
        <p id={errorId} role="alert" className="px-1 text-sm font-medium text-chili-400">
          {message}
        </p>
      )}
      {error?.kind === 'rate' && (
        <>
          {/* Un aviso fijo para el lector de pantalla; la cuenta regresiva visible no se anuncia cada segundo. */}
          <p id={errorId} role="alert" className="sr-only">
            {t('panel.login.rateLimitedShort')}
          </p>
          <p aria-hidden="true" className="px-1 text-sm font-medium text-chili-400 tabular-nums">
            {t('panel.login.rateLimited', { n: secondsLeft })}
          </p>
        </>
      )}

      <GlowButton type="submit" wide loading={submitting} disabled={rateLimited}>
        {submitting ? t('panel.login.submitting') : t('panel.login.submit')}
      </GlowButton>
    </form>
  )
}
