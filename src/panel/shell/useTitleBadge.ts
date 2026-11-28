// Título de la pestaña con la cantidad pendiente (RF41): "(3) Cocina · Fogón". Sin pendientes no lleva número, y al
// desmontar se restaura el título que había.
import { useEffect } from 'react'
import { RESTAURANT } from '../../config'
import type { Station } from '../../domain/board'
import { useI18n } from '../../i18n/I18nContext'

export function useTitleBadge(count: number, station: Station) {
  const { t } = useI18n()
  const name = t(station === 'kitchen' ? 'panel.station.kitchen' : 'panel.station.floor')

  useEffect(() => {
    const original = document.title
    return () => {
      document.title = original
    }
  }, [])

  useEffect(() => {
    document.title = `${count > 0 ? `(${count}) ` : ''}${name} · ${RESTAURANT.name}`
  }, [count, name])
}
