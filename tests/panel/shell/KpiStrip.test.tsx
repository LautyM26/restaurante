import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { boardCounts } from '../../../src/domain/board'
import type { BoardCounts, Station } from '../../../src/domain/board'
import { makeBoardOrder } from '../../fixtures/boardOrders'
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

  it('muestra las cifras reales de boardCounts sobre comandas verdaderas (nuevas, en curso, listas y demoradas)', () => {
    const now = Date.parse('2026-10-11T12:30:00.000Z')
    const old = '2026-10-11T12:00:00.000Z' // 30 min: demorada si sigue en pending
    const orders = [
      makeBoardOrder('pending', { id: 'a', createdAt: old }),
      makeBoardOrder('pending', { id: 'b', createdAt: '2026-10-11T12:28:00.000Z' }),
      makeBoardOrder('accepted', { id: 'c', createdAt: old }),
      makeBoardOrder('preparing', { id: 'd', createdAt: old }),
      makeBoardOrder('preparing', { id: 'e', createdAt: old }),
      makeBoardOrder('ready', { id: 'f', createdAt: old }),
    ]
    const { rerender } = renderPanel(strip('kitchen', boardCounts(orders, 'kitchen', now)))
    expect(screen.getByText('2 nuevas')).toBeInTheDocument()
    expect(screen.getByText('3 en preparación')).toBeInTheDocument()
    expect(screen.getByText('1 lista')).toBeInTheDocument()
    expect(screen.getByText('1 demorada')).toBeInTheDocument()
    rerender(strip('floor', boardCounts(orders, 'floor', now)))
    expect(screen.getByText('1 lista')).toBeInTheDocument()
    expect(screen.getByText('5 en cocina')).toBeInTheDocument()
    expect(screen.getByText('1 demorada')).toBeInTheDocument()
  })

  it('no tiene violaciones de accesibilidad', async () => {
    const { container } = renderPanel(strip('kitchen', counts({ delayed: 1 })))
    await expectNoA11yViolations(container)
  })
})

describe('KpiStrip: cifra de llamadas del Salón (RF19, [P12])', () => {
  const withCalls = (callsCount?: number, station: Station = 'floor') => (
    <I18nProvider>
      <KpiStrip station={station} counts={counts()} callsCount={callsCount} />
    </I18nProvider>
  )

  it('Salón con llamadas: suma "Llamadas" como cuarta cifra', () => {
    renderPanel(withCalls(2))
    expect(screen.getByText('2 llamadas')).toBeInTheDocument()
    expect(screen.getAllByRole('listitem')).toHaveLength(4)
  })

  it('singular con una y tono de alerta solo si es mayor que 0', () => {
    const { rerender } = renderPanel(withCalls(1))
    const item = () => screen.getByText(/llamadas?$/).closest('li')!
    expect(screen.getByText('1 llamada')).toBeInTheDocument()
    expect(item()).toHaveAttribute('data-tone', 'alert')
    rerender(withCalls(0))
    expect(screen.getByText('0 llamadas')).toBeInTheDocument()
    expect(item()).not.toHaveAttribute('data-tone', 'alert')
  })

  it('sin la cifra (sin servicio de llamadas) y en Cocina no aparece', () => {
    const { rerender } = renderPanel(withCalls(undefined))
    expect(screen.queryByText(/llamadas?$/)).not.toBeInTheDocument()
    rerender(withCalls(3, 'kitchen'))
    expect(screen.queryByText(/llamadas?$/)).not.toBeInTheDocument()
  })
})
