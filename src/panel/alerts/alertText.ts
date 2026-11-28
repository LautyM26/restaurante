// Texto e ícono de cada alerta (plan §9.5, §5.5). Se calculan al dibujar, no al emitir: así un cambio de idioma
// traduce los avisos que siguen visibles (CL44). El anuncio por la región viva es "título. detalle".
import { ArrowCounterClockwise, BellRinging, CheckCircle, ClockCountdown, Fire, Info, Prohibit, Receipt, WarningCircle, WifiSlash } from '@phosphor-icons/react'
import type { Icon } from '@phosphor-icons/react'
import type { AlertDraft, AlertKind } from '../../domain/alertRules'
import type { I18n, TranslationKey } from '../../i18n/I18nContext'

type Translate = I18n['t']

export interface AlertContent {
  title: string
  detail?: string
}

/** Estado (`pending`, `ready`...) de una variable de la alerta, con su nombre en el idioma actual. */
const statusLabel = (t: Translate, value: string | number | undefined) => t(`status.${value}` as TranslationKey)

export function alertContent(alert: Pick<AlertDraft, 'kind' | 'vars'>, t: Translate): AlertContent {
  const { vars } = alert
  const key = (suffix: string) => `panel.alert.${alert.kind}${suffix}` as TranslationKey
  const count = Number(vars.count ?? 0)
  switch (alert.kind) {
    case 'order.new':
      return { title: t(key(''), vars), detail: t(key('.detail'), { ...vars, count }) }
    case 'order.newBurst':
      return { title: t(key(''), { count }) }
    case 'order.cancelled':
      return { title: t(key(''), vars), detail: t(key('.detail'), { ...vars, previous: statusLabel(t, vars.previous) }) }
    case 'order.steppedBack':
      return { title: t(key(''), { ...vars, status: statusLabel(t, vars.status) }), detail: t(key('.detail'), vars) }
    case 'move.conflict':
      return { title: t(key(''), vars), detail: t(key('.detail'), { ...vars, status: statusLabel(t, vars.status) }) }
    case 'move.undo':
      return { title: t(key(''), { ...vars, status: statusLabel(t, vars.status) }) }
    case 'move.failed':
      return { title: t(key(''), vars), detail: t(`panel.alert.move.failed.${vars.reason === 'session' ? 'session' : 'network'}` as TranslationKey) }
    case 'sync.summary':
      return { title: t(key('')), detail: count > 0 ? t(key('.detail'), { count }) : undefined }
    case 'order.ready':
    case 'order.delayed':
    case 'move.invalid':
      return { title: t(key(''), vars), detail: t(key('.detail'), vars) }
    default:
      return { title: t(key(''), vars) }
  }
}

/** Lo que lee el lector de pantalla: el aviso completo. */
export function alertAnnouncement(alert: Pick<AlertDraft, 'kind' | 'vars'>, t: Translate): string {
  const { title, detail } = alertContent(alert, t)
  return detail ? `${title}. ${detail}` : title
}

const ICONS: Record<AlertKind, Icon> = {
  'order.new': Receipt,
  'order.newBurst': Receipt,
  'order.ready': CheckCircle,
  'order.cancelled': Prohibit,
  'order.delayed': ClockCountdown,
  'order.steppedBack': ArrowCounterClockwise,
  'order.noLongerActive': Info,
  'move.conflict': WarningCircle,
  'move.invalid': WarningCircle,
  'move.failed': WifiSlash,
  'move.undo': ArrowCounterClockwise,
  'sync.summary': Fire,
  'table.call': BellRinging,
}

export const alertIcon = (kind: AlertKind): Icon => ICONS[kind]

/** Rótulo del botón propio de la alerta, si trae una acción. */
export function alertActionKey(kind: AlertKind): TranslationKey {
  return kind === 'move.undo' ? 'panel.alert.undo' : 'panel.alert.retry'
}
