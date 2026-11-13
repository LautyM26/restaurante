// Pantalla de ingreso (plan §9.5 "LoginScreen", §10): escenario carbón con dos palabras gigantes decorativas que
// entran desde lados opuestos (40 px, no 400) y el formulario abajo a la izquierda (en celular, en columna).
// Entrada total <= 1,1 s; con movimiento reducido no hay entrada. Solo opacity y transform.
import { Fire } from '@phosphor-icons/react'
import { motion, useReducedMotionConfig } from 'motion/react'
import { useI18n } from '../../i18n/I18nContext'
import { IconTile } from '../../ui/IconTile'
import { EASE } from '../../ui/motion'
import { LoginForm } from './LoginForm'

interface LoginScreenProps {
  /** Gesto del usuario en "Ingresar" (desbloqueo del sonido, RF3). */
  onGesture?: () => void
}

export function LoginScreen({ onGesture }: LoginScreenProps) {
  const { t } = useI18n()
  const reduceMotion = useReducedMotionConfig()

  /** Palabra que entra desde un lado (±40 px) y el formulario que sube 12 px; sin entrada si se reduce el movimiento. */
  const enter = (from: { x?: number; y?: number }, delay: number, duration: number) =>
    reduceMotion
      ? { initial: false as const }
      : {
          initial: { opacity: 0, ...from },
          animate: { opacity: 1, x: 0, y: 0 },
          transition: { duration, delay, ease: EASE.expo },
        }

  return (
    <main className="relative flex min-h-svh flex-col justify-between gap-12 overflow-hidden bg-coal-950 px-4 pt-[calc(env(safe-area-inset-top)+2rem)] pb-[calc(env(safe-area-inset-bottom)+2rem)] text-bone-50 md:px-10">
      {/* Degradado inferior hacia el fondo (ref 2): decorativo */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-linear-to-t from-ember-700/25 to-transparent"
      />

      {/* Palabras gigantes: decorativas, fuera del árbol de accesibilidad */}
      <div
        aria-hidden="true"
        className="relative font-display text-[clamp(3.5rem,12vw,9rem)] leading-[0.86] font-extrabold tracking-[-0.02em] text-bone-50 uppercase select-none [text-shadow:0_0_34px_rgb(242_113_28/0.3)]"
      >
        <motion.span className="block" {...enter({ x: -40 }, 0, 0.7)}>
          {t('panel.login.wordTop')}
        </motion.span>
        <motion.span className="block text-right text-ash-500 md:pr-[8vw]" {...enter({ x: 40 }, 0.13, 0.7)}>
          {t('panel.login.wordBottom')}
        </motion.span>
      </div>

      <motion.div className="relative flex w-full max-w-[360px] flex-col gap-5" {...enter({ y: 12 }, 0.3, 0.5)}>
        <div className="flex items-center gap-3">
          <IconTile icon={Fire} />
          <span className="font-display text-2xl font-extrabold tracking-[0.02em] uppercase">Fogón</span>
        </div>
        <h1 className="font-display text-[2rem] leading-none font-extrabold uppercase">{t('panel.login.title')}</h1>
        <LoginForm onGesture={onGesture} />
        {import.meta.env.DEV && <p className="px-1 text-sm text-ash-300">{t('panel.login.demoNote', { credentials: 'demo@fogon.test / fogon' })}</p>}
      </motion.div>
    </main>
  )
}
