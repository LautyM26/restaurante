import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Station } from '../../../src/domain/board'
import type { Order, OrderItem, OrderStatus } from '../../../src/domain/types'
import { useBoard } from '../../../src/panel/board/BoardContext'
import { AlertStack } from '../../../src/panel/alerts/AlertStack'
import { KanbanBoard } from '../../../src/panel/board/KanbanBoard'
import { ServiceError } from '../../../src/services/contracts'
import { createFakeAuthService, testUser } from '../../fixtures/fakeAuthService'
import { makeBoardOrder } from '../../fixtures/boardOrders'
import { createFakeOrderService } from '../../fixtures/fakeOrderService'
import { expectNoA11yViolations, renderPanelBoard, stubViewport } from '../../panelUtils'

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const line = (name: string, quantity = 1): OrderItem => ({
  lineId: name,
  dishId: name,
  name: { es: name },
  quantity,
  unitPriceCents: 1000,
  options: [],
})
const order = (status: OrderStatus, id: string, over: Partial<Order> = {}) =>
  makeBoardOrder(status, { id, code: id.toUpperCase(), items: [line(`Plato de ${id}`)], createdAt: new Date().toISOString(), ...over })

/** Una hora posterior a la de cualquier comanda sembrada (el tablero se queda con la actualización más nueva). */
const later = () => new Date(Date.now() + 10 * 60_000).toISOString()

function BoardAlertStack() {
  return <AlertStack onView={useBoard().focusOrder} />
}

/** Una comanda por columna de Cocina. */
const KITCHEN = [order('pending', 'nu'), order('accepted', 'co'), order('preparing', 'pr'), order('ready', 'li')]

function renderBoard(station: Station, orders: Order[], options: Parameters<typeof renderPanelBoard>[1] = {}) {
  return renderPanelBoard(
    <>
      <KanbanBoard station={station} />
      <BoardAlertStack />
    </>,
    { orders, station, ...options },
  )
}
const region = (name: RegExp | string) => screen.getByRole('region', { name })

describe('KanbanBoard: columnas por estación (plan §3.2)', () => {
  it('Cocina en pantalla ancha muestra las cuatro columnas en orden, cada comanda en la suya', async () => {
    stubViewport(true)
    renderBoard('kitchen', KITCHEN)
    await screen.findByRole('article', { name: /NU/ })
    const names = screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'))
    expect(names).toEqual(['Nuevos, 1 comanda', 'Confirmados, 1 comanda', 'En preparación, 1 comanda', 'Listos, 1 comanda'])
    expect(within(region('Nuevos, 1 comanda')).getByRole('article', { name: /NU/ })).toBeInTheDocument()
    expect(within(region('En preparación, 1 comanda')).getByRole('article', { name: /PR/ })).toBeInTheDocument()
    expect(within(region('Listos, 1 comanda')).getByRole('article', { name: /LI/ })).toBeInTheDocument()
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
  })

  it('Salón: "Listas para servir" primero y "En cocina" con tarjetas compactas', async () => {
    stubViewport(true)
    renderBoard('floor', KITCHEN)
    await screen.findByRole('article', { name: /LI/ })
    const names = screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'))
    expect(names).toEqual(['Listas para servir, 1 comanda', 'En cocina, 3 comandas'])
    const inKitchen = region('En cocina, 3 comandas')
    expect(within(inKitchen).getAllByRole('article')).toHaveLength(3)
    expect(inKitchen.querySelectorAll('details')).toHaveLength(3)
    expect(within(inKitchen).queryByRole('button', { name: /Confirmar|Empezar|Listo/ })).not.toBeInTheDocument()
    expect(within(region('Listas para servir, 1 comanda')).getByRole('button', { name: 'Entregar LI' })).toBeInTheDocument()
  })

  it('ordena por hora de creación dentro de la columna (RF17)', async () => {
    stubViewport(true)
    const t = Date.now()
    renderBoard('kitchen', [
      order('pending', 'segunda', { createdAt: new Date(t - 2 * 60_000).toISOString() }),
      order('pending', 'primera', { createdAt: new Date(t - 5 * 60_000).toISOString() }),
    ])
    await screen.findByRole('article', { name: /PRIMERA/ })
    const codes = within(region(/Nuevos/)).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(codes).toEqual(['PRIMERA', 'SEGUNDA'])
  })

  it('cada columna vacía muestra su propio texto', async () => {
    stubViewport(true)
    renderBoard('kitchen', [order('pending', 'nu')])
    await screen.findByRole('article')
    expect(within(region('Confirmados, 0 comandas')).getByText('Nada confirmado por ahora')).toBeInTheDocument()
    expect(within(region('Listos, 0 comandas')).getByText('Nada listo por ahora')).toBeInTheDocument()
  })
})

describe('KanbanBoard: celular con pestañas (plan §9.6)', () => {
  it('muestra una sola columna con ColumnTabs y los contadores', async () => {
    stubViewport(false)
    renderBoard('kitchen', KITCHEN)
    await screen.findByRole('article', { name: /NU/ })
    expect(screen.getAllByRole('region')).toHaveLength(1)
    expect(screen.getByRole('tab', { name: 'Nuevos 1' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'En preparación 1' })).toHaveAttribute('aria-selected', 'false')
    await userEvent.click(screen.getByRole('tab', { name: 'En preparación 1' }))
    expect(screen.getByRole('tab', { name: 'En preparación 1' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('article', { name: /PR/ })).toBeInTheDocument()
    expect(screen.queryByRole('article', { name: /NU/ })).not.toBeInTheDocument()
  })

  it('Salón empieza en "Listas para servir"', async () => {
    stubViewport(false)
    renderBoard('floor', KITCHEN)
    await screen.findByRole('article', { name: /LI/ })
    expect(screen.getByRole('tab', { name: 'Listas para servir 1' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'En cocina 3' })).toHaveAttribute('aria-selected', 'false')
  })

  it('el panel de la pestaña activa está enlazado con la pestaña', async () => {
    stubViewport(false)
    renderBoard('kitchen', KITCHEN)
    await screen.findByRole('article', { name: /NU/ })
    const tab = screen.getByRole('tab', { name: 'Nuevos 1' })
    const panel = screen.getByRole('tabpanel')
    expect(tab).toHaveAttribute('aria-controls', panel.id)
    expect(panel).toHaveAttribute('aria-labelledby', tab.id)
  })
})

describe('KanbanBoard: acciones (RF23, RF24)', () => {
  it('tocar la acción mueve la tarjeta a la otra columna', async () => {
    stubViewport(true)
    const { orderService } = renderBoard('kitchen', [order('pending', 'nu')])
    await userEvent.click(await screen.findByRole('button', { name: 'Confirmar NU' }))
    expect(orderService.updateOrderStatus).toHaveBeenCalledWith('nu', 'accepted', 'pending')
    await waitFor(() => expect(within(region(/Confirmados/)).getByRole('article', { name: /NU/ })).toBeInTheDocument())
    expect(within(region(/Nuevos/)).queryByRole('article')).not.toBeInTheDocument()
    expect(within(region(/Confirmados/)).getByRole('button', { name: 'Empezar NU' })).toBeInTheDocument()
  })

  it('lleva una comanda de "Nuevas" a "Entregado" solo con botones', async () => {
    stubViewport(true)
    renderBoard('kitchen', [order('pending', 'nu')])
    for (const [label, column] of [
      ['Confirmar', /Confirmados/],
      ['Empezar', /En preparación/],
      ['Listo', /Listos/],
    ] as const) {
      await userEvent.click(await screen.findByRole('button', { name: `${label} NU` }))
      await waitFor(() => expect(within(region(column)).getByRole('article')).toBeInTheDocument())
    }
    await userEvent.click(await screen.findByRole('button', { name: 'Entregar NU' }))
    await waitFor(() => expect(screen.queryByRole('article')).not.toBeInTheDocument())
    expect(screen.getByText('No hay comandas activas')).toBeInTheDocument()
  })

  it('mientras guarda, la tarjeta ya está en la columna nueva con "Guardando"', async () => {
    stubViewport(true)
    const { orderService } = renderBoard('kitchen', [order('pending', 'nu')])
    await screen.findByRole('article')
    let finish!: (order: Order) => void
    orderService.updateOrderStatus.mockReturnValueOnce(new Promise<Order>((resolve) => (finish = resolve)))
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar NU' }))
    const confirmados = region(/Confirmados/)
    expect(within(confirmados).getByRole('button', { name: 'Guardando' })).toHaveAttribute('aria-busy', 'true')
    await act(async () => finish({ ...order('accepted', 'nu') }))
    expect(within(confirmados).getByRole('button', { name: 'Empezar NU' })).toBeInTheDocument()
  })

  it('si falla el guardado la tarjeta vuelve a su columna (RF29)', async () => {
    stubViewport(true)
    const { orderService } = renderBoard('kitchen', [order('pending', 'nu')])
    await screen.findByRole('article')
    orderService.updateOrderStatus.mockRejectedValueOnce(new ServiceError('NETWORK', 'sin red'))
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar NU' }))
    await waitFor(() => expect(within(region(/Nuevos/)).getByRole('button', { name: 'Confirmar NU' })).toBeInTheDocument())
    expect(within(region(/Confirmados/)).queryByRole('article')).not.toBeInTheDocument()
  })
})

describe('KanbanBoard: cancelar con confirmación (RF25)', () => {
  it('"Cancelar" abre el modal y confirmar cancela la comanda', async () => {
    stubViewport(true)
    const { orderService } = renderBoard('kitchen', [order('accepted', 'co')])
    await userEvent.click(await screen.findByRole('button', { name: 'Cancelar CO' }))
    const dialog = await screen.findByRole('dialog', { name: 'Cancelar pedido' })
    expect(within(dialog).getByText('CO')).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancelar pedido' }))
    expect(orderService.updateOrderStatus).toHaveBeenCalledWith('co', 'cancelled', 'accepted')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('"Volver" no cancela nada', async () => {
    stubViewport(true)
    const { orderService } = renderBoard('kitchen', [order('accepted', 'co')])
    await userEvent.click(await screen.findByRole('button', { name: 'Cancelar CO' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Volver' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(orderService.updateOrderStatus).not.toHaveBeenCalled()
    expect(screen.getByRole('article', { name: /CO/ })).toBeInTheDocument()
  })

  it('si otro dispositivo la entrega con el modal abierto, se cierra con el aviso (CL27)', async () => {
    stubViewport(true)
    const target = order('ready', 'li')
    const { orderService } = renderBoard('kitchen', [target])
    await userEvent.click(await screen.findByRole('button', { name: 'Cancelar LI' }))
    await screen.findByRole('dialog')
    act(() =>
      orderService.emit({
        type: 'order.status_changed',
        previousStatus: 'ready',
        order: { ...target, status: 'delivered', updatedAt: new Date(Date.now() + 10 * 60_000).toISOString() },
      }),
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(await within(await screen.findByTestId('alert-stack')).findByText('Esta comanda ya no está activa')).toBeInTheDocument()
  })

  it('una comanda cancelada por otro en preparación queda en su columna con el sello hasta "Entendido" (RF35)', async () => {
    stubViewport(true)
    const target = order('preparing', 'pr')
    const { orderService } = renderBoard('kitchen', [target])
    await screen.findByRole('article', { name: /PR/ })
    act(() =>
      orderService.emit({
        type: 'order.status_changed',
        previousStatus: 'preparing',
        order: { ...target, status: 'cancelled', updatedAt: later(), statusHistory: [...target.statusHistory, { status: 'cancelled', at: later() }] },
      }),
    )
    const column = region(/En preparación/)
    expect(await within(column).findByText('Cancelado', { selector: '.ticket-stamp' })).toBeInTheDocument()
    await userEvent.click(within(column).getByRole('button', { name: 'Entendido' }))
    await waitFor(() => expect(screen.queryByRole('article')).not.toBeInTheDocument())
  })
})

/** Botón de prueba que llama a `focusOrder` como lo hará "Ver" de una alerta (T7). */
function FocusButton({ id }: { id: string }) {
  const { focusOrder } = useBoard()
  return (
    <button type="button" onClick={() => focusOrder(id)}>
      ir a {id}
    </button>
  )
}

describe('KanbanBoard: foco en una tarjeta (RF39)', () => {
  it('en celular cambia a la columna de la tarjeta, la enfoca y la resalta', async () => {
    stubViewport(false)
    const { orderService, authService, realtime } = renderPanelBoard(
      <>
        <KanbanBoard station="kitchen" />
        <FocusButton id="pr" />
      </>,
      { orders: KITCHEN },
    )
    void orderService
    void authService
    void realtime
    await screen.findByRole('article', { name: /NU/ })
    expect(screen.queryByRole('article', { name: /PR/ })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'ir a pr' }))
    const card = await screen.findByRole('article', { name: /PR/ })
    expect(screen.getByRole('tab', { name: 'En preparación 1' })).toHaveAttribute('aria-selected', 'true')
    await waitFor(() => expect(card).toHaveFocus())
    expect(card).toHaveAttribute('data-highlight', 'true')
  })

  it('en pantalla ancha enfoca la tarjeta sin cambiar nada más', async () => {
    stubViewport(true)
    renderPanelBoard(
      <>
        <KanbanBoard station="kitchen" />
        <FocusButton id="li" />
      </>,
      { orders: KITCHEN },
    )
    await screen.findByRole('article', { name: /LI/ })
    await userEvent.click(screen.getByRole('button', { name: 'ir a li' }))
    await waitFor(() => expect(screen.getByRole('article', { name: /LI/ })).toHaveFocus())
  })

  it('el resaltado se apaga solo al rato', async () => {
    stubViewport(true)
    vi.useFakeTimers()
    renderPanelBoard(
      <>
        <KanbanBoard station="kitchen" />
        <FocusButton id="li" />
      </>,
      { orders: KITCHEN },
    )
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100)
    })
    fireEvent.click(screen.getByRole('button', { name: 'ir a li' }))
    const card = screen.getByRole('article', { name: /LI/ })
    expect(card).toHaveAttribute('data-highlight', 'true')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500)
    })
    expect(card).not.toHaveAttribute('data-highlight')
  })

  it('pedir una comanda que no está no rompe nada', async () => {
    stubViewport(true)
    renderPanelBoard(
      <>
        <KanbanBoard station="kitchen" />
        <FocusButton id="fantasma" />
      </>,
      { orders: KITCHEN },
    )
    await screen.findByRole('article', { name: /LI/ })
    await userEvent.click(screen.getByRole('button', { name: 'ir a fantasma' }))
    expect(screen.getAllByRole('article')).toHaveLength(4)
  })
})

describe('KanbanBoard: sesión vencida y demora', () => {
  it('con la sesión vencida el tablero se atenúa y queda inerte (RF7)', async () => {
    stubViewport(true)
    const authService = createFakeAuthService()
    renderBoard('kitchen', KITCHEN, { authService })
    await screen.findByRole('article', { name: /NU/ })
    const board = screen.getByTestId('kanban-board')
    expect(board).not.toHaveAttribute('inert')
    act(() => authService.setState({ status: 'expired', user: testUser }))
    expect(board).toHaveAttribute('inert')
    expect(board).toHaveClass('opacity-55')
  })

  it('una comanda cumple los 10 minutos y se marca demorada sin recargar (CL28)', async () => {
    stubViewport(true)
    vi.useFakeTimers()
    renderBoard('kitchen', [order('pending', 'nu', { createdAt: new Date(Date.now() - 9 * 60_000 - 50_000).toISOString() })])
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100)
    })
    expect(screen.queryByText(/Demorada/)).not.toBeInTheDocument()
    for (let i = 0; i < 16; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000)
      })
    }
    expect(screen.getByText('Demorada · 10 min')).toBeInTheDocument()
  })
})

describe('KanbanBoard: estados de carga', () => {
  it('mientras carga muestra el esqueleto con forma de columnas', () => {
    stubViewport(true)
    const orderService = createFakeOrderService()
    orderService.listOrders.mockReturnValue(new Promise(() => {}))
    const { container } = renderBoard('kitchen', [], { orderService })
    expect(container.querySelectorAll('[data-skeleton-column]')).toHaveLength(4)
  })

  it('si la carga falla ofrece "Reintentar" y, al reintentar, muestra el tablero', async () => {
    stubViewport(true)
    const orderService = createFakeOrderService({ orders: [order('pending', 'nu')] })
    orderService.listOrders.mockRejectedValueOnce(new ServiceError('NETWORK', 'sin red'))
    renderBoard('kitchen', [], { orderService })
    await userEvent.click(await screen.findByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('article', { name: /NU/ })).toBeInTheDocument()
  })

  it('sin comandas muestra el vacío general con la hora', async () => {
    stubViewport(true)
    renderBoard('kitchen', [])
    expect(await screen.findByText('No hay comandas activas')).toBeInTheDocument()
    expect(screen.getByText(/^Actualizado /)).toBeInTheDocument()
  })
})

describe('KanbanBoard: accesibilidad', () => {
  it('no tiene violaciones (ancho, celular, Salón y con el modal abierto)', async () => {
    stubViewport(true)
    const wide = renderBoard('kitchen', [...KITCHEN, order('pending', 'viejo', { createdAt: new Date(Date.now() - 20 * 60_000).toISOString(), note: 'Con prisa' })])
    await screen.findByRole('article', { name: /LI/ })
    await expectNoA11yViolations(wide.container)
    wide.unmount()

    const floor = renderBoard('floor', KITCHEN)
    await screen.findByRole('article', { name: /LI/ })
    await expectNoA11yViolations(floor.container)
    floor.unmount()

    stubViewport(false)
    const narrow = renderBoard('kitchen', KITCHEN)
    await screen.findByRole('article', { name: /NU/ })
    await expectNoA11yViolations(narrow.container)
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar NU' }))
    await screen.findByRole('dialog')
    await expectNoA11yViolations(narrow.container)
  })
})
