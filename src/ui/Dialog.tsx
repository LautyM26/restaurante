// Modal centrado del panel (plan §9.5 "Dialog", §10): un <dialog> nativo abierto con showModal(), que deja inerte
// el resto de la página, atrapa el foco y entrega Escape. Encima va Motion (solo opacity y transform):
//   - el fondo se funde (200 ms) y el panel entra con scale .96 → 1 + opacity (240 ms, expo); sale más rápido
//   - con movimiento reducido solo se funde
//
// Dos roles:
//   - "dialog"      → se cierra con Escape, con la X y tocando el fondo (llama a `onClose`)
//   - "alertdialog" → interrumpe y exige una respuesta: NO se cierra con Escape ni tocando el fondo y no tiene X;
//                     quien lo usa lo cierra con `open={false}` cuando el problema se resolvió.
//
// `open` lo maneja quien lo usa. El foco inicial se configura con un selector (por defecto, el primer control) y,
// al cerrarse, vuelve al disparador.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { X } from '@phosphor-icons/react'
import { AnimatePresence, motion, useReducedMotionConfig } from 'motion/react'
import { useI18n } from '../i18n/I18nContext'
import { EASE } from './motion'

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

interface DialogProps {
  open: boolean
  /** Solo se llama en un `dialog` (Escape, X, fondo). Un `alertdialog` nunca lo dispara. */
  onClose?: () => void
  role?: 'dialog' | 'alertdialog'
  /** Título visible y nombre accesible. */
  title: string
  /** Texto que explica el aviso; es la descripción accesible. */
  description?: string
  /** Selector (dentro del diálogo) del elemento que recibe el foco al abrir; por defecto, el primer control. */
  initialFocus?: string
  /** Aviso crítico: hairline superior de 2 px en `chili-400`. */
  critical?: boolean
  children?: ReactNode
}

export function Dialog({ open, ...rest }: DialogProps) {
  // AnimatePresence mantiene el diálogo montado mientras corre la animación de salida.
  return <AnimatePresence>{open && <DialogContent key="dialog" {...rest} />}</AnimatePresence>
}

function DialogContent({
  onClose,
  role = 'dialog',
  title,
  description,
  initialFocus,
  critical = false,
  children,
}: Omit<DialogProps, 'open'>) {
  const { t } = useI18n()
  const titleId = useId()
  const descriptionId = useId()
  const reduceMotion = useReducedMotionConfig()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const dismissible = role === 'dialog'
  // Quien tenía el foco al abrir (el disparador): a él se vuelve al cerrar.
  const [opener] = useState(() => document.activeElement)

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (!dialog.open) dialog.showModal()
    const target =
      (initialFocus ? dialog.querySelector<HTMLElement>(initialFocus) : null) ?? dialog.querySelector<HTMLElement>(FOCUSABLE)
    target?.focus({ preventScroll: true })
    // Solo al abrir: el foco inicial no se vuelve a pedir si cambia el contenido.
  }, [])

  // Al desmontarse el diálogo ya salió del top layer: recién entonces el resto de la página admite foco.
  useEffect(
    () => () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
    },
    [opener],
  )

  const handleKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
    if (event.key !== 'Escape') return
    event.preventDefault()
    if (dismissible) onClose?.()
  }

  return (
    <dialog
      ref={dialogRef}
      role={role === 'alertdialog' ? 'alertdialog' : undefined}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        // Escape del navegador: un dialog se cierra por la vía animada; un alertdialog se queda.
        event.preventDefault()
        if (dismissible) onClose?.()
      }}
      onKeyDown={handleKeyDown}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-hidden border-0 bg-transparent p-0 text-bone-50 backdrop:bg-transparent open:flex open:items-center open:justify-center"
    >
      <motion.div
        data-dialog-backdrop=""
        aria-hidden="true"
        onClick={dismissible ? onClose : undefined}
        className="absolute inset-0 bg-coal-950/70 backdrop-blur-[8px]"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1, transition: { duration: 0.2, ease: EASE.outStrong } }}
        exit={{ opacity: 0, transition: { duration: 0.16, ease: EASE.outStrong } }}
      />

      <motion.div
        data-dialog-panel=""
        className={`relative mx-4 flex max-h-[calc(100dvh-2rem)] w-full max-w-[480px] min-w-0 flex-col overflow-y-auto overscroll-contain rounded-sheet border border-hairline bg-coal-800 p-6 shadow-[0_24px_64px_rgb(0_0_0/0.55)] ${critical ? 'border-t-2 border-t-chili-400' : ''}`}
        initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1, transition: { duration: reduceMotion ? 0.2 : 0.24, ease: EASE.expo } }}
        exit={{ opacity: 0, scale: reduceMotion ? 1 : 0.98, transition: { duration: 0.16, ease: EASE.outStrong } }}
      >
        <div className="flex items-start gap-3">
          <h2
            id={titleId}
            className="min-w-0 flex-1 font-display text-[1.75rem] leading-[0.95] font-extrabold tracking-[-0.005em] break-words text-bone-50 uppercase"
          >
            {title}
          </h2>
          {dismissible && (
            <button
              type="button"
              aria-label={t('sheet.close')}
              onClick={onClose}
              className="-mt-2 -mr-2 inline-flex size-12 shrink-0 items-center justify-center rounded-full text-ash-300 transition-[background-color,transform] duration-120 ease-out-strong hover:bg-white/10 active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100"
            >
              <X size={22} weight="bold" aria-hidden="true" />
            </button>
          )}
        </div>
        {description && (
          <p id={descriptionId} className="mt-3 text-ash-300">
            {description}
          </p>
        )}
        <div className="mt-5">{children}</div>
      </motion.div>
    </dialog>
  )
}
