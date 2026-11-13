import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../../src/i18n/I18nContext'
import { formatTime } from '../../../src/i18n/format'
import { BoardEmpty, BoardError, BoardSkeleton } from '../../../src/panel/board/BoardStates'
import { expectNoA11yViolations, renderPanel } from '../../panelUtils'

const wrap = (ui: React.ReactNode) => <I18nProvider>{ui}</I18nProvider>

describe('BoardSkeleton: carga con la forma del tablero (RF13)', () => {
  it('Cocina dibuja cuatro columnas y avisa "Cargando comandas" con texto', () => {
    const { container } = renderPanel(wrap(<BoardSkeleton station="kitchen" />))
    expect(container.querySelectorAll('[data-skeleton-column]')).toHaveLength(4)
    expect(screen.getByRole('status')).toHaveTextContent('Cargando comandas')
  })

  it('Salón dibuja dos columnas', () => {
    const { container } = renderPanel(wrap(<BoardSkeleton station="floor" />))
    expect(container.querySelectorAll('[data-skeleton-column]')).toHaveLength(2)
  })

  it('los bloques son decorativos (aria-hidden)', () => {
    const { container } = renderPanel(wrap(<BoardSkeleton station="kitchen" />))
    container.querySelectorAll('[data-skeleton-column] > *').forEach((block) => expect(block).toHaveAttribute('aria-hidden', 'true'))
  })
})

describe('BoardError: la carga falló (RF13)', () => {
  it('con conexión dice que no se pudo cargar y "Reintentar" vuelve a pedir', async () => {
    const onRetry = vi.fn()
    renderPanel(wrap(<BoardError offline={false} onRetry={onRetry} />))
    expect(screen.getByRole('alert')).toHaveTextContent('No pudimos cargar las comandas')
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('sin conexión el mensaje es distinto y habla de la conexión', () => {
    renderPanel(wrap(<BoardError offline onRetry={() => {}} />))
    expect(screen.getByRole('alert')).toHaveTextContent('Sin conexión')
    expect(screen.queryByText(/No pudimos cargar/)).not.toBeInTheDocument()
  })
})

describe('BoardEmpty: tablero sin comandas', () => {
  it('dice que no hay comandas activas y desde cuándo se sabe', () => {
    const at = Date.parse('2026-10-11T21:04:00.000Z')
    renderPanel(wrap(<BoardEmpty updatedAt={at} />))
    expect(screen.getByText('No hay comandas activas')).toBeInTheDocument()
    expect(screen.getByText(`Actualizado ${formatTime(new Date(at).toISOString(), 'es')}`)).toBeInTheDocument()
  })

  it('sin hora conocida no inventa una', () => {
    renderPanel(wrap(<BoardEmpty updatedAt={null} />))
    expect(screen.getByText('No hay comandas activas')).toBeInTheDocument()
    expect(screen.queryByText(/Actualizado/)).not.toBeInTheDocument()
  })
})

describe('BoardStates: accesibilidad', () => {
  it('ninguno tiene violaciones', async () => {
    const view = renderPanel(
      wrap(
        <>
          <BoardSkeleton station="kitchen" />
          <BoardError offline={false} onRetry={() => {}} />
          <BoardEmpty updatedAt={Date.now()} />
        </>,
      ),
    )
    await expectNoA11yViolations(view.container)
  })
})
