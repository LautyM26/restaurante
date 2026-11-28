import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { alertsForChange } from '../../../src/domain/alertRules'
import type { Station } from '../../../src/domain/board'
import { AlertDialogHost } from '../../../src/panel/alerts/AlertDialogHost'
import { AlertsProvider, useAlerts } from '../../../src/panel/alerts/AlertsContext'
import type { AlertsApi } from '../../../src/panel/alerts/AlertsContext'
import { makeBoardOrder } from '../../fixtures/boardOrders'
import { createFakeSoundPlayer } from '../../fixtures/fakeSoundPlayer'
import { expectNoA11yViolations, renderWithProviders } from '../../utils'

const cancelled = (id: string, table: string, previous: 'preparing' | 'accepted' | 'ready', station: Station = 'kitchen') =>
  alertsForChange({ type: 'status', order: makeBoardOrder('cancelled', { id, code: id.toUpperCase(), tableId: Number(table) }), previous }, { station, origin: 'live' })[0]

function setup() {
  const onAcknowledgeCancel = vi.fn<(orderId: string) => void>()
  let api!: AlertsApi
  function Capture() {
    api = useAlerts()
    return null
  }
  const view = renderWithProviders(
    <AlertsProvider station="kitchen" soundPlayer={createFakeSoundPlayer()}>
      <Capture />
      <AlertDialogHost onAcknowledgeCancel={onAcknowledgeCancel} />
    </AlertsProvider>,
    { i18n: true, liveRegion: true },
  )
  return { ...view, onAcknowledgeCancel, push: (...drafts: ReturnType<typeof cancelled>[]) => act(() => api.push(drafts)) }
}

describe('AlertDialogHost', () => {
  it('sin críticas no muestra nada', () => {
    setup()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('una cancelación crítica abre un alertdialog con el título, la mesa y el estado anterior', async () => {
    const h = setup()
    h.push(cancelled('k7f2', '12', 'preparing'))
    const dialog = await screen.findByRole('alertdialog', { name: /Pedido K7F2 cancelado/i })
    expect(dialog).toHaveAccessibleDescription(/Mesa 12.*En preparación/)
    expect(screen.queryByText(/de \d/)).not.toBeInTheDocument() // una sola: sin "1 de N"
  })

  it('con un estado anterior distinto muestra ese estado (triangulación)', async () => {
    const h = setup()
    h.push(cancelled('ab12', '5', 'accepted'))
    expect(await screen.findByRole('alertdialog')).toHaveAccessibleDescription(/Mesa 5.*Confirmado/)
  })

  it('con varias muestra "1 de 3" y "Entendido" pasa a la siguiente y avisa al tablero', async () => {
    const h = setup()
    h.push(cancelled('a', '1', 'preparing'), cancelled('b', '2', 'preparing'), cancelled('c', '3', 'accepted'))
    expect(await screen.findByText('1 de 3')).toBeInTheDocument()
    expect(screen.getByRole('alertdialog')).toHaveAccessibleName(/Pedido A cancelado/i)

    await userEvent.click(screen.getByRole('button', { name: 'Entendido' }))
    expect(h.onAcknowledgeCancel).toHaveBeenCalledWith('a')
    expect(await screen.findByText('1 de 2')).toBeInTheDocument()
    expect(screen.getByRole('alertdialog')).toHaveAccessibleName(/Pedido B cancelado/i)
  })

  it('"Entendido" de la última cierra el modal', async () => {
    const h = setup()
    h.push(cancelled('a', '1', 'preparing'))
    await userEvent.click(await screen.findByRole('button', { name: 'Entendido' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(h.onAcknowledgeCancel).toHaveBeenCalledTimes(1)
  })

  it('Escape no cierra el modal y "Entendido" tiene el foco inicial', async () => {
    const h = setup()
    h.push(cancelled('a', '1', 'preparing'))
    const dialog = await screen.findByRole('alertdialog')
    expect(screen.getByRole('button', { name: 'Entendido' })).toHaveFocus()
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    expect(h.onAcknowledgeCancel).not.toHaveBeenCalled()
  })

  it('no tiene violaciones de accesibilidad', async () => {
    const h = setup()
    h.push(cancelled('a', '1', 'preparing'), cancelled('b', '2', 'ready'))
    await screen.findByRole('alertdialog')
    await expectNoA11yViolations(document.body)
  })
})
