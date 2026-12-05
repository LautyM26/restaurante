import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { AuthGate } from '../../../src/panel/auth/AuthGate'
import { SessionExpiredDialog } from '../../../src/panel/auth/SessionExpiredDialog'
import { ServiceError } from '../../../src/services/contracts'
import { createFakeAuthService, testUser } from '../../fixtures/fakeAuthService'
import { expectNoA11yViolations, renderPanelAuth } from '../../panelUtils'

const expired = () => createFakeAuthService({ status: 'expired', user: testUser })

describe('SessionExpiredDialog', () => {
  it('es un alertdialog con nombre, el correo del usuario precargado y el foco en la contraseña', async () => {
    renderPanelAuth(<SessionExpiredDialog user={testUser} />, { authService: expired() })
    const dialog = await screen.findByRole('alertdialog', { name: 'Tu sesión venció' })
    expect(dialog).toHaveAccessibleDescription(/Ingresá de nuevo/)
    expect(screen.getByLabelText('Correo')).toHaveValue('demo@fogon.test')
    await waitFor(() => expect(screen.getByLabelText('Contraseña')).toHaveFocus())
  })

  it('no se cierra con Escape', async () => {
    renderPanelAuth(<SessionExpiredDialog user={testUser} />, { authService: expired() })
    await screen.findByRole('alertdialog')
    await userEvent.keyboard('{Escape}')
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
  })

  it('un reingreso correcto lo cierra (el estado vuelve a signedIn)', async () => {
    const authService = expired()
    renderPanelAuth(
      <AuthGate>
        <p>Panel</p>
      </AuthGate>,
      { authService },
    )
    await screen.findByRole('alertdialog')
    await userEvent.type(screen.getByLabelText('Contraseña'), 'fogon{Enter}')
    expect(authService.login).toHaveBeenCalledWith('demo@fogon.test', 'fogon')
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(screen.getByText('Panel')).toBeInTheDocument()
  })

  it('un reingreso fallido lo deja abierto con el error', async () => {
    const authService = expired()
    authService.login.mockRejectedValue(new ServiceError('INVALID_CREDENTIALS', 'x'))
    renderPanelAuth(<SessionExpiredDialog user={testUser} />, { authService })
    await screen.findByRole('alertdialog')
    await userEvent.type(screen.getByLabelText('Contraseña'), 'mala{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent('Correo o contraseña incorrectos')
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
  })

  it('no tiene violaciones de accesibilidad', async () => {
    const { container } = renderPanelAuth(<SessionExpiredDialog user={testUser} />, { authService: expired() })
    await screen.findByRole('alertdialog')
    await expectNoA11yViolations(container)
  })
})
