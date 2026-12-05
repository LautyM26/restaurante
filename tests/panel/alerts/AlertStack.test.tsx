import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ALERT_HIGH_MS, ALERT_INFO_MS } from '../../../src/config'
import type { AlertDraft } from '../../../src/domain/alertRules'
import { useI18n } from '../../../src/i18n/I18nContext'
import { AlertStack } from '../../../src/panel/alerts/AlertStack'
import { AlertsProvider, useAlerts } from '../../../src/panel/alerts/AlertsContext'
import type { AlertsApi } from '../../../src/panel/alerts/AlertsContext'
import { createFakeSoundPlayer } from '../../fixtures/fakeSoundPlayer'
import { stubViewport } from '../../panelUtils'
import { expectNoA11yViolations, renderWithProviders } from '../../utils'

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  Object.defineProperty(document, 'hidden', { configurable: true, value: false })
})

const ready = (n: number, over: Partial<AlertDraft> = {}): AlertDraft => ({
  key: `order.ready:o${n}`,
  kind: 'order.ready',
  priority: 'high',
  orderId: `o${n}`,
  vars: { code: `COD${n}`, table: '12' },
  ...over,
})
const info = (n: number, over: Partial<AlertDraft> = {}): AlertDraft => ({ ...ready(n), priority: 'info', ...over })

function setup() {
  const onView = vi.fn<(orderId: string) => void>()
  let api!: AlertsApi
  let lang!: ReturnType<typeof useI18n>
  function Capture() {
    api = useAlerts()
    lang = useI18n()
    return null
  }
  const view = renderWithProviders(
    <AlertsProvider station="floor" soundPlayer={createFakeSoundPlayer()}>
      <Capture />
      <AlertStack onView={onView} />
    </AlertsProvider>,
    { i18n: true, liveRegion: true },
  )
  return { ...view, onView, codes: () => api.visible.map((item) => String(item.vars.code)), push: (...drafts: AlertDraft[]) => act(() => api.push(drafts)), setLang: (l: 'es' | 'en') => act(() => lang.setLang(l)) }
}

const tick = (ms: number) => {
  for (let left = ms; left > 0; left -= 1000) act(() => void vi.advanceTimersByTime(Math.min(1000, left)))
}
/** Con timers falsos la salida animada no termina: la cuenta se verifica en la cola (`codes`), que es lo que ella decide. */
const items = () => screen.queryAllByRole('listitem')

describe('AlertStack', () => {
  it('muestra el título y el detalle de cada aviso, el más nuevo arriba', () => {
    stubViewport(true)
    const h = setup()
    h.push(ready(1), ready(2))
    const [first, second] = items()
    expect(within(first).getByText('Pedido COD2 listo')).toBeInTheDocument()
    expect(within(first).getByText('Mesa 12 · listo para servir')).toBeInTheDocument()
    expect(within(second).getByText('Pedido COD1 listo')).toBeInTheDocument()
  })

  it('muestra como máximo 3 y resume el resto: "y 2 avisos más"', () => {
    stubViewport(true)
    const h = setup()
    h.push(ready(1), ready(2), ready(3), ready(4), ready(5))
    expect(items().filter((li) => li.querySelector('article, [data-alert]'))).toHaveLength(3)
    expect(screen.getByText('y 2 avisos más')).toBeInTheDocument()
  })

  it('con uno solo oculto dice "y 1 aviso más" (plural)', () => {
    stubViewport(true)
    const h = setup()
    h.push(ready(1), ready(2), ready(3), ready(4))
    expect(screen.getByText('y 1 aviso más')).toBeInTheDocument()
  })

  it('la alta se va a los 10 s y la informativa a los 4 s', () => {
    vi.useFakeTimers()
    stubViewport(true)
    const h = setup()
    h.push(ready(1), info(2))
    tick(ALERT_INFO_MS - 1000)
    expect(h.codes()).toContain('COD2')
    tick(1000)
    expect(h.codes()).not.toContain('COD2')
    expect(h.codes()).toContain('COD1')
    tick(ALERT_HIGH_MS - ALERT_INFO_MS)
    expect(h.codes()).not.toContain('COD1')
  })

  it('el puntero encima pausa la cuenta y al soltar sigue con lo que faltaba (WCAG 2.2.1)', () => {
    vi.useFakeTimers()
    stubViewport(true)
    const h = setup()
    h.push(info(1))
    tick(2000)
    const card = screen.getByText('Pedido COD1 listo').closest('li')!
    fireEvent.pointerEnter(card)
    tick(30_000)
    expect(h.codes()).toContain('COD1')
    fireEvent.pointerLeave(card)
    tick(1000)
    expect(h.codes()).toContain('COD1')
    tick(1000)
    expect(h.codes()).not.toContain('COD1')
  })

  it('el foco dentro del aviso lo pausa', () => {
    vi.useFakeTimers()
    stubViewport(true)
    const h = setup()
    h.push(info(1))
    const close = screen.getByRole('button', { name: 'Cerrar aviso' })
    fireEvent.focus(close)
    tick(20_000)
    expect(h.codes()).toContain('COD1')
    fireEvent.blur(close)
    tick(ALERT_INFO_MS)
    expect(h.codes()).not.toContain('COD1')
  })

  it('con la pestaña oculta la cuenta se detiene y al volver continúa', () => {
    vi.useFakeTimers()
    stubViewport(true)
    const h = setup()
    h.push(info(1))
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    tick(30_000)
    expect(h.codes()).toContain('COD1')
    Object.defineProperty(document, 'hidden', { configurable: true, value: false })
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    tick(ALERT_INFO_MS)
    expect(h.codes()).not.toContain('COD1')
  })

  it('"Ver" lleva a la comanda y cierra el aviso', async () => {
    stubViewport(true)
    const h = setup()
    h.push(ready(7))
    fireEvent.click(screen.getByRole('button', { name: 'Ver' }))
    expect(h.onView).toHaveBeenCalledWith('o7')
    await waitFor(() => expect(screen.queryByText('Pedido COD7 listo')).not.toBeInTheDocument())
  })

  it('un aviso sin comanda (como el de "ya no está activa") no ofrece "Ver"', () => {
    stubViewport(true)
    const h = setup()
    h.push({ key: 'order.noLongerActive:x', kind: 'order.noLongerActive', priority: 'info', vars: {} })
    expect(screen.getByText('Esta comanda ya no está activa')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ver' })).not.toBeInTheDocument()
  })

  it('el botón de cerrar mide 48 px, tiene nombre y quita el aviso', async () => {
    stubViewport(true)
    const h = setup()
    h.push(ready(1), ready(2))
    const [close] = screen.getAllByRole('button', { name: 'Cerrar aviso' })
    expect(close).toHaveClass('size-12')
    fireEvent.click(close)
    await waitFor(() => expect(screen.queryByText('Pedido COD2 listo')).not.toBeInTheDocument())
    expect(screen.getByText('Pedido COD1 listo')).toBeInTheDocument()
  })

  it('"Deshacer" ejecuta la acción de la alerta y la cierra; con su ttl dura 5 s', () => {
    vi.useFakeTimers()
    stubViewport(true)
    const action = vi.fn()
    const h = setup()
    h.push({ key: 'move.undo:o1', kind: 'move.undo', priority: 'info', orderId: 'o1', vars: { code: 'COD1', status: 'accepted' }, ttlMs: 5000, action })
    expect(screen.getByText('Pedido COD1 pasó a Confirmado')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ver' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(action).toHaveBeenCalledTimes(1)
    expect(h.codes()).not.toContain('COD1')
    h.push({ key: 'move.undo:o2', kind: 'move.undo', priority: 'info', orderId: 'o2', vars: { code: 'COD2', status: 'ready' }, ttlMs: 5000, action })
    tick(5000)
    expect(h.codes()).toEqual([])
  })

  it('"Reintentar" aparece en el fallo de red, con el motivo en el detalle', () => {
    stubViewport(true)
    const h = setup()
    h.push({ key: 'move.failed:o1', kind: 'move.failed', priority: 'high', orderId: 'o1', vars: { code: 'COD1', reason: 'network' }, action: () => {} })
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument()
    expect(screen.getByText(/Sin conexión con el servidor/)).toBeInTheDocument()
    h.push({ key: 'move.failed:o2', kind: 'move.failed', priority: 'high', orderId: 'o2', vars: { code: 'COD2', reason: 'session' } })
    expect(screen.getByText(/Tu sesión venció/)).toBeInTheDocument()
  })

  it('al cambiar a inglés los avisos visibles se traducen (CL44)', () => {
    stubViewport(true)
    const h = setup()
    h.push(ready(1))
    expect(screen.getByText('Pedido COD1 listo')).toBeInTheDocument()
    h.setLang('en')
    expect(screen.getByText('Order COD1 ready')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'View' })).toBeInTheDocument()
  })

  it('en celular el aviso entra desde arriba', () => {
    stubViewport(false)
    const h = setup()
    h.push(ready(1))
    expect(screen.getByTestId('alert-stack')).toHaveAttribute('data-origin', 'top')
  })

  it('en tableta el aviso entra desde la derecha', () => {
    stubViewport(true)
    const h = setup()
    h.push(ready(1))
    expect(screen.getByTestId('alert-stack')).toHaveAttribute('data-origin', 'right')
  })

  it('no tiene violaciones de accesibilidad', async () => {
    stubViewport(true)
    const h = setup()
    h.push(ready(1), info(2, { kind: 'order.noLongerActive', orderId: undefined, vars: {} }))
    await expectNoA11yViolations(h.container)
  })
})
