import type { ReactElement } from 'react'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../src/i18n/I18nContext'
import { PillAction } from '../../src/ui/PillAction'
import { expectNoA11yViolations, renderWithProviders } from '../utils'

// El I18nProvider va dentro del elemento para que `rerender` lo conserve.
const withI18n = (ui: ReactElement) => <I18nProvider>{ui}</I18nProvider>
const renderAction = (ui: ReactElement) => renderWithProviders(withI18n(ui))

describe('PillAction: botón píldora hueso del tablero (plan §9.5)', () => {
  it('es un <button type="button"> con texto, dispara onClick y su flecha es decorativa', async () => {
    const onClick = vi.fn()
    const { container } = renderAction(<PillAction onClick={onClick}>Confirmar</PillAction>)

    const button = screen.getByRole('button', { name: 'Confirmar' })
    expect(button.tagName).toBe('BUTTON')
    expect(button).toHaveAttribute('type', 'button')
    expect(button).toHaveClass('btn-bone')
    expect(container.querySelector('[data-pill-arrow]')).toHaveAttribute('aria-hidden', 'true')

    await userEvent.click(button)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('mide 56 px de alto por clase (objetivo táctil, RNF2)', () => {
    renderAction(<PillAction>Listo</PillAction>)
    expect(screen.getByRole('button', { name: 'Listo' })).toHaveClass('h-14')
  })

  it('cargando: aria-busy, dice "Guardando" y no dispara (doble toque, RF30)', async () => {
    const onClick = vi.fn()
    renderAction(
      <PillAction loading onClick={onClick}>
        Confirmar
      </PillAction>,
    )
    const button = screen.getByRole('button', { name: 'Guardando' })
    expect(button).toHaveAttribute('aria-busy', 'true')
    expect(screen.queryByText('Confirmar')).not.toBeInTheDocument()
    await userEvent.click(button)
    expect(onClick).not.toHaveBeenCalled()
  })

  it('deshabilitado no dispara', async () => {
    const onClick = vi.fn()
    renderAction(
      <PillAction disabled onClick={onClick}>
        Entregar
      </PillAction>,
    )
    const button = screen.getByRole('button', { name: 'Entregar' })
    expect(button).toBeDisabled()
    await userEvent.click(button)
    expect(onClick).not.toHaveBeenCalled()
  })

  it('la variante secundaria solo cambia el material; sigue siendo el mismo botón', () => {
    renderAction(<PillAction variant="secondary">Entregar</PillAction>)
    const button = screen.getByRole('button', { name: 'Entregar' })
    expect(button).toHaveClass('btn-bone', 'btn-bone--secondary', 'h-14')
  })

  it('un nombre accesible propio reemplaza al texto, salvo mientras guarda', () => {
    const { rerender } = renderAction(<PillAction aria-label="Confirmar K7F2">Confirmar</PillAction>)
    expect(screen.getByRole('button', { name: 'Confirmar K7F2' })).toBeInTheDocument()
    rerender(
      withI18n(
        <PillAction loading aria-label="Confirmar K7F2">
          Confirmar
        </PillAction>,
      ),
    )
    expect(screen.getByRole('button', { name: 'Guardando' })).toBeInTheDocument()
  })

  it('no tiene violaciones de accesibilidad', async () => {
    const { container } = renderAction(
      <>
        <PillAction>Confirmar</PillAction>
        <PillAction variant="secondary" loading>
          Entregar
        </PillAction>
      </>,
    )
    await expectNoA11yViolations(container)
  })
})
