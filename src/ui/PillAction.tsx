// Acción principal de una comanda (plan §9.5 PillAction): píldora hueso de 56 px con una flecha en un círculo.
// El material vive en `.btn-bone` (styles/index.css); aquí solo el comportamiento accesible, igual que GlowButton:
//   loading  → aria-busy y dice "Guardando"; NO usa `disabled` para no perder el foco del teclado, pero tampoco
//              dispara (doble toque, RF30)
//   disabled → apagada, no dispara
import type { ButtonHTMLAttributes } from 'react'
import { ArrowRight } from '@phosphor-icons/react'
import { useI18n } from '../i18n/I18nContext'

interface PillActionProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** `secondary` = solo borde (Entregar en Cocina). */
  variant?: 'primary' | 'secondary'
  /** El cambio se está guardando. */
  loading?: boolean
}

export function PillAction({
  variant = 'primary',
  loading = false,
  type = 'button',
  className = '',
  onClick,
  children,
  'aria-label': ariaLabel,
  ...rest
}: PillActionProps) {
  const { t } = useI18n()
  const classes = ['btn-bone', variant === 'secondary' && 'btn-bone--secondary', 'h-14', className].filter(Boolean).join(' ')

  return (
    <button
      type={type}
      className={classes}
      aria-busy={loading || undefined}
      // Mientras guarda, el nombre es el texto visible "Guardando".
      aria-label={loading ? undefined : ariaLabel}
      onClick={loading ? undefined : onClick}
      {...rest}
    >
      <span className="min-w-0 truncate">{loading ? t('panel.action.saving') : children}</span>
      <span data-pill-arrow="" aria-hidden="true" className="btn-bone__arrow">
        <ArrowRight size={20} weight="bold" />
      </span>
    </button>
  )
}
