import type { ReactElement } from 'react'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Station } from '../../../src/domain/board'
import type { Order, OrderItem, OrderStatus } from '../../../src/domain/types'
import { I18nProvider, LANG_STORAGE_KEY } from '../../../src/i18n/I18nContext'
import { formatTime } from '../../../src/i18n/format'
import type { BoardItem } from '../../../src/panel/board/BoardContext'
import { OrderTicket } from '../../../src/panel/board/OrderTicket'
import { makeBoardOrder } from '../../fixtures/boardOrders'
import { expectNoA11yViolations, renderPanel } from '../../panelUtils'

const CREATED = '2026-10-11T12:00:00.000Z'
const MIN = 60_000
/** "Ahora" = 7 minutos después de crearse. */
const NOW = Date.parse(CREATED) + 7 * MIN

const dish = (over: Partial<OrderItem> = {}): OrderItem => ({
  lineId: 'l1',
  dishId: 'd1',
  name: { es: 'Milanesa napolitana', en: 'Neapolitan cutlet' },
  quantity: 2,
  unitPriceCents: 1000,
  options: [],
  ...over,
})

const item = (status: OrderStatus, over: Partial<Order> & { enteredAt?: string } = {}, extra: Partial<BoardItem> = {}): BoardItem => ({
  order: makeBoardOrder(status, { id: 'o1', items: [dish()], createdAt: CREATED, ...over }),
  status,
  moving: false,
  ...extra,
})

interface Overrides {
  station?: Station
  compact?: boolean
  now?: number
  highlighted?: boolean
}
const handlers = () => ({ onAction: vi.fn(), onCancel: vi.fn(), onAcknowledge: vi.fn() })

function ticketElement(board: BoardItem, { station = 'kitchen', compact = false, now = NOW, highlighted = false }: Overrides = {}, h = handlers()): ReactElement {
  return (
    <I18nProvider>
      <OrderTicket item={board} station={station} compact={compact} now={now} highlighted={highlighted} {...h} />
    </I18nProvider>
  )
}
const renderTicket = (board: BoardItem, overrides: Overrides = {}) => {
  const h = handlers()
  return { h, ...renderPanel(ticketElement(board, overrides, h)) }
}

afterEach(() => localStorage.clear())

describe('OrderTicket: contenido de la comanda (RF16)', () => {
  it('muestra código, mesa, hora de llegada, "hace 7 min" y el estado con texto', () => {
    renderTicket(item('pending'))
    const card = screen.getByRole('article', { name: 'Pedido K7F2, mesa 12' })
    expect(within(card).getByRole('heading', { name: 'K7F2' })).toBeInTheDocument()
    expect(within(card).getByText('Mesa 12')).toBeInTheDocument()
    expect(within(card).getByText(`${formatTime(CREATED, 'es')} · hace 7 min`)).toBeInTheDocument()
    expect(within(card).getByText('Enviado')).toBeInTheDocument() // el estado va en texto, no solo en color
  })

  it('muestra cuánto lleva en su estado actual (desde la última entrada del historial)', () => {
    renderTicket(item('preparing', { enteredAt: new Date(NOW - 3 * MIN).toISOString() }))
    expect(screen.getByText('En preparación')).toBeInTheDocument()
    expect(screen.getByText('hace 3 min')).toBeInTheDocument()
  })

  it('dice "ahora" y nunca un tiempo negativo si el reloj va atrasado (CL29)', () => {
    renderTicket(item('preparing', { enteredAt: new Date(NOW + 5 * MIN).toISOString() }))
    expect(screen.getByText('ahora')).toBeInTheDocument()
    expect(screen.queryByText(/-\d/)).not.toBeInTheDocument()
  })

  it('lista cada línea con su cantidad, opciones y nota destacada, y la nota general al final', () => {
    renderTicket(
      item('accepted', {
        items: [
          dish({
            options: [
              { groupId: 'g', optionId: 'a', name: { es: 'Jugoso' }, priceDeltaCents: 0 },
              { groupId: 'g', optionId: 'b', name: { es: 'Sin sal' }, priceDeltaCents: 0 },
            ],
            note: 'Sin queso gratinado',
          }),
          dish({ lineId: 'l2', name: { es: 'Flan' }, quantity: 1 }),
        ],
        note: 'Es un cumpleaños',
      }),
    )
    const lines = screen.getAllByRole('listitem')
    expect(lines).toHaveLength(2)
    expect(within(lines[0]).getByText('2×')).toBeInTheDocument()
    expect(within(lines[0]).getByText('Milanesa napolitana')).toBeInTheDocument()
    expect(within(lines[0]).getByText('Jugoso · Sin sal')).toBeInTheDocument()
    expect(within(lines[0]).getByText('Sin queso gratinado').closest('[data-note]')).toHaveTextContent('Nota')
    expect(within(lines[1]).getByText('1×')).toBeInTheDocument()
    const general = screen.getByText('Es un cumpleaños')
    expect(general.closest('[data-note]')).toHaveTextContent('Nota del pedido')
    // la nota general viene después de todas las líneas
    expect(lines[1].compareDocumentPosition(general) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('en Salón la mesa va antes que el código; en Cocina, al revés', () => {
    const { unmount } = renderTicket(item('ready'), { station: 'floor' })
    const table = screen.getByText('Mesa 12')
    const code = screen.getByRole('heading', { name: 'K7F2' })
    expect(table.compareDocumentPosition(code) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    unmount()

    renderTicket(item('ready'), { station: 'kitchen' })
    const table2 = screen.getByText('Mesa 12')
    const code2 = screen.getByRole('heading', { name: 'K7F2' })
    expect(code2.compareDocumentPosition(table2) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('textos muy largos y en inglés aparecen completos y se parten en vez de cortarse (CL19)', () => {
    localStorage.setItem(LANG_STORAGE_KEY, 'en')
    const longNote = 'x'.repeat(220)
    const longName = 'Pneumonoultramicroscopicsilicovolcanoconiosis'.repeat(3)
    renderTicket(
      item('pending', {
        items: [dish({ name: { es: 'Plato', en: longName }, note: longNote }), dish({ lineId: 'l2', name: { es: 'Postre', en: 'Dessert' } })],
        note: longNote,
      }),
    )
    expect(screen.getByText(longName)).toHaveClass('break-words')
    expect(screen.getAllByText(longNote)).toHaveLength(2)
    screen.getAllByText(longNote).forEach((node) => expect(node).toHaveClass('break-words'))
    expect(screen.getByText('Dessert')).toBeInTheDocument()
    expect(screen.getByText('Sent')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confirm K7F2' })).toBeInTheDocument()
  })

  it('con diez líneas muestra todas (sin recortar la lista)', () => {
    const items = Array.from({ length: 10 }, (_, i) => dish({ lineId: `l${i}`, name: { es: `Plato ${i}` }, quantity: i + 1 }))
    renderTicket(item('pending', { items }))
    expect(screen.getAllByRole('listitem')).toHaveLength(10)
    expect(screen.getByText('10×')).toBeInTheDocument()
  })
})

describe('OrderTicket: variante compacta (Salón, "En cocina")', () => {
  it('muestra código, mesa, estado, tiempo y "3 platos", con el detalle en <details>', async () => {
    renderTicket(item('preparing', { items: [dish({ quantity: 2 }), dish({ lineId: 'l2', name: { es: 'Flan' }, quantity: 1 })] }), {
      station: 'floor',
      compact: true,
    })
    const card = screen.getByRole('article')
    expect(within(card).getByRole('heading', { name: 'K7F2' })).toBeInTheDocument()
    expect(within(card).getByText('Mesa 12')).toBeInTheDocument()
    expect(within(card).getByText('En preparación')).toBeInTheDocument()
    const summary = within(card).getByText('3 platos')
    const details = summary.closest('details')!
    expect(details).not.toHaveAttribute('open')
    await userEvent.click(summary)
    expect(details).toHaveAttribute('open')
    expect(within(details).getByText('Milanesa napolitana')).toBeInTheDocument()
  })

  it('con un solo plato dice "1 plato" y no ofrece la acción principal', () => {
    renderTicket(item('pending', { items: [dish({ quantity: 1 })] }), { station: 'floor', compact: true })
    expect(screen.getByText('1 plato')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Confirmar|Empezar|Listo|Entregar/ })).not.toBeInTheDocument()
  })
})

describe('OrderTicket: acción principal y cancelar (RF23, RF24)', () => {
  it.each<[Station, OrderStatus, string, OrderStatus]>([
    ['kitchen', 'pending', 'Confirmar', 'accepted'],
    ['kitchen', 'accepted', 'Empezar', 'preparing'],
    ['kitchen', 'preparing', 'Listo', 'ready'],
    ['kitchen', 'ready', 'Entregar', 'delivered'],
    ['floor', 'ready', 'Entregar', 'delivered'],
  ])('%s · %s → botón "%s" pide pasar a %s', async (station, status, label, to) => {
    const { h } = renderTicket(item(status), { station })
    await userEvent.click(screen.getByRole('button', { name: `${label} K7F2` }))
    expect(h.onAction).toHaveBeenCalledWith('o1', to)
  })

  it('en Cocina, "Entregar" es la variante secundaria; el resto, la principal', () => {
    const { unmount } = renderTicket(item('ready'), { station: 'kitchen' })
    expect(screen.getByRole('button', { name: 'Entregar K7F2' })).toHaveClass('btn-bone--secondary')
    unmount()
    renderTicket(item('pending'), { station: 'kitchen' })
    expect(screen.getByRole('button', { name: 'Confirmar K7F2' })).not.toHaveClass('btn-bone--secondary')
  })

  it('en Salón una comanda que no está lista no tiene acción principal, pero sí "Cancelar"', async () => {
    const { h } = renderTicket(item('accepted'), { station: 'floor' })
    expect(screen.queryByRole('button', { name: /Empezar/ })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar K7F2' }))
    expect(h.onCancel).toHaveBeenCalledWith('o1')
  })

  it('"Cancelar" mide al menos 48 px de alto', () => {
    renderTicket(item('pending'))
    expect(screen.getByRole('button', { name: 'Cancelar K7F2' })).toHaveClass('min-h-12')
  })

  it('mientras se guarda el movimiento la acción dice "Guardando", no dispara y "Cancelar" se apaga (RF30)', async () => {
    const { h } = renderTicket(item('accepted', {}, { moving: true }))
    const action = screen.getByRole('button', { name: 'Guardando' })
    expect(action).toHaveAttribute('aria-busy', 'true')
    await userEvent.click(action)
    expect(h.onAction).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Cancelar K7F2' })).toBeDisabled()
  })
})

describe('OrderTicket: demora (RF47)', () => {
  const pendingAt = (minutesAgo: number) => item('pending', { createdAt: new Date(NOW - minutesAgo * MIN).toISOString() })

  it('al cumplirse el plazo aparece el chip "Demorada · 12 min" con su marca visual', () => {
    renderTicket(pendingAt(12))
    expect(screen.getByText('Demorada · 12 min')).toBeInTheDocument()
    expect(screen.getByRole('article')).toHaveAttribute('data-delayed', 'true')
  })

  it('a los 9 minutos no hay chip y a los 10 sí (misma tarjeta, otro "ahora")', () => {
    const board = pendingAt(9)
    const { rerender } = renderTicket(board)
    expect(screen.queryByText(/Demorada/)).not.toBeInTheDocument()
    rerender(ticketElement(board, { now: NOW + MIN }))
    expect(screen.getByText('Demorada · 10 min')).toBeInTheDocument()
  })

  it('una comanda ya confirmada deja de estar demorada aunque sea vieja', () => {
    renderTicket(item('accepted', { createdAt: new Date(NOW - 30 * MIN).toISOString() }))
    expect(screen.queryByText(/Demorada/)).not.toBeInTheDocument()
  })
})

describe('OrderTicket: sello de cancelación (RF35)', () => {
  const stamped = () => item('cancelled', {}, { cancelAck: 'pending', cancelledFrom: 'preparing' })

  it('muestra el sello "Cancelado" con "Entendido" y deja las acciones inertes', async () => {
    const { h } = renderTicket(stamped())
    const stamp = screen.getByText('Cancelado', { selector: '.ticket-stamp' })
    expect(stamp).toBeInTheDocument()
    expect(stamp).not.toHaveTextContent('cliente')
    const body = screen.getByText('Milanesa napolitana').closest('[inert]')
    expect(body).not.toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Entendido' }))
    expect(h.onAcknowledge).toHaveBeenCalledWith('o1')
  })

  it('dice "Cancelado por el cliente" cuando el historial lo informa', () => {
    const order = makeBoardOrder('cancelled', { id: 'o1', items: [dish()], createdAt: CREATED })
    order.statusHistory = order.statusHistory.map((h) => (h.status === 'cancelled' ? { ...h, by: 'customer' as const } : h))
    renderTicket({ order, status: 'cancelled', moving: false, cancelAck: 'pending', cancelledFrom: 'pending' })
    expect(screen.getByText('Cancelado por el cliente')).toBeInTheDocument()
  })

  it('"Entendido" no queda dentro de la zona inerte', () => {
    renderTicket(stamped())
    expect(screen.getByRole('button', { name: 'Entendido' }).closest('[inert]')).toBeNull()
  })
})

describe('OrderTicket: foco y resaltado (RF39)', () => {
  it('se puede enfocar por código (tabIndex -1) y marca el resaltado', () => {
    renderTicket(item('pending'), { highlighted: true })
    const card = screen.getByRole('article')
    expect(card).toHaveAttribute('data-order-id', 'o1')
    expect(card).toHaveAttribute('tabindex', '-1')
    expect(card).toHaveAttribute('data-highlight', 'true')
    card.focus()
    expect(card).toHaveFocus()
  })

  it('sin resaltar no lleva la marca', () => {
    renderTicket(item('pending'))
    expect(screen.getByRole('article')).not.toHaveAttribute('data-highlight')
  })
})

describe('OrderTicket: accesibilidad', () => {
  const cases: [string, BoardItem, Overrides][] = [
    ['normal', item('preparing'), {}],
    ['compacta', item('pending'), { station: 'floor', compact: true }],
    ['demorada con nota', item('pending', { createdAt: new Date(NOW - 15 * MIN).toISOString(), note: 'Con prisa' }), {}],
    ['con sello', item('cancelled', {}, { cancelAck: 'pending', cancelledFrom: 'ready' }), { station: 'floor' }],
  ]
  it.each(cases)('no tiene violaciones (%s)', async (_name, board, overrides) => {
    const { container } = renderTicket(board, overrides)
    await expectNoA11yViolations(container)
  })
})
