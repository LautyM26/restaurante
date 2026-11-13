import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useAuth } from '../../../src/panel/auth/AuthContext'
import { STATION_STORAGE_KEY, StationProvider, useStation } from '../../../src/panel/station/StationContext'
import { createFakeAuthService } from '../../fixtures/fakeAuthService'
import { renderPanelAuth } from '../../panelUtils'

function Probe() {
  const { station, setStation } = useStation()
  return (
    <>
      <p data-testid="station">{station ?? 'none'}</p>
      <button onClick={() => setStation('floor')}>floor</button>
      <button onClick={() => setStation('kitchen')}>kitchen</button>
    </>
  )
}

afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('StationContext', () => {
  it('sin valor guardado la estación es null (RF10)', () => {
    render(<StationProvider><Probe /></StationProvider>)
    expect(screen.getByTestId('station')).toHaveTextContent('none')
  })

  it('elegir guarda en el dispositivo y una recarga la recuerda', async () => {
    const first = render(<StationProvider><Probe /></StationProvider>)
    await userEvent.click(screen.getByText('floor'))
    expect(screen.getByTestId('station')).toHaveTextContent('floor')
    expect(localStorage.getItem(STATION_STORAGE_KEY)).toBe('floor')
    first.unmount()
    render(<StationProvider><Probe /></StationProvider>)
    expect(screen.getByTestId('station')).toHaveTextContent('floor')
  })

  it('ignora un valor guardado que no es una estación', () => {
    localStorage.setItem(STATION_STORAGE_KEY, 'bar')
    render(<StationProvider><Probe /></StationProvider>)
    expect(screen.getByTestId('station')).toHaveTextContent('none')
  })

  it('con almacenamiento que lanza error funciona en memoria (RNF12)', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    render(<StationProvider><Probe /></StationProvider>)
    await userEvent.click(screen.getByText('kitchen'))
    expect(screen.getByTestId('station')).toHaveTextContent('kitchen')
  })

  it('cerrar sesión no borra la estación (RF8)', async () => {
    localStorage.setItem(STATION_STORAGE_KEY, 'kitchen')
    const authService = createFakeAuthService()
    function Logout() {
      const { logout } = useAuth()
      return <button onClick={() => void logout()}>salir</button>
    }
    renderPanelAuth(<StationProvider><Probe /><Logout /></StationProvider>, { authService })
    await act(async () => {
      await userEvent.click(screen.getByText('salir'))
    })
    expect(authService.logout).toHaveBeenCalled()
    expect(localStorage.getItem(STATION_STORAGE_KEY)).toBe('kitchen')
    expect(screen.getByTestId('station')).toHaveTextContent('kitchen')
  })

  it('useStation fuera del provider lanza un error claro', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    expect(() => render(<Probe />)).toThrow(/StationProvider/)
  })
})
