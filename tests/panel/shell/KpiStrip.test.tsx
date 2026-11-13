import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { BoardCounts } from '../../../src/domain/board'
import type { Station } from '../../../src/domain/board'
import { I18nProvider } from '../../../src/i18n/I18nContext'
import { KpiStrip } from '../../../src/panel/shell/KpiStrip'
import { expectNoA11yViolations, renderPanel } from '../../panelUtils'

const counts = (over: Partial<BoardCounts> = {}): BoardCounts => ({ new: 3, inProgress: 2, ready: 1, inKitchen: 5, delayed: 0, ...over })
const strip = (station: Station, c = counts()) => (
  <I18nProvider>
    <KpiStrip station={station} counts={c} />
  </I18nProvider>
)

describe('KpiStrip', () => {
  it('Cocina: nuevas, en preparación, listas y demoradas con texto accesible', () => {
    renderPanel(strip('kitchen'))
    expect(screen.getByText('3 nuevas')).toBeInTheDocument()
    expect(screen.getByText('2 en preparación')).toBeInTheDocument()
    expect(screen.getByText('1 lista')).toBeInTheDocument()
    expect(screen.getByText('0 demoradas')).toBeInTheDocument()
    expect(screen.queryByText(/en cocina/)).not.toBeInTheDocument()
    expect(screen.getAllByRole('listitem')).toHaveLength(4)
  })

  it('Salón: listas, en cocina y demoradas', () => {
    renderPanel(strip('floor'))
    expect(screen.getByText('1 lista')).toBeInTheDocument()
    expect(screen.getByText('5 en cocina')).toBeInTheDocument()
    expect(screen.getByText('0 demoradas')).toBeInTheDocument()
    expect(screen.queryByText(/nuevas/)).not.toBeInTheDocument()
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
  })

  it('"Demoradas" lleva tono de alerta solo si es mayor que 0', () => {
    const { rerender } = renderPanel(strip('kitchen', counts({ delayed: 2 })))
    const item = () => screen.getByText(/demoradas?$/).closest('li')!
    expect(item()).toHaveAttribute('data-tone', 'alert')
    expect(screen.getByText('2 demoradas')).toBeInTheDocument()
    rerender(strip('kitchen', counts({ delayed: 0 })))
    expect(item()).not.toHaveAttribute('data-tone', 'alert')
  })

  it('los divisores son decorativos (aria-hidden) y van entre cifras', () => {
    const { container } = renderPanel(strip('kitchen'))
    const dividers = container.querySelectorAll('.kpi-divider')
    expect(dividers).toHaveLength(3)
    dividers.forEach((d) => expect(d).toHaveAttribute('aria-hidden', 'true'))
  })

  it('no tiene violaciones de accesibilidad', async () => {
    const { container } = renderPanel(strip('kitchen', counts({ delayed: 1 })))
    await expectNoA11yViolations(container)
  })
})
