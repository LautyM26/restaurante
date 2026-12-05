import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { AccountMenu } from '../../../src/panel/shell/AccountMenu'
import { STATION_STORAGE_KEY, StationProvider } from '../../../src/panel/station/StationContext'
import { createFakeAuthService } from '../../fixtures/fakeAuthService'
import { expectNoA11yViolations, renderPanelAuth } from '../../panelUtils'

afterEach(() => localStorage.clear())

const renderMenu = (props: { showStation?: boolean; criticalPending?: number } = {}) => {
  localStorage.setItem(STATION_STORAGE_KEY, 'kitchen')
  const authService = createFakeAuthService()
  const result = renderPanelAuth(
    <StationProvider>
      <AccountMenu {...props} />
      <p>afuera</p>
    </StationProvider>,
    { authService },
  )
  return { ...result, authService }
}
const trigger = () => screen.getByRole('button', { name: 'Cuenta' })

describe('AccountMenu', () => {
  it('es una divulgación con aria-expanded que se abre y muestra usuario y restaurante', async () => {
    renderMenu()
    expect(trigger()).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('demo@fogon.test')).not.toBeInTheDocument()
    await userEvent.click(trigger())
    expect(trigger()).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Demo')).toBeInTheDocument()
    expect(screen.getByText('demo@fogon.test')).toBeInTheDocument()
  })

  it('Escape cierra y devuelve el foco al botón', async () => {
    renderMenu()
    await userEvent.click(trigger())
    await userEvent.keyboard('{Escape}')
    expect(trigger()).toHaveAttribute('aria-expanded', 'false')
    expect(trigger()).toHaveFocus()
  })

  it('tocar afuera cierra; tocar adentro no', async () => {
    renderMenu()
    await userEvent.click(trigger())
    await userEvent.click(screen.getByText('demo@fogon.test'))
    expect(trigger()).toHaveAttribute('aria-expanded', 'true')
    await userEvent.click(screen.getByText('afuera'))
    expect(trigger()).toHaveAttribute('aria-expanded', 'false')
  })

  it('el idioma ES | EN cambia el panel (RF59)', async () => {
    renderMenu()
    await userEvent.click(trigger())
    await userEvent.click(screen.getByRole('radio', { name: 'English' }))
    expect(screen.getByRole('button', { name: 'Account' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Log out' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('radio', { name: 'Español' }))
    expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument()
  })

  it('el selector de estación aparece solo con showStation (celular) y cambia la estación', async () => {
    const first = renderMenu()
    await userEvent.click(trigger())
    expect(screen.queryByRole('radiogroup', { name: 'Estación' })).not.toBeInTheDocument()
    first.unmount()
    renderMenu({ showStation: true })
    await userEvent.click(trigger())
    await userEvent.click(screen.getByRole('radio', { name: 'Salón' }))
    expect(localStorage.getItem(STATION_STORAGE_KEY)).toBe('floor')
  })

  it('"Cerrar sesión" pide confirmación y solo al confirmar llama a logout (RF8)', async () => {
    const { authService } = renderMenu()
    await userEvent.click(trigger())
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    const dialog = await screen.findByRole('dialog', { name: '¿Cerrar sesión?' })
    expect(authService.logout).not.toHaveBeenCalled()
    expect(within(dialog).queryByText(/alerta/)).not.toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cerrar sesión' }))
    expect(authService.logout).toHaveBeenCalledTimes(1)
  })

  it('"Volver" cancela sin cerrar la sesión y tiene el foco inicial', async () => {
    const { authService } = renderMenu()
    await userEvent.click(trigger())
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('button', { name: 'Volver' })).toHaveFocus()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Volver' }))
    expect(authService.logout).not.toHaveBeenCalled()
  })

  it('avisa si hay alertas críticas pendientes, en singular y plural (CL10)', async () => {
    const first = renderMenu({ criticalPending: 1 })
    await userEvent.click(trigger())
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    expect(await screen.findByText(/1 alerta crítica sin confirmar/)).toBeInTheDocument()
    first.unmount()
    renderMenu({ criticalPending: 3 })
    await userEvent.click(trigger())
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    expect(await screen.findByText(/3 alertas críticas sin confirmar/)).toBeInTheDocument()
  })

  it('no tiene violaciones de accesibilidad (cerrado y abierto)', async () => {
    const { container } = renderMenu({ showStation: true })
    await expectNoA11yViolations(container)
    await userEvent.click(trigger())
    await expectNoA11yViolations(container)
  })
})
