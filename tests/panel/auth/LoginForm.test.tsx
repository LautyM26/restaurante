import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LoginForm } from '../../../src/panel/auth/LoginForm'
import { ServiceError } from '../../../src/services/contracts'
import { createFakeAuthService, testSession } from '../../fixtures/fakeAuthService'
import { expectNoA11yViolations, renderPanelAuth } from '../../panelUtils'

const signedOut = () => createFakeAuthService({ status: 'signedOut' })

type User = ReturnType<typeof userEvent.setup>

async function fillAndSubmit(user: User, email = 'demo@fogon.test', password = 'fogon') {
  await user.clear(screen.getByLabelText('Correo'))
  await user.type(screen.getByLabelText('Correo'), email)
  await user.type(screen.getByLabelText('Contraseña'), password)
  await user.click(screen.getByRole('button', { name: 'Ingresar' }))
}

afterEach(() => vi.useRealTimers())

describe('LoginForm', () => {
  it('tiene etiquetas visibles y los autocomplete que esperan los gestores de contraseñas', () => {
    renderPanelAuth(<LoginForm />, { authService: signedOut() })
    const email = screen.getByLabelText('Correo')
    const password = screen.getByLabelText('Contraseña')
    expect(email).toHaveAttribute('type', 'email')
    expect(email).toHaveAttribute('autocomplete', 'username')
    expect(email).toHaveAttribute('inputmode', 'email')
    expect(password).toHaveAttribute('type', 'password')
    expect(password).toHaveAttribute('autocomplete', 'current-password')
  })

  it('permite pegar en ambos campos (WCAG 3.3.8)', async () => {
    const user = userEvent.setup()
    renderPanelAuth(<LoginForm />, { authService: signedOut() })
    await user.click(screen.getByLabelText('Correo'))
    await user.paste('pegado@fogon.test')
    await user.click(screen.getByLabelText('Contraseña'))
    await user.paste('secreto')
    expect(screen.getByLabelText('Correo')).toHaveValue('pegado@fogon.test')
    expect(screen.getByLabelText('Contraseña')).toHaveValue('secreto')
  })

  it('"Mostrar contraseña" alterna el tipo del campo con aria-pressed', async () => {
    const user = userEvent.setup()
    renderPanelAuth(<LoginForm />, { authService: signedOut() })
    const toggle = screen.getByRole('button', { name: 'Mostrar contraseña' })
    expect(toggle).toHaveAttribute('aria-pressed', 'false')
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText('Contraseña')).toHaveAttribute('type', 'text')
    await user.click(toggle)
    expect(screen.getByLabelText('Contraseña')).toHaveAttribute('type', 'password')
  })

  it('un envío correcto llama a onGesture antes que a login, dentro del submit (desbloqueo de sonido)', async () => {
    const user = userEvent.setup()
    const onGesture = vi.fn()
    const authService = signedOut()
    let gesturesWhenLoginCalled = -1
    authService.login.mockImplementation(async () => {
      gesturesWhenLoginCalled = onGesture.mock.calls.length
      return testSession
    })
    renderPanelAuth(<LoginForm onGesture={onGesture} />, { authService })
    await fillAndSubmit(user)
    expect(authService.login).toHaveBeenCalledWith('demo@fogon.test', 'fogon')
    expect(gesturesWhenLoginCalled).toBe(1)
    expect(onGesture).toHaveBeenCalledTimes(1)
  })

  it('credenciales malas: mensaje genérico, correo conservado, contraseña vacía y foco en ella', async () => {
    const user = userEvent.setup()
    const authService = signedOut()
    authService.login.mockRejectedValue(new ServiceError('INVALID_CREDENTIALS', 'x'))
    renderPanelAuth(<LoginForm />, { authService })
    await fillAndSubmit(user, 'otro@fogon.test', 'mala')

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Correo o contraseña incorrectos')
    const password = screen.getByLabelText('Contraseña')
    expect(screen.getByLabelText('Correo')).toHaveValue('otro@fogon.test')
    expect(password).toHaveValue('')
    await waitFor(() => expect(password).toHaveFocus())
    expect(password).toHaveAttribute('aria-describedby', alert.id)
    expect(password).toHaveAttribute('aria-invalid', 'true')
  })

  it('un segundo intento fallido vuelve a llevar el foco a la contraseña', async () => {
    const user = userEvent.setup()
    const authService = signedOut()
    authService.login.mockRejectedValue(new ServiceError('INVALID_CREDENTIALS', 'x'))
    renderPanelAuth(<LoginForm />, { authService })
    await fillAndSubmit(user, 'a@b.co', 'uno')
    await waitFor(() => expect(screen.getByLabelText('Contraseña')).toHaveFocus())
    await user.click(screen.getByLabelText('Correo'))
    await user.type(screen.getByLabelText('Contraseña'), 'dos{Enter}')
    await waitFor(() => expect(authService.login).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.getByLabelText('Contraseña')).toHaveFocus())
  })

  it('RATE_LIMITED: cuenta regresiva, botón deshabilitado y se libera al vencer', async () => {
    // userEvent espera con setTimeout reales: con timers falsos se usa fireEvent.
    vi.useFakeTimers()
    const authService = signedOut()
    authService.login.mockRejectedValue(new ServiceError('RATE_LIMITED', 'x', { retryAfterSec: 3 }))
    renderPanelAuth(<LoginForm />, { authService })
    fireEvent.change(screen.getByLabelText('Correo'), { target: { value: 'demo@fogon.test' } })
    fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'fogon' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }))
    await act(() => vi.advanceTimersByTimeAsync(0))

    expect(screen.getByText('Demasiados intentos. Probá de nuevo en 3 s')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ingresar' })).toBeDisabled()

    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(screen.getByText('Demasiados intentos. Probá de nuevo en 2 s')).toBeInTheDocument()

    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(screen.getByText('Demasiados intentos. Probá de nuevo en 1 s')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(screen.queryByText(/Demasiados intentos/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ingresar' })).toBeEnabled()
  })

  it('NETWORK: mensaje de conexión, conserva lo escrito y el mismo botón reintenta', async () => {
    const user = userEvent.setup()
    const authService = signedOut()
    authService.login.mockRejectedValueOnce(new ServiceError('NETWORK', 'x'))
    renderPanelAuth(<LoginForm />, { authService })
    await fillAndSubmit(user)

    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos conectar. Revisá la conexión.')
    expect(screen.getByLabelText('Contraseña')).toHaveValue('fogon')
    await user.click(screen.getByRole('button', { name: 'Ingresar' }))
    await waitFor(() => expect(authService.login).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
  })

  it('doble envío mientras el primero sigue en curso: un solo login (RF5)', async () => {
    const user = userEvent.setup()
    const authService = signedOut()
    let finish: () => void = () => undefined
    authService.login.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = () => resolve(testSession)
        }),
    )
    renderPanelAuth(<LoginForm />, { authService })
    await fillAndSubmit(user)
    const busy = await screen.findByRole('button', { name: 'Ingresando' })
    await user.click(busy)
    await user.type(screen.getByLabelText('Contraseña'), '{Enter}')
    expect(authService.login).toHaveBeenCalledTimes(1)
    expect(busy).toHaveAttribute('aria-busy', 'true')
    await act(async () => finish())
  })

  it('la contraseña nunca queda en la URL ni se refleja en el DOM', async () => {
    const user = userEvent.setup()
    const authService = signedOut()
    authService.login.mockRejectedValue(new ServiceError('INVALID_CREDENTIALS', 'x'))
    const { container } = renderPanelAuth(<LoginForm />, { authService })
    await fillAndSubmit(user, 'a@b.co', 'ultrasecreta')
    await screen.findByRole('alert')
    expect(window.location.href).not.toContain('ultrasecreta')
    expect(window.location.search).toBe('')
    expect(container.querySelector('form')).toHaveAttribute('method', 'post')
    expect(container.innerHTML).not.toContain('ultrasecreta')
  })

  it('precarga el correo recibido', () => {
    renderPanelAuth(<LoginForm defaultEmail="demo@fogon.test" />, { authService: signedOut() })
    expect(screen.getByLabelText('Correo')).toHaveValue('demo@fogon.test')
  })

  it('no tiene violaciones de accesibilidad, ni en reposo ni con error', async () => {
    const user = userEvent.setup()
    const authService = signedOut()
    authService.login.mockRejectedValue(new ServiceError('INVALID_CREDENTIALS', 'x'))
    const { container } = renderPanelAuth(<LoginForm />, { authService })
    await expectNoA11yViolations(container)
    await fillAndSubmit(user)
    await screen.findByRole('alert')
    await expectNoA11yViolations(container)
  })
})
