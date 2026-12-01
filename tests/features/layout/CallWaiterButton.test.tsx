import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { CALL_COOLDOWN_MS } from '../../../src/config'
import { CallWaiterButton } from '../../../src/features/layout/CallWaiterButton'
import { LANG_STORAGE_KEY } from '../../../src/i18n/I18nContext'
import { ServiceError } from '../../../src/services/contracts'
import { callCooldownKey } from '../../../src/state/useCallWaiter'
import { createFakeTableService } from '../../fixtures/fakeTableService'
import { createTestServices } from '../../fixtures/services'
import { expectNoA11yViolations, renderWithProviders } from '../../utils'

function renderButton({ url = '/?mesa=12', withService = true } = {}) {
  const tables = createFakeTableService()
  const view = renderWithProviders(<CallWaiterButton />, {
    url,
    services: createTestServices(async (id) => ({ id }), undefined, withService ? tables : undefined),
    i18n: true,
    table: true,
  })
  return { tables, ...view }
}

const callButton = () => screen.findByRole('button', { name: 'Llamar al mozo' })

describe('CallWaiterButton: "Llamar al mozo" en la carta (RF54, RF58)', () => {
  beforeEach(() => {
    window.sessionStorage.clear()
    window.localStorage.clear()
  })

  it('llama al mozo con la mesa verificada, lo confirma y queda deshabilitado (RF54)', async () => {
    const { tables } = renderButton()
    await userEvent.click(await callButton())

    expect(tables.callWaiter).toHaveBeenCalledExactlyOnceWith(12)
    const done = await screen.findByRole('button', { name: 'Avisamos al mozo' })
    expect(done).toBeDisabled()
  })

  it('la confirmación se anuncia por una región de estado, sin esperar a que el foco la lea', async () => {
    renderButton()
    const button = await callButton()
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
    await userEvent.click(button)
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Avisamos al mozo'))
  })

  it('con un enfriamiento vigente guardado arranca deshabilitado', async () => {
    window.sessionStorage.setItem(callCooldownKey(12), String(Date.now() + CALL_COOLDOWN_MS))
    renderButton()
    expect(await screen.findByRole('button', { name: 'Avisamos al mozo' })).toBeDisabled()
  })

  it('si no se pudo enviar lo explica y permite reintentar (RF58)', async () => {
    const { tables } = renderButton()
    tables.callWaiter.mockRejectedValueOnce(new ServiceError('NETWORK', 'sin red'))
    await userEvent.click(await callButton())

    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos avisar al mozo')
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(tables.callWaiter).toHaveBeenCalledTimes(2)
    expect(await screen.findByRole('button', { name: 'Avisamos al mozo' })).toBeDisabled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('es un objetivo táctil de al menos 44 px (min-h-11)', async () => {
    renderButton()
    expect(await callButton()).toHaveClass('min-h-11')
  })

  it('se traduce al inglés', async () => {
    window.localStorage.setItem(LANG_STORAGE_KEY, 'en')
    renderButton()
    expect(await screen.findByRole('button', { name: 'Call the waiter' })).toBeInTheDocument()
  })

  it('sin mesa verificada no se dibuja nada (carta de solo lectura)', async () => {
    const { container } = renderButton({ url: '/' })
    expect(container).toBeEmptyDOMElement()
  })

  it('sin servicio de llamadas no se dibuja nada', async () => {
    const { container } = renderButton({ withService: false })
    expect(container).toBeEmptyDOMElement()
    // Aunque la mesa termine de verificarse, sigue sin ofrecerse.
    await waitFor(() => expect(container).toBeEmptyDOMElement())
  })

  it('no tiene violaciones de accesibilidad (en reposo y con el error)', async () => {
    const { container, tables } = renderButton()
    await callButton()
    await expectNoA11yViolations(container)

    tables.callWaiter.mockRejectedValueOnce(new ServiceError('NETWORK', 'sin red'))
    await userEvent.click(screen.getByRole('button', { name: 'Llamar al mozo' }))
    await screen.findByRole('alert')
    await expectNoA11yViolations(container)
  })
})
