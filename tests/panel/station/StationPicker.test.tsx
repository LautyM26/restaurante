import type { ReactNode } from 'react'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { I18nProvider } from '../../../src/i18n/I18nContext'
import { STATION_STORAGE_KEY, StationProvider } from '../../../src/panel/station/StationContext'
import { StationGate } from '../../../src/panel/station/StationGate'
import { StationPicker } from '../../../src/panel/station/StationPicker'
import { expectNoA11yViolations, renderPanel } from '../../panelUtils'

afterEach(() => localStorage.clear())

const withProviders = (ui: ReactNode) => (
  <I18nProvider>
    <StationProvider>{ui}</StationProvider>
  </I18nProvider>
)

describe('StationPicker', () => {
  it('ofrece dos botones con nombre accesible, "Cocina" y "Salón", de al menos 48 px por clase', () => {
    renderPanel(withProviders(<StationPicker />))
    expect(screen.getByRole('heading', { name: 'Elegí tu estación' })).toBeInTheDocument()
    for (const name of ['Cocina', 'Salón']) {
      const button = screen.getByRole('button', { name: new RegExp(name) })
      expect(button.className).toContain('min-h-12')
    }
  })

  it('elegir una estación la guarda y el gate muestra su contenido', async () => {
    renderPanel(withProviders(<StationGate><p>tablero</p></StationGate>))
    expect(screen.queryByText('tablero')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Salón/ }))
    expect(screen.getByText('tablero')).toBeInTheDocument()
    expect(localStorage.getItem(STATION_STORAGE_KEY)).toBe('floor')
  })

  it('con estación recordada el gate no pide elegir', () => {
    localStorage.setItem(STATION_STORAGE_KEY, 'kitchen')
    renderPanel(withProviders(<StationGate><p>tablero</p></StationGate>))
    expect(screen.getByText('tablero')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Cocina/ })).not.toBeInTheDocument()
  })

  it('no tiene violaciones de accesibilidad', async () => {
    const { container } = renderPanel(withProviders(<StationPicker />))
    await expectNoA11yViolations(container)
  })
})
