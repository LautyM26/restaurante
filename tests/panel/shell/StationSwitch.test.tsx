import { useEffect } from 'react'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../../src/i18n/I18nContext'
import { StationSwitch } from '../../../src/panel/shell/StationSwitch'
import { STATION_STORAGE_KEY, StationProvider, useStation } from '../../../src/panel/station/StationContext'
import { renderPanel } from '../../panelUtils'

afterEach(() => localStorage.clear())

function Sibling({ onMount }: { onMount: () => void }) {
  const { station } = useStation()
  useEffect(onMount, [onMount])
  return <p data-testid="current">{station}</p>
}

describe('StationSwitch', () => {
  it('cambia de estación al instante sin desmontar a sus hermanos (RF11)', async () => {
    localStorage.setItem(STATION_STORAGE_KEY, 'kitchen')
    const onMount = vi.fn()
    renderPanel(
      <I18nProvider>
        <StationProvider>
          <StationSwitch />
          <Sibling onMount={onMount} />
        </StationProvider>
      </I18nProvider>,
    )
    expect(screen.getByRole('radio', { name: 'Cocina' })).toBeChecked()
    await userEvent.click(screen.getByRole('radio', { name: 'Salón' }))
    expect(screen.getByTestId('current')).toHaveTextContent('floor')
    expect(screen.getByRole('radio', { name: 'Salón' })).toBeChecked()
    await userEvent.click(screen.getByRole('radio', { name: 'Cocina' }))
    expect(screen.getByTestId('current')).toHaveTextContent('kitchen')
    expect(onMount).toHaveBeenCalledTimes(1)
  })

  it('el grupo se llama "Estación"', () => {
    localStorage.setItem(STATION_STORAGE_KEY, 'floor')
    renderPanel(<I18nProvider><StationProvider><StationSwitch /></StationProvider></I18nProvider>)
    expect(screen.getByRole('radiogroup', { name: 'Estación' })).toBeInTheDocument()
  })
})
