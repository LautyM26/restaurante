import { useState } from 'react'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { ColumnId } from '../../../src/domain/board'
import { I18nProvider } from '../../../src/i18n/I18nContext'
import { ColumnTabs } from '../../../src/panel/board/ColumnTabs'
import type { ColumnTab } from '../../../src/panel/board/ColumnTabs'
import { expectNoA11yViolations, renderPanel } from '../../panelUtils'

const TABS: ColumnTab[] = [
  { id: 'new', label: 'Nuevos', count: 3 },
  { id: 'accepted', label: 'Confirmados', count: 0 },
  { id: 'preparing', label: 'En preparación', count: 12 },
  { id: 'ready', label: 'Listos', count: 1 },
]

function Harness({ onChange }: { onChange?: (id: ColumnId) => void }) {
  const [value, setValue] = useState<ColumnId>('new')
  return (
    <I18nProvider>
      <ColumnTabs
        tabs={TABS}
        value={value}
        onChange={(id) => {
          setValue(id)
          onChange?.(id)
        }}
      />
    </I18nProvider>
  )
}

describe('ColumnTabs (plan §9.6, celular)', () => {
  it('es una lista de pestañas con contador y la activa en aria-selected', () => {
    renderPanel(<Harness />)
    expect(screen.getByRole('tablist', { name: 'Columnas del tablero' })).toBeInTheDocument()
    const tabs = screen.getAllByRole('tab')
    expect(tabs).toHaveLength(4)
    expect(screen.getByRole('tab', { name: 'Nuevos 3' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'En preparación 12' })).toHaveAttribute('aria-selected', 'false')
    expect(screen.getByRole('tab', { name: 'Confirmados 0' })).toBeInTheDocument()
  })

  it('tocar una pestaña la selecciona', async () => {
    const onChange = vi.fn()
    renderPanel(<Harness onChange={onChange} />)
    await userEvent.click(screen.getByRole('tab', { name: 'Listos 1' }))
    expect(onChange).toHaveBeenCalledWith('ready')
    expect(screen.getByRole('tab', { name: 'Listos 1' })).toHaveAttribute('aria-selected', 'true')
  })

  it('las flechas del teclado recorren las pestañas, dan la vuelta y mueven el foco', async () => {
    renderPanel(<Harness />)
    screen.getByRole('tab', { name: 'Nuevos 3' }).focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(screen.getByRole('tab', { name: 'Confirmados 0' })).toHaveFocus()
    expect(screen.getByRole('tab', { name: 'Confirmados 0' })).toHaveAttribute('aria-selected', 'true')
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}')
    expect(screen.getByRole('tab', { name: 'Listos 1' })).toHaveFocus() // de la primera a la última
    await userEvent.keyboard('{ArrowRight}')
    expect(screen.getByRole('tab', { name: 'Nuevos 3' })).toHaveFocus() // de la última a la primera
  })

  it('Inicio y Fin saltan a los extremos', async () => {
    renderPanel(<Harness />)
    screen.getByRole('tab', { name: 'Nuevos 3' }).focus()
    await userEvent.keyboard('{End}')
    expect(screen.getByRole('tab', { name: 'Listos 1' })).toHaveFocus()
    await userEvent.keyboard('{Home}')
    expect(screen.getByRole('tab', { name: 'Nuevos 3' })).toHaveFocus()
  })

  it('solo la pestaña activa entra en el orden de tabulación', () => {
    renderPanel(<Harness />)
    const [first, ...rest] = screen.getAllByRole('tab')
    expect(first).toHaveAttribute('tabindex', '0')
    rest.forEach((tab) => expect(tab).toHaveAttribute('tabindex', '-1'))
  })

  it('cada pestaña mide al menos 48 px de alto (objetivo táctil, RNF2)', () => {
    renderPanel(<Harness />)
    screen.getAllByRole('tab').forEach((tab) => expect(tab).toHaveClass('min-h-12'))
  })

  it('no tiene violaciones de accesibilidad', async () => {
    const { container } = renderPanel(<Harness />)
    await expectNoA11yViolations(container)
  })
})
