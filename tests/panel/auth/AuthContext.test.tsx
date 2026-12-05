import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { useAuth } from '../../../src/panel/auth/AuthContext'
import { createFakeAuthService, testSession, testUser } from '../../fixtures/fakeAuthService'
import { renderPanel, renderPanelAuth } from '../../panelUtils'

function Probe() {
  const { state, login, logout } = useAuth()
  const who = state.status === 'signedIn' ? state.session.user.email : state.status === 'expired' ? state.user.email : '-'
  return (
    <>
      <p data-testid="status">{state.status}</p>
      <p data-testid="who">{who}</p>
      <button type="button" onClick={() => void login('a@b.c', 'pw')}>
        entrar
      </button>
      <button type="button" onClick={() => void logout()}>
        salir
      </button>
    </>
  )
}

describe('AuthContext', () => {
  it('refleja cada estado del servicio de autenticación', () => {
    const authService = createFakeAuthService({ status: 'signedOut' })
    renderPanelAuth(<Probe />, { authService })
    expect(screen.getByTestId('status')).toHaveTextContent('signedOut')

    act(() => authService.setState({ status: 'signedIn', session: testSession }))
    expect(screen.getByTestId('status')).toHaveTextContent('signedIn')
    expect(screen.getByTestId('who')).toHaveTextContent('demo@fogon.test')

    act(() => authService.setState({ status: 'expired', user: testUser }))
    expect(screen.getByTestId('status')).toHaveTextContent('expired')
    expect(screen.getByTestId('who')).toHaveTextContent('demo@fogon.test')
  })

  it('al montar en "restoring" restaura la sesión', async () => {
    const authService = createFakeAuthService({ status: 'restoring' })
    authService.restore.mockImplementation(async () => {
      authService.setState({ status: 'signedOut' })
      return authService.getState()
    })
    renderPanelAuth(<Probe />, { authService })
    expect(authService.restore).toHaveBeenCalled()
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signedOut'))
  })

  it('con una sesión ya conocida no vuelve a restaurar', () => {
    const authService = createFakeAuthService({ status: 'signedIn', session: testSession })
    renderPanelAuth(<Probe />, { authService })
    expect(authService.restore).not.toHaveBeenCalled()
  })

  it('login y logout delegan en el servicio', async () => {
    const authService = createFakeAuthService({ status: 'signedOut' })
    renderPanelAuth(<Probe />, { authService })

    await userEvent.click(screen.getByRole('button', { name: 'entrar' }))
    expect(authService.login).toHaveBeenCalledWith('a@b.c', 'pw')
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signedIn'))

    await userEvent.click(screen.getByRole('button', { name: 'salir' }))
    expect(authService.logout).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signedOut'))
  })

  it('fuera del provider falla con un mensaje claro', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    expect(() => renderPanelBare()).toThrow('useAuth debe usarse dentro de <AuthProvider>')
    spy.mockRestore()
  })
})

function renderPanelBare() {
  return renderPanel(<Probe />)
}
