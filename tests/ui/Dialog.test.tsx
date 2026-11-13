import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { Dialog } from '../../src/ui/Dialog'
import { expectNoA11yViolations, renderWithProviders } from '../utils'

interface HarnessProps {
  role?: 'dialog' | 'alertdialog'
  initialFocus?: string
  onClose?: () => void
}

function Harness({ role = 'dialog', initialFocus, onClose = () => {} }: HarnessProps) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Abrir
      </button>
      <Dialog
        open={open}
        role={role}
        title="Aviso"
        description="Detalle del aviso"
        initialFocus={initialFocus}
        onClose={() => {
          setOpen(false)
          onClose()
        }}
      >
        <button type="button">Primero</button>
        <button type="button" data-testid="segundo">
          Segundo
        </button>
      </Dialog>
    </>
  )
}

const renderHarness = (props?: HarnessProps) => renderWithProviders(<Harness {...props} />, { i18n: true })

async function open(role: 'dialog' | 'alertdialog' = 'dialog') {
  await userEvent.click(screen.getByRole('button', { name: 'Abrir' }))
  return screen.findByRole(role, { name: 'Aviso' })
}

describe('Dialog: modal centrado con <dialog> nativo', () => {
  it('cerrado no hay diálogo; abierto es un dialog con nombre y descripción accesibles', async () => {
    renderHarness()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    const dialog = await open()
    expect(dialog).toHaveAccessibleDescription('Detalle del aviso')
  })

  it('con role="alertdialog" expone ese rol y no el de dialog', async () => {
    renderHarness({ role: 'alertdialog' })
    await open('alertdialog')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('el foco inicial es configurable con un selector y, por defecto, el primer control', async () => {
    const { unmount } = renderHarness()
    await open()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Cerrar' })).toHaveFocus())
    unmount()

    renderHarness({ initialFocus: '[data-testid="segundo"]' })
    await open()
    await waitFor(() => expect(screen.getByTestId('segundo')).toHaveFocus())
  })

  it('un dialog se cierra con Escape, con el botón de cerrar y tocando el fondo', async () => {
    const onClose = vi.fn()
    renderHarness({ onClose })

    await open()
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(onClose).toHaveBeenCalledTimes(1)

    await open()
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    await open()
    const backdrop = document.querySelector('[data-dialog-backdrop]') as HTMLElement
    await userEvent.click(backdrop)
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(onClose).toHaveBeenCalledTimes(3)
  })

  it('un alertdialog NO se cierra con Escape ni tocando el fondo y no ofrece botón de cerrar', async () => {
    const onClose = vi.fn()
    renderHarness({ role: 'alertdialog', onClose })
    await open('alertdialog')

    await userEvent.keyboard('{Escape}')
    await userEvent.click(document.querySelector('[data-dialog-backdrop]') as HTMLElement)

    expect(screen.getByRole('alertdialog', { name: 'Aviso' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cerrar' })).not.toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('al cerrarse el foco vuelve al disparador', async () => {
    renderHarness()
    const trigger = screen.getByRole('button', { name: 'Abrir' })
    await open()
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(trigger).toHaveFocus()
  })

  it('no tiene violaciones de accesibilidad (dialog y alertdialog)', async () => {
    const first = renderHarness()
    await open()
    await expectNoA11yViolations(first.container)
    first.unmount()

    const second = renderHarness({ role: 'alertdialog' })
    await open('alertdialog')
    await expectNoA11yViolations(second.container)
  })
})
