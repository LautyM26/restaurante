import { act, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AuthGate } from '../../../src/panel/auth/AuthGate'
import { createFakeAuthService, testSession, testUser } from '../../fixtures/fakeAuthService'
import type { FakeAuthService } from '../../fixtures/fakeAuthService'
import { expectNoA11yViolations, renderPanelAuth } from '../../panelUtils'

/** Hijo que "pide comandas" al montarse: no debe montarse sin sesión (RF1). */
const mounted = vi.fn()
function Board() {
  mounted()
  return <main>Contenido del panel</main>
}

const renderGate = (authService: FakeAuthService) =>
  renderPanelAuth(
    <AuthGate>
      <Board />
    </AuthGate>,
    { authService },
  )

describe('AuthGate', () => {
  it('restoring muestra la pantalla de carga y no el formulario ni los hijos', () => {
    mounted.mockClear()
    renderGate(createFakeAuthService({ status: 'restoring' }))
    expect(screen.getByRole('status')).toHaveTextContent('Abriendo el panel')
    expect(screen.queryByLabelText('Correo')).not.toBeInTheDocument()
    expect(mounted).not.toHaveBeenCalled()
  })

  it('signedOut muestra el ingreso y no monta nada del panel (RF1)', async () => {
    mounted.mockClear()
    const { container } = renderGate(createFakeAuthService({ status: 'signedOut' }))
    expect(screen.getByLabelText('Correo')).toBeInTheDocument()
    expect(screen.queryByText('Contenido del panel')).not.toBeInTheDocument()
    expect(mounted).not.toHaveBeenCalled()
    await expectNoA11yViolations(container)
  })

  it('signedIn muestra los hijos y ningún diálogo', () => {
    renderGate(createFakeAuthService({ status: 'signedIn', session: testSession }))
    expect(screen.getByText('Contenido del panel')).toBeInTheDocument()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Correo')).not.toBeInTheDocument()
  })

  it('expired mantiene los hijos y suma el diálogo de sesión vencida', async () => {
    const { container } = renderGate(createFakeAuthService({ status: 'expired', user: testUser }))
    expect(screen.getByText('Contenido del panel')).toBeInTheDocument()
    expect(await screen.findByRole('alertdialog', { name: 'Tu sesión venció' })).toBeInTheDocument()
    await expectNoA11yViolations(container)
  })

  it('signedOut -> signedIn -> signedOut monta y desmonta los hijos', () => {
    const authService = createFakeAuthService({ status: 'signedOut' })
    renderGate(authService)
    act(() => authService.setState({ status: 'signedIn', session: testSession }))
    expect(screen.getByText('Contenido del panel')).toBeInTheDocument()
    act(() => authService.setState({ status: 'signedOut' }))
    expect(screen.queryByText('Contenido del panel')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Correo')).toBeInTheDocument()
  })
})
