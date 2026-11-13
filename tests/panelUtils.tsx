// Ayudas de test del panel: mismo MotionConfig que la carta y los providers que el panel vaya sumando.
import type { ReactElement } from 'react'
import { renderWithProviders } from './utils'

export { expectNoA11yViolations } from './utils'

/** Renderiza una pantalla del panel; hoy solo el MotionConfig sin animaciones (las tareas siguientes suman providers). */
export function renderPanel(ui: ReactElement) {
  return renderWithProviders(ui)
}
