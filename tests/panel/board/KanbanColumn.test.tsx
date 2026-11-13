import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { I18nProvider } from '../../../src/i18n/I18nContext'
import { KanbanColumn } from '../../../src/panel/board/KanbanColumn'
import { expectNoA11yViolations, renderPanel } from '../../panelUtils'

const column = (count: number, emptyText = 'No hay comandas nuevas') => (
  <I18nProvider>
    <KanbanColumn id="new" title="Nuevos" count={count} emptyText={emptyText}>
      {Array.from({ length: count }, (_, i) => (
        <li key={i}>Comanda {i + 1}</li>
      ))}
    </KanbanColumn>
  </I18nProvider>
)

describe('KanbanColumn (plan §9.5)', () => {
  it('es una sección cuyo nombre incluye la cantidad, con las comandas en una lista ol', () => {
    renderPanel(column(3))
    const region = screen.getByRole('region', { name: 'Nuevos, 3 comandas' })
    const list = within(region).getByRole('list')
    expect(list.tagName).toBe('OL')
    expect(within(list).getAllByRole('listitem')).toHaveLength(3)
  })

  it('en singular dice "1 comanda"', () => {
    renderPanel(column(1))
    expect(screen.getByRole('region', { name: 'Nuevos, 1 comanda' })).toBeInTheDocument()
  })

  it('el encabezado (nombre y contador) queda fuera de la zona desplazable', () => {
    renderPanel(column(2))
    const region = screen.getByRole('region')
    const heading = within(region).getByRole('heading', { name: /Nuevos/ })
    const body = region.querySelector('[data-column-body]')!
    expect(body).toHaveClass('overflow-y-auto')
    expect(body.contains(heading)).toBe(false)
    expect(body.querySelector('ol')).not.toBeNull()
    expect(heading).toHaveTextContent('2')
  })

  it('vacía muestra su propio texto en lugar de la lista', () => {
    renderPanel(column(0, 'Nada nuevo por ahora'))
    const region = screen.getByRole('region', { name: 'Nuevos, 0 comandas' })
    expect(within(region).getByText('Nada nuevo por ahora')).toBeInTheDocument()
    expect(within(region).queryByRole('list')).not.toBeInTheDocument()
  })

  it('no tiene violaciones de accesibilidad (con comandas y vacía)', async () => {
    const first = renderPanel(column(2))
    await expectNoA11yViolations(first.container)
    first.unmount()
    const second = renderPanel(column(0))
    await expectNoA11yViolations(second.container)
  })
})
