import { screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PanelTopBar } from '../../../src/panel/shell/PanelTopBar'
import { STATION_STORAGE_KEY, StationProvider } from '../../../src/panel/station/StationContext'
import { expectNoA11yViolations, renderPanelAuth } from '../../panelUtils'

const media = vi.hoisted(() => ({ wide: true }))
vi.mock('../../../src/ui/useMediaQuery', () => ({ useMediaQuery: () => media.wide }))

afterEach(() => localStorage.clear())

const renderBar = (station: 'kitchen' | 'floor' = 'kitchen') => {
  localStorage.setItem(STATION_STORAGE_KEY, station)
  return renderPanelAuth(<StationProvider><PanelTopBar /></StationProvider>)
}

describe('PanelTopBar', () => {
  it('muestra la marca "Fogón" con la estación actual', () => {
    media.wide = true
    renderBar('floor')
    const brand = screen.getByText('Fogón').parentElement!
    expect(brand).toHaveTextContent('Fogón')
    expect(brand).toHaveTextContent('Salón')
  })

  it('con ancho de tablet o más muestra el selector de estación', () => {
    media.wide = true
    renderBar()
    expect(screen.getByRole('radiogroup', { name: 'Estación' })).toBeInTheDocument()
  })

  it('en celular (< 768) oculta el selector de estación', () => {
    media.wide = false
    renderBar()
    expect(screen.queryByRole('radiogroup', { name: 'Estación' })).not.toBeInTheDocument()
  })

  it('no tiene violaciones de accesibilidad', async () => {
    media.wide = true
    const { container } = renderBar()
    await expectNoA11yViolations(container)
  })
})
