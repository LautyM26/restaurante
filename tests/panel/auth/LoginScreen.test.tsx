import { screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LoginScreen } from '../../../src/panel/auth/LoginScreen'
import { createFakeAuthService } from '../../fixtures/fakeAuthService'
import { expectNoA11yViolations, renderPanelAuth } from '../../panelUtils'

const renderScreen = () => renderPanelAuth(<LoginScreen />, { authService: createFakeAuthService({ status: 'signedOut' }) })

afterEach(() => vi.unstubAllEnvs())

describe('LoginScreen', () => {
  it('es la página: un main con el título del ingreso y el formulario', () => {
    renderScreen()
    const main = screen.getByRole('main')
    expect(within(main).getByRole('heading', { level: 1, name: 'Ingresá al panel' })).toBeInTheDocument()
    expect(within(main).getByLabelText('Correo')).toBeInTheDocument()
  })

  it('las palabras gigantes son decorativas: aria-hidden y fuera del árbol de accesibilidad', () => {
    renderScreen()
    for (const word of ['Cocina', 'Y salón']) {
      expect(screen.getByText(word).closest('[aria-hidden="true"]')).not.toBeNull()
      expect(screen.queryByRole('heading', { name: word })).not.toBeInTheDocument()
    }
  })

  it('la nota de demostración aparece en DEV y no en producción', () => {
    const { unmount } = renderScreen()
    expect(screen.getByText('Modo demostración: demo@fogon.test / fogon')).toBeInTheDocument()
    unmount()

    vi.stubEnv('DEV', false)
    renderScreen()
    expect(screen.queryByText(/Modo demostración/)).not.toBeInTheDocument()
  })

  it('no tiene violaciones de accesibilidad', async () => {
    const { container } = renderScreen()
    await expectNoA11yViolations(container)
  })
})
