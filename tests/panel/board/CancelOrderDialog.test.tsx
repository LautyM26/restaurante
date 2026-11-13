import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Order } from '../../../src/domain/types'
import { CancelOrderDialog } from '../../../src/panel/board/CancelOrderDialog'
import { makeBoardOrder } from '../../fixtures/boardOrders'
import { expectNoA11yViolations, renderPanelBoard } from '../../panelUtils'

const fresh = (over: Partial<Order> = {}) => makeBoardOrder('preparing', { id: 'a', code: 'K7F2', tableId: 12, createdAt: new Date().toISOString(), ...over })

function setup(orders: Order[] = [fresh()], orderId: string | null = 'a') {
  const onClose = vi.fn()
  const onUnavailable = vi.fn()
  const view = renderPanelBoard(<CancelOrderDialog orderId={orderId} onClose={onClose} onUnavailable={onUnavailable} />, { orders })
  return { onClose, onUnavailable, ...view }
}

describe('CancelOrderDialog (RF25)', () => {
  it('muestra código, mesa y estado actual, y avisa que no se puede deshacer', async () => {
    setup()
    const dialog = await screen.findByRole('dialog', { name: 'Cancelar pedido' })
    expect(within(dialog).getByText('K7F2')).toBeInTheDocument()
    expect(within(dialog).getByText('Mesa 12')).toBeInTheDocument()
    expect(within(dialog).getByText('En preparación')).toBeInTheDocument()
    expect(dialog).toHaveAccessibleDescription('Esta acción no se puede deshacer.')
  })

  it('el foco inicial está en "Volver", la opción segura', async () => {
    setup()
    await screen.findByRole('dialog')
    expect(screen.getByRole('button', { name: 'Volver' })).toHaveFocus()
  })

  it('"Volver" cierra sin cancelar', async () => {
    const { onClose, orderService } = setup()
    await userEvent.click(await screen.findByRole('button', { name: 'Volver' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(orderService.updateOrderStatus).not.toHaveBeenCalled()
  })

  it('confirmar llama a move(id, "cancelled") con el estado que veía y cierra', async () => {
    const { onClose, orderService } = setup([fresh({ id: 'b', code: 'ZZ99' }), fresh()], 'a')
    await userEvent.click(await screen.findByRole('button', { name: 'Cancelar pedido' }))
    expect(orderService.updateOrderStatus).toHaveBeenCalledTimes(1)
    expect(orderService.updateOrderStatus).toHaveBeenCalledWith('a', 'cancelled', 'preparing')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('sin comanda elegida no se abre', async () => {
    setup([fresh()], null)
    await act(async () => {})
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('si la comanda deja de estar activa mientras está abierto, se cierra y avisa (CL27)', async () => {
    const order = fresh()
    const { onClose, onUnavailable, orderService } = setup([order])
    await screen.findByRole('dialog')
    act(() =>
      orderService.emit({
        type: 'order.status_changed',
        previousStatus: 'preparing',
        order: { ...order, status: 'delivered', updatedAt: new Date(Date.now() + 10 * 60_000).toISOString() },
      }),
    )
    await waitFor(() => expect(onUnavailable).toHaveBeenCalledTimes(1))
    expect(onClose).toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('si la comanda ya no existe al abrir, no abre y avisa', async () => {
    const { onUnavailable, onClose } = setup([fresh()], 'fantasma')
    await waitFor(() => expect(onUnavailable).toHaveBeenCalledTimes(1))
    expect(onClose).toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('no tiene violaciones de accesibilidad', async () => {
    const { container } = setup()
    await screen.findByRole('dialog')
    await expectNoA11yViolations(container)
  })
})
